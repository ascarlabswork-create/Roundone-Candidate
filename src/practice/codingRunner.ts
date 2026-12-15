import type { CodingLanguage, CodingTestCase } from './codingLanguages.ts'

export type CodingRunLine = {
  level: 'log' | 'error' | 'info'
  text: string
}

export type CodingTestResult = {
  id: string
  label: string
  passed: boolean
  expected: unknown
  actual?: unknown
  error?: string
}

export type CodingRunOutcome = {
  ok: boolean
  lines: CodingRunLine[]
  tests: CodingTestResult[]
  runnable: boolean
  message?: string
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== typeof b) return false
  if (a == null || b == null) return a === b
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false
    return a.every((item, index) => deepEqual(item, b[index]))
  }
  if (typeof a === 'object' && typeof b === 'object') {
    const aKeys = Object.keys(a as object)
    const bKeys = Object.keys(b as object)
    if (aKeys.length !== bKeys.length) return false
    return aKeys.every((key) => deepEqual((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]))
  }
  return false
}

function formatValue(value: unknown) {
  try {
    return typeof value === 'string' ? value : JSON.stringify(value)
  } catch {
    return String(value)
  }
}

function runJavascript(code: string, functionName: string, tests: CodingTestCase[]): CodingRunOutcome {
  const lines: CodingRunLine[] = []
  const logs: string[] = []
  const sandboxConsole = {
    log: (...args: unknown[]) => {
      const text = args.map(formatValue).join(' ')
      logs.push(text)
      lines.push({ level: 'log', text })
    },
  }

  let fn: ((...args: unknown[]) => unknown) | null = null
  try {
    // eslint-disable-next-line no-new-func
    const factory = new Function(
      'console',
      `${code}\n; if (typeof ${functionName} !== 'function') throw new Error('Define function ${functionName}(...)');\nreturn ${functionName};`,
    )
    fn = factory(sandboxConsole) as (...args: unknown[]) => unknown
  } catch (error) {
    return {
      ok: false,
      runnable: true,
      lines: [{ level: 'error', text: error instanceof Error ? error.message : 'Could not run code.' }],
      tests: tests.map((test) => ({
        id: test.id,
        label: test.label,
        passed: false,
        expected: test.expected,
        error: 'Code did not load',
      })),
    }
  }

  const results: CodingTestResult[] = tests.map((test) => {
    try {
      const actual = fn!(...test.args)
      const passed = deepEqual(actual, test.expected)
      return {
        id: test.id,
        label: test.label,
        passed,
        expected: test.expected,
        actual,
        error: passed ? undefined : `Expected ${formatValue(test.expected)}, got ${formatValue(actual)}`,
      }
    } catch (error) {
      return {
        id: test.id,
        label: test.label,
        passed: false,
        expected: test.expected,
        error: error instanceof Error ? error.message : 'Test failed',
      }
    }
  })

  const passedCount = results.filter((item) => item.passed).length
  lines.push({
    level: 'info',
    text: `${passedCount}/${results.length} tests passed`,
  })

  return {
    ok: results.every((item) => item.passed),
    runnable: true,
    lines,
    tests: results,
  }
}

type PyodideLike = {
  runPythonAsync: (code: string) => Promise<unknown>
  globals: { get: (name: string) => { toJs: (opts?: { depth?: number }) => unknown } | undefined }
}

let pyodidePromise: Promise<PyodideLike> | null = null

async function loadPyodide(): Promise<PyodideLike> {
  if (pyodidePromise) return pyodidePromise
  pyodidePromise = (async () => {
    const w = window as Window & { loadPyodide?: (opts: { indexURL: string }) => Promise<PyodideLike> }
    if (!w.loadPyodide) {
      await new Promise<void>((resolve, reject) => {
        const script = document.createElement('script')
        script.src = 'https://cdn.jsdelivr.net/pyodide/v0.26.2/full/pyodide.js'
        script.async = true
        script.onload = () => resolve()
        script.onerror = () => reject(new Error('Could not load Python runtime.'))
        document.head.appendChild(script)
      })
    }
    if (!w.loadPyodide) throw new Error('Python runtime unavailable.')
    return w.loadPyodide({ indexURL: 'https://cdn.jsdelivr.net/pyodide/v0.26.2/full/' })
  })()
  return pyodidePromise
}

async function runPython(code: string, functionName: string, tests: CodingTestCase[]): Promise<CodingRunOutcome> {
  const lines: CodingRunLine[] = [{ level: 'info', text: 'Loading Python runtime…' }]
  try {
    const pyodide = await loadPyodide()
    await pyodide.runPythonAsync(code)
    const fn = pyodide.globals.get(functionName)
    if (!fn) {
      return {
        ok: false,
        runnable: true,
        lines: [{ level: 'error', text: `Define def ${functionName}(...): in your solution.` }],
        tests: tests.map((test) => ({
          id: test.id,
          label: test.label,
          passed: false,
          expected: test.expected,
          error: 'Function missing',
        })),
      }
    }

    const results: CodingTestResult[] = []
    for (const test of tests) {
      try {
        const pyArgs = test.args.map((arg) => JSON.stringify(arg)).join(', ')
        const raw = await pyodide.runPythonAsync(`${functionName}(${pyArgs})`)
        const actual =
          raw && typeof raw === 'object' && 'toJs' in (raw as object)
            ? (raw as { toJs: (opts?: { depth?: number }) => unknown }).toJs({ depth: 10 })
            : raw
        const passed = deepEqual(actual, test.expected)
        results.push({
          id: test.id,
          label: test.label,
          passed,
          expected: test.expected,
          actual,
          error: passed ? undefined : `Expected ${formatValue(test.expected)}, got ${formatValue(actual)}`,
        })
      } catch (error) {
        results.push({
          id: test.id,
          label: test.label,
          passed: false,
          expected: test.expected,
          error: error instanceof Error ? error.message : 'Test failed',
        })
      }
    }

    const passedCount = results.filter((item) => item.passed).length
    return {
      ok: results.every((item) => item.passed),
      runnable: true,
      lines: [{ level: 'info', text: `${passedCount}/${results.length} tests passed` }],
      tests: results,
    }
  } catch (error) {
    return {
      ok: false,
      runnable: true,
      lines: [
        ...lines,
        { level: 'error', text: error instanceof Error ? error.message : 'Python run failed.' },
      ],
      tests: tests.map((test) => ({
        id: test.id,
        label: test.label,
        passed: false,
        expected: test.expected,
        error: 'Runtime unavailable',
      })),
    }
  }
}

export async function runCodingSolution(input: {
  language: CodingLanguage
  code: string
  functionName: string
  tests: CodingTestCase[]
}): Promise<CodingRunOutcome> {
  const code = input.code.trim()
  if (!code) {
    return {
      ok: false,
      runnable: true,
      lines: [{ level: 'error', text: 'Write some code first.' }],
      tests: [],
    }
  }

  if (input.language === 'javascript') {
    return runJavascript(code, input.functionName, input.tests)
  }
  if (input.language === 'python') {
    return runPython(code, input.functionName, input.tests)
  }

  return {
    ok: false,
    runnable: false,
    message: `Live Run/Test works for JavaScript and Python. ${input.language === 'java' ? 'Java' : 'C++'} is saved for your written answer — switch language to JS/Python to execute tests here.`,
    lines: [
      {
        level: 'info',
        text: 'Tip: switch to JavaScript or Python to run the built-in tests, then submit.',
      },
    ],
    tests: input.tests.map((test) => ({
      id: test.id,
      label: test.label,
      passed: false,
      expected: test.expected,
      error: 'Not executed in this language',
    })),
  }
}

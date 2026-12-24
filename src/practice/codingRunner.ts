import { browserRuntime, type BrowserRuntime, type CodingLanguage, type CodingTestCase } from './codingLanguages.ts'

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
  /** False when the language cannot execute in the browser — nothing was run. */
  runnable: boolean
  message?: string
}

const PYODIDE_BASE = 'https://cdn.jsdelivr.net/pyodide/v0.26.2/full/'
const RUN_TIMEOUT_MS = 6_000
const PYTHON_LOAD_TIMEOUT_MS = 60_000
const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]{0,47}$/

// Runs inside a dedicated worker: no DOM access, and the page can terminate it on a hang.
const WORKER_SOURCE = `
const PYODIDE_BASE = ${JSON.stringify(PYODIDE_BASE)};
const MAX_LINES = 200;
let pyodidePromise = null;

function deepEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 1e-9;
  if (typeof a !== typeof b || a == null || b == null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === b.length && a.every((item, i) => deepEqual(item, b[i]));
  if (typeof a === 'object') {
    const ak = Object.keys(a), bk = Object.keys(b);
    return ak.length === bk.length && ak.every((k) => deepEqual(a[k], b[k]));
  }
  return false;
}

function fmt(value) {
  if (typeof value === 'string') return value;
  try { return JSON.stringify(value); } catch { return String(value); }
}

function loadPython() {
  if (!pyodidePromise) {
    importScripts(PYODIDE_BASE + 'pyodide.js');
    pyodidePromise = self.loadPyodide({ indexURL: PYODIDE_BASE });
  }
  return pyodidePromise;
}

function testResult(test, actual) {
  const passed = deepEqual(actual, test.expected);
  return {
    id: test.id, label: test.label, passed, expected: test.expected, actual,
    error: passed ? undefined : 'Expected ' + fmt(test.expected) + ', got ' + fmt(actual),
  };
}

function failedTests(tests, error) {
  return tests.map((t) => ({ id: t.id, label: t.label, passed: false, expected: t.expected, error }));
}

self.onmessage = async (event) => {
  const { id, runtime, code, functionName, tests } = event.data;
  const lines = [];
  const log = (level) => (...args) => {
    if (lines.length < MAX_LINES) lines.push({ level, text: args.map(fmt).join(' ') });
  };
  const done = (outcome) => self.postMessage({ id, type: 'result', outcome: { runnable: true, ...outcome } });
  try {
    if (runtime === 'javascript') {
      const sandboxConsole = { log: log('log'), info: log('log'), warn: log('log'), error: log('error'), debug: log('log') };
      let fn;
      try {
        fn = new Function('console', code + '\\n;return typeof ' + functionName + " === 'function' ? " + functionName + ' : undefined;')(sandboxConsole);
      } catch (error) {
        lines.push({ level: 'error', text: error && error.message ? error.message : 'Could not load code.' });
        return done({ ok: false, lines, tests: failedTests(tests, 'Code did not load') });
      }
      if (typeof fn !== 'function') {
        lines.push({ level: 'error', text: 'Define a function named ' + functionName + '.' });
        return done({ ok: false, lines, tests: failedTests(tests, 'Function missing') });
      }
      const results = [];
      for (const test of tests) {
        try {
          results.push(testResult(test, await fn(...structuredClone(test.args))));
        } catch (error) {
          results.push({ id: test.id, label: test.label, passed: false, expected: test.expected, error: error && error.message ? error.message : 'Test threw an error' });
        }
      }
      lines.push({ level: 'info', text: results.filter((r) => r.passed).length + '/' + results.length + ' tests passed' });
      return done({ ok: results.every((r) => r.passed), lines, tests: results });
    }

    const py = await loadPython();
    self.postMessage({ id, type: 'loaded' });
    py.setStdout({ batched: log('log') });
    py.setStderr({ batched: log('error') });
    try {
      await py.runPythonAsync(code);
    } catch (error) {
      lines.push({ level: 'error', text: String(error && error.message ? error.message : error).split('\\n').slice(-3).join('\\n') });
      return done({ ok: false, lines, tests: failedTests(tests, 'Code did not load') });
    }
    const handle = py.globals.get(functionName);
    if (!handle || typeof handle !== 'function') {
      lines.push({ level: 'error', text: 'Define def ' + functionName + '(...): in your solution.' });
      return done({ ok: false, lines, tests: failedTests(tests, 'Function missing') });
    }
    const results = [];
    for (const test of tests) {
      try {
        py.globals.set('__jr_args', JSON.stringify(test.args));
        const out = await py.runPythonAsync('import json\\njson.dumps(' + functionName + '(*json.loads(__jr_args)))');
        results.push(testResult(test, JSON.parse(String(out))));
      } catch (error) {
        const message = String(error && error.message ? error.message : error).trim().split('\\n').pop();
        results.push({ id: test.id, label: test.label, passed: false, expected: test.expected, error: message || 'Test raised an error' });
      }
    }
    lines.push({ level: 'info', text: results.filter((r) => r.passed).length + '/' + results.length + ' tests passed' });
    return done({ ok: results.every((r) => r.passed), lines, tests: results });
  } catch (error) {
    lines.push({ level: 'error', text: error && error.message ? error.message : 'Run failed.' });
    return done({ ok: false, lines, tests: failedTests(tests, 'Runtime unavailable') });
  }
};
`

type WorkerReply = { id: number; type: 'loaded' } | { id: number; type: 'result'; outcome: CodingRunOutcome }

let worker: Worker | null = null
let workerUrl: string | null = null
let pythonLoaded = false
let nextId = 1

function ensureWorker() {
  if (worker) return worker
  workerUrl ??= URL.createObjectURL(new Blob([WORKER_SOURCE], { type: 'text/javascript' }))
  worker = new Worker(workerUrl)
  pythonLoaded = false
  return worker
}

function resetWorker() {
  worker?.terminate()
  worker = null
  pythonLoaded = false
}

function notRunnable(language: CodingLanguage, tests: CodingTestCase[], message: string): CodingRunOutcome {
  return {
    ok: false,
    runnable: false,
    message,
    lines: [],
    tests: tests.map((test) => ({ id: test.id, label: test.label, passed: false, expected: test.expected, error: `Not executed (${language})` })),
  }
}

function runInWorker(runtime: BrowserRuntime, code: string, functionName: string, tests: CodingTestCase[]) {
  return new Promise<CodingRunOutcome>((resolve) => {
    const active = ensureWorker()
    const id = nextId++
    let timer = 0

    const finish = (outcome: CodingRunOutcome) => {
      window.clearTimeout(timer)
      active.removeEventListener('message', onMessage)
      active.removeEventListener('error', onError)
      resolve(outcome)
    }
    const arm = (ms: number) => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        resetWorker()
        finish({
          ok: false,
          runnable: true,
          lines: [{ level: 'error', text: `Stopped after ${Math.round(ms / 1000)}s — check for an infinite loop or very slow code.` }],
          tests: tests.map((test) => ({ id: test.id, label: test.label, passed: false, expected: test.expected, error: 'Timed out' })),
        })
      }, ms)
    }
    function onMessage(event: MessageEvent<WorkerReply>) {
      if (event.data.id !== id) return
      if (event.data.type === 'loaded') {
        pythonLoaded = true
        arm(RUN_TIMEOUT_MS)
        return
      }
      finish(event.data.outcome)
    }
    function onError() {
      resetWorker()
      finish({
        ok: false,
        runnable: true,
        lines: [{ level: 'error', text: 'The code runner crashed. Try again.' }],
        tests: tests.map((test) => ({ id: test.id, label: test.label, passed: false, expected: test.expected, error: 'Runner error' })),
      })
    }

    active.addEventListener('message', onMessage)
    active.addEventListener('error', onError)
    arm(runtime === 'python' && !pythonLoaded ? PYTHON_LOAD_TIMEOUT_MS : RUN_TIMEOUT_MS)
    active.postMessage({ id, runtime, code, functionName, tests })
  })
}

export function canExecuteInBrowser(language: CodingLanguage, functionName: string, tests: CodingTestCase[]) {
  return browserRuntime(language) != null && IDENTIFIER.test(functionName) && tests.length > 0
}

export async function runCodingSolution(input: {
  language: CodingLanguage
  code: string
  functionName: string
  tests: CodingTestCase[]
}): Promise<CodingRunOutcome> {
  const code = input.code.trim()
  if (!code) {
    return { ok: false, runnable: true, lines: [{ level: 'error', text: 'Write some code first.' }], tests: [] }
  }
  const runtime = browserRuntime(input.language)
  if (!runtime) {
    return notRunnable(input.language, input.tests, 'This language does not run in the browser. Use AI code review instead.')
  }
  if (!IDENTIFIER.test(input.functionName) || input.tests.length === 0) {
    return notRunnable(input.language, input.tests, 'This prompt has no automated tests. Use AI code review instead.')
  }
  return runInWorker(runtime, code, input.functionName, input.tests)
}

export function summarizeRun(outcome: CodingRunOutcome | null) {
  if (!outcome || !outcome.runnable || outcome.tests.length === 0) return ''
  const passed = outcome.tests.filter((test) => test.passed).length
  const failures = outcome.tests
    .filter((test) => !test.passed)
    .slice(0, 3)
    .map((test) => `${test.label}: ${test.error ?? 'failed'}`)
  return [`${passed}/${outcome.tests.length} sandbox tests passed.`, ...failures].join(' ')
}

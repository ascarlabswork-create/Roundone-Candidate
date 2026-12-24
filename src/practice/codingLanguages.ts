/** Any programming language id produced by `languageId` ("abap", "cpp", "objective-c", …). */
export type CodingLanguage = string

export type DrillLanguage = { id: CodingLanguage; label: string }

export type CodingTestCase = {
  id: string
  label: string
  /** Arguments passed to the solution function. */
  args: unknown[]
  expected: unknown
}

export type CodingStarters = Record<CodingLanguage, string>

/** Languages that can actually execute in the browser sandbox. Everything else gets AI review. */
export type BrowserRuntime = 'javascript' | 'python'

const RUNTIME_BY_ID: Record<string, BrowserRuntime> = {
  javascript: 'javascript',
  js: 'javascript',
  nodejs: 'javascript',
  'node-js': 'javascript',
  ecmascript: 'javascript',
  python: 'python',
  python3: 'python',
  py: 'python',
}

/** Stable id for any language label — must stay in sync with the edge function's `languageId`. */
export function languageId(label: string): CodingLanguage {
  const lower = label.trim().toLowerCase()
  if (!lower) return ''
  if (lower === 'c++') return 'cpp'
  if (lower === 'c#') return 'csharp'
  if (lower === 'f#') return 'fsharp'
  return lower
    .replace(/\+\+/g, 'pp')
    .replace(/#/g, 'sharp')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32)
}

export function browserRuntime(language: CodingLanguage): BrowserRuntime | null {
  return RUNTIME_BY_ID[languageId(language)] ?? null
}

export function languageLabel(languages: readonly DrillLanguage[], id: CodingLanguage) {
  return languages.find((language) => language.id === id)?.label ?? id
}

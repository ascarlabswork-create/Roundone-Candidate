export const DRILL_DIFFICULTIES = ['beginner', 'intermediate', 'advanced'] as const
export const DRILL_QUESTION_KINDS = ['coding', 'conceptual', 'scenario', 'behavioral', 'design'] as const
export const CODE_REVIEW_VERDICTS = ['likely_correct', 'partially_correct', 'incorrect', 'incomplete'] as const

export type DrillDifficulty = (typeof DRILL_DIFFICULTIES)[number]
export type DrillQuestionKind = (typeof DRILL_QUESTION_KINDS)[number]
export type CodeReviewVerdict = (typeof CODE_REVIEW_VERDICTS)[number]

export type DrillRequest = {
  skill: string
  topic: string
  interviewType: string
  targetRole: string
  difficulty: DrillDifficulty
  questionCount: number
  excludeQuestions: string[]
}

export type DrillLanguage = { id: string; label: string }
export type DrillTest = { id: string; label: string; args: unknown[]; expected: unknown }
export type DrillSection = { key: string; label: string; placeholder: string }
export type DrillCriterion = { label: string; keywords: string[] }

export type DrillQuestion = {
  id: string
  title: string
  prompt: string
  kind: DrillQuestionKind
  difficulty: DrillDifficulty
  languages: string[]
  function_name: string
  starters: Record<string, string>
  tests: DrillTest[]
  sections: DrillSection[]
  evaluation_criteria: DrillCriterion[]
  follow_up: string
  model_outline: string
}

export type Drill = {
  skill: string
  topic: string
  category: string
  difficulty: DrillDifficulty
  duration_min: number
  summary: string
  checklist: string[]
  languages: DrillLanguage[]
  questions: DrillQuestion[]
}

export type CodeReview = {
  verdict: CodeReviewVerdict
  score: number
  summary: string
  strengths: string[]
  issues: string[]
  edge_cases: string[]
  complexity: string
  suggestions: string[]
}

const BANNED =
  /\b(ready for the job|you will get hired|hiring decision|guaranteed|employability|real (google|amazon|meta|microsoft|netflix) interview|official interviewer feedback|percentile)\b/i

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]{0,47}$/
const MAX_TEST_JSON = 2_000
const MAX_STARTER = 4_000

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function text(value: unknown, max: number) {
  if (typeof value !== 'string') return ''
  return value.replace(/\s+/g, ' ').trim().slice(0, max)
}

/** Keeps line breaks — used for code. */
function code(value: unknown, max: number) {
  if (typeof value !== 'string') return ''
  return value.replace(/\r\n/g, '\n').replace(/^\n+|\s+$/g, '').slice(0, max)
}

function textList(value: unknown, maxItems: number, maxLen: number, minLen = 2) {
  if (!Array.isArray(value)) return []
  const result: string[] = []
  for (const item of value) {
    const entry = text(item, maxLen)
    if (entry.length < minLen || BANNED.test(entry)) continue
    if (result.some((existing) => existing.toLowerCase() === entry.toLowerCase())) continue
    result.push(entry)
    if (result.length >= maxItems) break
  }
  return result
}

function clampInt(value: unknown, min: number, max: number, fallback: number) {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : fallback
  return Math.min(max, Math.max(min, n))
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  const needle = text(value, 40).toLowerCase()
  return (allowed as readonly string[]).includes(needle) ? (needle as T) : fallback
}

/** Stable id for any programming language label: "C++" → "cpp", "Objective-C" → "objective-c". */
export function languageId(label: string) {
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

function readLanguages(value: unknown): DrillLanguage[] {
  if (!Array.isArray(value)) return []
  const result: DrillLanguage[] = []
  for (const item of value) {
    const row = asRecord(item)
    const label = text(row ? (row.label ?? row.name ?? row.id) : item, 32)
    const id = languageId(row && typeof row.id === 'string' ? row.id : label)
    if (!id || !label) continue
    if (result.some((existing) => existing.id === id)) continue
    result.push({ id, label })
    if (result.length >= 4) break
  }
  return result
}

function jsonSafe(value: unknown) {
  try {
    const encoded = JSON.stringify(value)
    if (encoded === undefined || encoded.length > MAX_TEST_JSON) return null
    return { value: JSON.parse(encoded) as unknown }
  } catch {
    return null
  }
}

function readTests(value: unknown, idPrefix: string): DrillTest[] {
  if (!Array.isArray(value)) return []
  const result: DrillTest[] = []
  for (const item of value) {
    const row = asRecord(item)
    if (!row || !Array.isArray(row.args) || !('expected' in row)) continue
    const args = jsonSafe(row.args)
    const expected = jsonSafe(row.expected)
    if (!args || !expected || !Array.isArray(args.value)) continue
    result.push({
      id: `${idPrefix}-t${result.length + 1}`,
      label: text(row.label, 120) || `Case ${result.length + 1}`,
      args: args.value,
      expected: expected.value,
    })
    if (result.length >= 5) break
  }
  return result
}

function readSections(value: unknown): DrillSection[] {
  if (!Array.isArray(value)) return []
  const result: DrillSection[] = []
  for (const item of value) {
    const row = asRecord(item)
    if (!row) continue
    const label = text(row.label, 60)
    if (label.length < 2) continue
    const key = (text(row.key, 40) || label).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
    if (!key || result.some((existing) => existing.key === key)) continue
    result.push({ key, label, placeholder: text(row.placeholder, 120) })
    if (result.length >= 5) break
  }
  return result
}

function readCriteria(value: unknown): DrillCriterion[] {
  if (!Array.isArray(value)) return []
  const result: DrillCriterion[] = []
  for (const item of value) {
    const row = asRecord(item)
    const label = text(row ? row.label : item, 100)
    if (label.length < 3 || BANNED.test(label)) continue
    const keywords = textList(row?.keywords, 6, 40, 2).map((keyword) => keyword.toLowerCase())
    result.push({ label, keywords: keywords.length > 0 ? keywords : [label.toLowerCase()] })
    if (result.length >= 5) break
  }
  return result
}

function readQuestion(
  value: unknown,
  index: number,
  drillLanguages: DrillLanguage[],
  fallbackDifficulty: DrillDifficulty,
): DrillQuestion | null {
  const row = asRecord(value)
  if (!row) return null
  const prompt = text(row.prompt ?? row.question, 1600)
  const title = text(row.title, 100)
  if (prompt.length < 20 || title.length < 3 || BANNED.test(prompt)) return null
  const criteria = readCriteria(row.evaluation_criteria ?? row.evaluationCriteria ?? row.expected_points)
  if (criteria.length < 2) return null

  const id = `q${index + 1}`
  let kind = oneOf(row.kind, DRILL_QUESTION_KINDS, 'conceptual')
  const known = new Set(drillLanguages.map((language) => language.id))
  const rawStarters = asRecord(row.starters) ?? {}
  const starters: Record<string, string> = {}
  for (const [rawKey, rawCode] of Object.entries(rawStarters)) {
    const key = languageId(rawKey)
    const body = code(rawCode, MAX_STARTER)
    if (key && known.has(key) && body) starters[key] = body
  }
  const languages = drillLanguages.map((language) => language.id).filter((languageKey) => languageKey in starters)
  const functionName = text(row.function_name ?? row.functionName, 48)

  // A coding prompt without at least one starter has nothing to edit — treat it as conceptual.
  if (kind === 'coding' && languages.length === 0) kind = 'conceptual'
  const isCoding = kind === 'coding'

  return {
    id,
    title,
    prompt,
    kind,
    difficulty: oneOf(row.difficulty, DRILL_DIFFICULTIES, fallbackDifficulty),
    languages: isCoding ? languages : [],
    function_name: isCoding && IDENTIFIER.test(functionName) ? functionName : '',
    starters: isCoding ? starters : {},
    tests: isCoding && IDENTIFIER.test(functionName) ? readTests(row.tests, id) : [],
    sections: isCoding ? [] : readSections(row.sections ?? row.answer_sections),
    evaluation_criteria: criteria,
    follow_up: text(row.follow_up ?? row.followUp, 300),
    model_outline: text(row.model_outline ?? row.modelOutline, 600),
  }
}

export function readDrillRequest(body: Record<string, unknown>): DrillRequest | null {
  const skill = text(body.skill, 60)
  const topic = text(body.topic, 120)
  const interviewType = text(body.interview_type ?? body.interviewType, 60)
  if (!skill && !topic && !interviewType) return null
  return {
    skill,
    topic,
    interviewType,
    targetRole: text(body.target_role ?? body.targetRole, 80),
    difficulty: oneOf(body.difficulty, DRILL_DIFFICULTIES, 'intermediate'),
    questionCount: clampInt(body.question_count ?? body.questionCount, 2, 4, 3),
    excludeQuestions: textList(body.exclude_questions ?? body.excludeQuestions, 30, 300, 10),
  }
}

export function drillSystemPrompt(request: DrillRequest) {
  return [
    'You design short, timed interview-practice drills for jobround.ai. This is practice only, not a real interview or official feedback.',
    'The drill must be specific to the requested skill (and topic, if given). The skill can be anything: a programming language, framework, tool, platform, domain, soft skill, or business skill. Never assume it is software unless it is.',
    'First decide which question kinds genuinely fit this skill:',
    '- coding: only when the skill is a programming/query/scripting language, framework, library, or algorithms topic where writing code is how candidates are interviewed.',
    '- conceptual: explain how something works, trade-offs, definitions in depth.',
    '- scenario: realistic on-the-job situation to diagnose or handle (good for tools, platforms, operations, business, and non-technical skills).',
    '- behavioral: past-experience questions answered with a STAR-style story.',
    '- design: architecture, system, data model, or process design.',
    'Mix kinds when it fits (for example a language skill may get coding plus one conceptual question). Non-technical skills must not get coding questions.',
    'languages: the programming languages a candidate would realistically use for THIS skill, most relevant first, max 4. If the skill is itself a language (for example ABAP, Kotlin, SQL, Rust, COBOL), list only that language unless a second one is genuinely standard. Use an empty array when no question is coding. Never default to JavaScript unless the skill is JavaScript-related.',
    'For each coding question: give function_name (a valid identifier), and starters with a compilable function/method skeleton for EVERY listed language, keyed by the exact language label. Use idiomatic structure for the language (for example a METHOD in a class for ABAP, a SELECT skeleton comment for SQL).',
    'tests: only when the task is a pure, deterministic function whose inputs and output are plain JSON; give 2 to 4 cases as { label, args: [positional JSON arguments], expected: JSON }. Double-check every expected value. Otherwise return an empty tests array.',
    'Do not use stock puzzles (Two Sum, FizzBuzz, reverse a string, palindrome, Fibonacci) unless the skill is explicitly algorithms/DSA. Ground coding tasks in how the skill is used at work.',
    'For non-coding questions give 2 to 4 sections that structure a strong answer for that question (for example Situation/Task/Action/Result for behavioral, or Diagnosis/Steps/Risks for a scenario), each { key, label, placeholder }.',
    'evaluation_criteria: 3 to 5 rubric items { label, keywords } that an expert interviewer for this skill would check; keywords are 2 to 6 lowercase words or short phrases a strong answer would contain.',
    'difficulty of every question must match the requested difficulty. title is under 80 characters. prompt is self-contained and under 900 characters.',
    'category: a 1-3 word label for the drill style (for example "Coding", "Concepts & scenarios", "Behavioral").',
    'summary: one sentence describing the drill. checklist: 3 or 4 short reminders for this skill.',
    request.excludeQuestions.length > 0 ? 'Do not repeat or lightly reword any question in exclude_questions.' : '',
    'Do not invent candidate experience or claim questions come from a real company.',
    'Return JSON only: { category, summary, checklist, languages: [{ id, label }], questions: [{ title, prompt, kind, difficulty, function_name, starters, tests, sections, evaluation_criteria, follow_up, model_outline }] }.',
  ]
    .filter(Boolean)
    .join('\n')
}

export function drillModelPayload(request: DrillRequest) {
  return {
    skill: request.skill || request.interviewType,
    topic: request.topic,
    interview_type: request.interviewType,
    target_role: request.targetRole,
    difficulty: request.difficulty,
    question_count: request.questionCount,
    exclude_questions: request.excludeQuestions,
  }
}

export function normalizeDrill(value: unknown, request: DrillRequest): Drill | null {
  const row = asRecord(value)
  if (!row) return null
  const languages = readLanguages(row.languages)
  const rawQuestions = Array.isArray(row.questions) ? row.questions : []
  const questions: DrillQuestion[] = []
  const seen = new Set<string>()
  for (const item of rawQuestions) {
    const question = readQuestion(item, questions.length, languages, request.difficulty)
    if (!question) continue
    const key = question.prompt.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    questions.push(question)
    if (questions.length >= request.questionCount) break
  }
  if (questions.length === 0) return null

  const usedLanguages = new Set(questions.flatMap((question) => question.languages))
  const summary = text(row.summary, 240)
  return {
    skill: request.skill || request.interviewType || request.topic,
    topic: request.topic,
    category: text(row.category, 40) || 'Practice drill',
    difficulty: request.difficulty,
    duration_min: Math.min(30, Math.max(10, questions.length * 5)),
    summary: summary && !BANNED.test(summary) ? summary : '',
    checklist: textList(row.checklist, 4, 80, 3),
    languages: languages.filter((language) => usedLanguages.has(language.id)),
    questions,
  }
}

export type CodeReviewRequest = {
  title: string
  prompt: string
  language: string
  code: string
  criteria: string[]
  executed: string
}

export function readCodeReviewRequest(body: Record<string, unknown>): CodeReviewRequest | null {
  const question = asRecord(body.question) ?? {}
  const request = {
    title: text(question.title, 100),
    prompt: text(question.prompt, 1600),
    language: text(body.language, 32),
    code: code(body.code, 12_000),
    criteria: textList(question.criteria ?? question.evaluation_criteria, 5, 100, 3),
    executed: text(body.executed, 600),
  }
  if (request.prompt.length < 20 || !request.language || request.code.length < 10) return null
  return request
}

export function codeReviewSystemPrompt() {
  return [
    'You are a senior engineer reviewing one practice coding answer on jobround.ai. This is practice feedback only, not a hiring decision.',
    'You did NOT run the code and cannot run it. Review it statically by reading it. Never claim it compiled, ran, or passed tests, and never invent program output.',
    'If "executed" is provided, it is a real test summary from the browser sandbox; you may reference it but do not contradict it.',
    'Judge correctness against the prompt, idiomatic use of the stated language, edge cases, and complexity. Respect the language exactly as given, including niche or legacy languages.',
    'verdict: likely_correct, partially_correct, incorrect, or incomplete (unchanged starter, stub, or unrelated code is incomplete).',
    'score: integer 0-10 (0 for empty/stub/unrelated code).',
    'Return JSON only: { verdict, score, summary, strengths, issues, edge_cases, complexity, suggestions }.',
    'summary is 1-2 sentences. strengths, issues, edge_cases, suggestions are arrays of at most 4 short strings. complexity is one short line, or empty if not applicable.',
  ].join('\n')
}

export function normalizeCodeReview(value: unknown): CodeReview | null {
  const row = asRecord(value)
  if (!row) return null
  const summary = text(row.summary, 300)
  if (summary.length < 12 || BANNED.test(summary)) return null
  return {
    verdict: oneOf(row.verdict, CODE_REVIEW_VERDICTS, 'incomplete'),
    score: clampInt(row.score, 0, 10, 0),
    summary,
    strengths: textList(row.strengths, 4, 160, 4),
    issues: textList(row.issues, 4, 160, 4),
    edge_cases: textList(row.edge_cases ?? row.edgeCases, 4, 160, 4),
    complexity: text(row.complexity, 120),
    suggestions: textList(row.suggestions, 4, 160, 4),
  }
}

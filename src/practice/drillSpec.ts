import {
  DRILL_DIFFICULTIES,
  PRACTICE_QUESTION_KINDS,
  type AnswerSection,
  type DrillDifficulty,
  type PracticeDrill,
  type PracticeQuestion,
  type PracticeQuestionKind,
} from '../data/practiceDrills.ts'
import { languageId, type CodingTestCase, type DrillLanguage } from './codingLanguages.ts'

export const CODE_REVIEW_VERDICTS = ['likely_correct', 'partially_correct', 'incorrect', 'incomplete'] as const
export type CodeReviewVerdict = (typeof CODE_REVIEW_VERDICTS)[number]

export type CodeReview = {
  verdict: CodeReviewVerdict
  score: number
  summary: string
  strengths: string[]
  issues: string[]
  edgeCases: string[]
  complexity: string
  suggestions: string[]
}

export const CODE_REVIEW_VERDICT_LABELS: Record<CodeReviewVerdict, string> = {
  likely_correct: 'Looks correct',
  partially_correct: 'Partially correct',
  incorrect: 'Has bugs',
  incomplete: 'Incomplete',
}

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]{0,47}$/

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function text(value: unknown, max: number) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function textList(value: unknown, maxItems: number, maxLen: number) {
  if (!Array.isArray(value)) return []
  return value
    .map((item) => text(item, maxLen))
    .filter(Boolean)
    .slice(0, maxItems)
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  const needle = text(value, 40).toLowerCase()
  return (allowed as readonly string[]).includes(needle) ? (needle as T) : fallback
}

function readLanguages(value: unknown): DrillLanguage[] {
  if (!Array.isArray(value)) return []
  const result: DrillLanguage[] = []
  for (const item of value) {
    const row = asRecord(item)
    const label = text(row?.label, 32)
    const id = languageId(text(row?.id, 32) || label)
    if (!id || !label || result.some((existing) => existing.id === id)) continue
    result.push({ id, label })
  }
  return result
}

function readTests(value: unknown): CodingTestCase[] {
  if (!Array.isArray(value)) return []
  const result: CodingTestCase[] = []
  for (const item of value) {
    const row = asRecord(item)
    if (!row || !Array.isArray(row.args) || !('expected' in row)) continue
    result.push({
      id: text(row.id, 40) || `t${result.length + 1}`,
      label: text(row.label, 120) || `Case ${result.length + 1}`,
      args: row.args,
      expected: row.expected,
    })
  }
  return result
}

function readSections(value: unknown): AnswerSection[] {
  if (!Array.isArray(value)) return []
  const result: AnswerSection[] = []
  for (const item of value) {
    const row = asRecord(item)
    const key = text(row?.key, 40)
    const label = text(row?.label, 60)
    if (!key || !label || result.some((existing) => existing.key === key)) continue
    result.push({ key, label, placeholder: text(row?.placeholder, 120) })
  }
  return result
}

function readQuestion(value: unknown, index: number, drillLanguages: Set<string>, fallback: DrillDifficulty) {
  const row = asRecord(value)
  if (!row) return null
  const title = text(row.title, 100)
  const prompt = text(row.prompt, 1600)
  const expectedPoints = (Array.isArray(row.evaluation_criteria) ? row.evaluation_criteria : [])
    .map((item) => {
      const point = asRecord(item)
      const label = text(point?.label, 100)
      const keywords = textList(point?.keywords, 6, 40)
      return label ? { label, keywords: keywords.length > 0 ? keywords : [label.toLowerCase()] } : null
    })
    .filter((point): point is PracticeQuestion['expectedPoints'][number] => point != null)
  if (!title || !prompt || expectedPoints.length === 0) return null

  const startersRow = asRecord(row.starters) ?? {}
  const starters: Record<string, string> = {}
  for (const [key, body] of Object.entries(startersRow)) {
    if (drillLanguages.has(key) && typeof body === 'string' && body.trim()) starters[key] = body
  }
  const languages = textList(row.languages, 4, 32).filter((id) => id in starters)
  let kind: PracticeQuestionKind = oneOf(row.kind, PRACTICE_QUESTION_KINDS, 'conceptual')
  if (kind === 'coding' && languages.length === 0) kind = 'conceptual'
  const functionName = text(row.function_name, 48)
  const testable = kind === 'coding' && IDENTIFIER.test(functionName)

  const question: PracticeQuestion = {
    id: text(row.id, 20) || `q${index + 1}`,
    title,
    prompt,
    kind,
    difficulty: oneOf(row.difficulty, DRILL_DIFFICULTIES, fallback),
    languages: kind === 'coding' ? languages : [],
    starters: kind === 'coding' ? starters : {},
    functionName: testable ? functionName : '',
    tests: testable ? readTests(row.tests) : [],
    sections: kind === 'coding' ? [] : readSections(row.sections),
    expectedPoints,
    followUp: text(row.follow_up, 300),
    modelOutline: text(row.model_outline, 600),
  }
  return question
}

/** Parses the `practice_drill` edge-function response. Returns null rather than inventing content. */
export function parseGeneratedDrill(value: unknown): PracticeDrill | null {
  const row = asRecord(asRecord(value)?.drill)
  if (!row) return null
  const difficulty = oneOf(row.difficulty, DRILL_DIFFICULTIES, 'intermediate')
  const languages = readLanguages(row.languages)
  const languageIds = new Set(languages.map((language) => language.id))
  const questions = (Array.isArray(row.questions) ? row.questions : [])
    .map((item, index) => readQuestion(item, index, languageIds, difficulty))
    .filter((question): question is PracticeQuestion => question != null)
  if (questions.length === 0) return null
  const skill = text(row.skill, 60)
  if (!skill) return null
  const used = new Set(questions.flatMap((question) => question.languages))
  const durationMin = typeof row.duration_min === 'number' && Number.isFinite(row.duration_min) ? Math.round(row.duration_min) : 15
  return {
    skill,
    topic: text(row.topic, 120),
    category: text(row.category, 40) || 'Practice drill',
    difficulty,
    durationMin: Math.min(30, Math.max(5, durationMin)),
    summary: text(row.summary, 240),
    checklist: textList(row.checklist, 4, 80),
    languages: languages.filter((language) => used.has(language.id)),
    questions,
  }
}

export function parseCodeReview(value: unknown): CodeReview | null {
  const row = asRecord(asRecord(value)?.review)
  if (!row) return null
  const summary = text(row.summary, 300)
  if (!summary) return null
  const score = typeof row.score === 'number' && Number.isFinite(row.score) ? Math.round(row.score) : null
  if (score == null || score < 0 || score > 10) return null
  return {
    verdict: oneOf(row.verdict, CODE_REVIEW_VERDICTS, 'incomplete'),
    score,
    summary,
    strengths: textList(row.strengths, 4, 160),
    issues: textList(row.issues, 4, 160),
    edgeCases: textList(row.edge_cases, 4, 160),
    complexity: text(row.complexity, 120),
    suggestions: textList(row.suggestions, 4, 160),
  }
}

export function drillHasCoding(drill: PracticeDrill) {
  return drill.questions.some((question) => question.kind === 'coding')
}

export function drillStorageKey(skill: string) {
  return `roundone.practice.drill.${skill.trim().toLowerCase().replace(/\s+/g, '-').slice(0, 60)}`
}

import { INTERVIEW_TYPES, type InterviewType } from './catalogs.ts'
import type { CodingStarters, CodingTestCase, DrillLanguage } from '../practice/codingLanguages.ts'

export const PRACTICE_QUESTION_KINDS = ['coding', 'conceptual', 'scenario', 'behavioral', 'design'] as const
export const DRILL_DIFFICULTIES = ['beginner', 'intermediate', 'advanced'] as const

export type PracticeQuestionKind = (typeof PRACTICE_QUESTION_KINDS)[number]
export type DrillDifficulty = (typeof DRILL_DIFFICULTIES)[number]

export type AnswerSection = { key: string; label: string; placeholder: string }

export type PracticeQuestion = {
  id: string
  title: string
  prompt: string
  kind: PracticeQuestionKind
  difficulty: DrillDifficulty
  /** Language ids this coding question has starters for, most relevant first. */
  languages: string[]
  starters: CodingStarters
  /** Entry function name used by Run / Test; empty when the task is not testable. */
  functionName: string
  tests: CodingTestCase[]
  /** Answer structure for non-coding questions (for example STAR for behavioral). */
  sections: AnswerSection[]
  expectedPoints: Array<{ label: string; keywords: string[] }>
  followUp: string
  modelOutline: string
}

export type PracticeDrill = {
  /** Skill, interview type, or topic the drill was generated for. */
  skill: string
  topic: string
  category: string
  difficulty: DrillDifficulty
  durationMin: number
  summary: string
  checklist: string[]
  languages: DrillLanguage[]
  questions: PracticeQuestion[]
}

export function practiceTypeSlug(type: InterviewType) {
  return type.toLowerCase().replace(/\s+/g, '-')
}

export function practiceTypeFromSlug(slug: string | undefined): InterviewType | null {
  if (!slug) return null
  const normalized = slug.trim().toLowerCase()
  return INTERVIEW_TYPES.find((type) => practiceTypeSlug(type) === normalized) ?? null
}

export function starterForLanguage(question: PracticeQuestion, language: string) {
  return question.starters[language] ?? ''
}

export function isAttemptedAnswer(question: PracticeQuestion, text: string) {
  const trimmed = text.trim()
  if (!trimmed) return false
  return !Object.values(question.starters).some((starter) => starter.trim() === trimmed)
}

export function coverageForAnswer(answer: string, points: PracticeQuestion['expectedPoints']) {
  const text = answer.toLowerCase()
  const covered: string[] = []
  const missed: string[] = []
  for (const point of points) {
    const hit = point.keywords.some((keyword) => text.includes(keyword.toLowerCase()))
    if (hit) covered.push(point.label)
    else missed.push(point.label)
  }
  return { covered, missed }
}

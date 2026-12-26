import { readJson, writeJson } from '../lib/storage.ts'
import { parsePreparationResult, parsePreparationTopicDetail, type PreparationInput, type PreparationResult, type PreparationTopicDetail } from './aiModel.ts'
import { DEFAULT_STUDY_SETTINGS, STUDY_MINUTES_OPTIONS, type StudySettings } from './schedule.ts'

export type SavedPlan = {
  version: 2
  planId: string
  /** Background text is never stored; only role, level, round and skills identify the plan. */
  input: PreparationInput
  result: PreparationResult
  generatedAt: string
  lastOpenedAt: string
  completed: string[]
  settings: StudySettings
  details: Record<string, PreparationTopicDetail>
}

type PlanBook = { version: 2; activePlanId: string; plans: Record<string, SavedPlan> }

const MAX_PLANS = 8
const MAX_ID = 40

function key(userId: string) {
  return `jobround.prep.plans.v2.${encodeURIComponent(userId || 'anonymous')}`
}

function store(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

function readBook(userId: string): PlanBook {
  if (!store()) return { version: 2, activePlanId: '', plans: {} }
  const raw = readJson<PlanBook | null>(key(userId), null)
  if (!raw || raw.version !== 2 || typeof raw.plans !== 'object' || raw.plans == null) return { version: 2, activePlanId: '', plans: {} }
  return raw
}

function writeBook(userId: string, book: PlanBook) {
  if (!store()) return
  const ordered = Object.values(book.plans).sort((a, b) => b.lastOpenedAt.localeCompare(a.lastOpenedAt))
  const kept = ordered.slice(0, MAX_PLANS)
  try {
    writeJson(key(userId), { version: 2, activePlanId: book.activePlanId, plans: Object.fromEntries(kept.map((plan) => [plan.planId, plan])) })
  } catch {
    // Storage full: keep only the active plan.
    const active = book.plans[book.activePlanId]
    try {
      writeJson(key(userId), { version: 2, activePlanId: active ? active.planId : '', plans: active ? { [active.planId]: active } : {} })
    } catch {
      /* storage unavailable */
    }
  }
}

function parsePlan(value: unknown): SavedPlan | null {
  const row = value as SavedPlan | null
  if (!row || row.version !== 2 || typeof row.planId !== 'string' || !row.input) return null
  const result = parsePreparationResult(toStoredResult(row.result))
  if (!result) return null
  const details: Record<string, PreparationTopicDetail> = {}
  for (const [topic, detail] of Object.entries(row.details ?? {})) {
    const parsed = parsePreparationTopicDetail(toStoredDetail(detail), topic)
    if (parsed) details[topic] = parsed
  }
  const minutes = row.settings?.minutesPerDay
  return {
    version: 2,
    planId: row.planId.slice(0, MAX_ID),
    input: {
      targetRole: String(row.input.targetRole ?? ''),
      experienceLevel: String(row.input.experienceLevel ?? ''),
      skills: Array.isArray(row.input.skills) ? row.input.skills.filter((skill) => typeof skill === 'string').slice(0, 12) : [],
      interviewType: String(row.input.interviewType ?? ''),
      resumeText: '',
    },
    result,
    generatedAt: String(row.generatedAt ?? ''),
    lastOpenedAt: String(row.lastOpenedAt ?? row.generatedAt ?? ''),
    completed: Array.isArray(row.completed) ? row.completed.filter((id) => typeof id === 'string').slice(0, 200) : [],
    settings: {
      minutesPerDay: (STUDY_MINUTES_OPTIONS as readonly number[]).includes(minutes) ? minutes : DEFAULT_STUDY_SETTINGS.minutesPerDay,
      interviewDate: /^\d{4}-\d{2}-\d{2}$/.test(row.settings?.interviewDate ?? '') ? row.settings.interviewDate : '',
    },
    details,
  }
}

/** Saved plans use client field names; the parsers read the API's snake_case, so map back before re-validating. */
function toStoredResult(result: PreparationResult) {
  return {
    profile_summary: result?.profileSummary,
    alignment: result?.alignment,
    topics: (result?.topics ?? []).map((topic) => ({
      topic: topic.topic,
      source: topic.source,
      priority: topic.priority,
      why: topic.why,
      overview: topic.overview,
      performance_note: topic.performanceNote,
      subtopics: topic.subtopics,
    })),
    uncovered_skills: result?.uncoveredSkills,
    focus_areas: (result?.focusAreas ?? []).map((area) => ({
      area: area.area,
      why: area.why,
      sample_question: area.sampleQuestion,
      topic: area.topic,
      source: area.source,
    })),
    practice_recommendations: (result?.practiceRecommendations ?? []).map((item) => ({
      topic: item.topic,
      question_count: item.questionCount,
      difficulty: item.difficulty,
      reason: item.reason,
    })),
  }
}

function toStoredDetail(detail: PreparationTopicDetail) {
  return {
    overview: detail?.overview,
    key_takeaways: detail?.keyTakeaways,
    resources: detail?.resources,
    subtopics: (detail?.subtopics ?? []).map((sub) => ({
      name: sub.name,
      explanation: sub.explanation,
      example: sub.example,
      pitfalls: sub.pitfalls,
      check_question: sub.checkQuestion,
    })),
  }
}

export function newPlanId() {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
}

export function listPlans(userId: string) {
  return Object.values(readBook(userId).plans)
    .map(parsePlan)
    .filter((plan): plan is SavedPlan => plan != null)
    .sort((a, b) => b.lastOpenedAt.localeCompare(a.lastOpenedAt))
}

export function readActivePlan(userId: string) {
  const book = readBook(userId)
  return parsePlan(book.plans[book.activePlanId]) ?? listPlans(userId)[0] ?? null
}

export function savePlan(userId: string, plan: SavedPlan) {
  const book = readBook(userId)
  book.plans[plan.planId] = { ...plan, lastOpenedAt: new Date().toISOString() }
  book.activePlanId = plan.planId
  writeBook(userId, book)
}

export function openPlan(userId: string, planId: string) {
  const book = readBook(userId)
  const plan = parsePlan(book.plans[planId])
  if (!plan) return null
  savePlan(userId, plan)
  return plan
}

export function deletePlan(userId: string, planId: string) {
  const book = readBook(userId)
  delete book.plans[planId]
  if (book.activePlanId === planId) book.activePlanId = ''
  writeBook(userId, book)
}

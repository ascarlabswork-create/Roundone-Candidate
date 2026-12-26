import type { PracticeSessionSummary } from '../practice/progressModel.ts'
import { topicKey, topicsRelate } from './aiModel.ts'

export type PracticePerformance = {
  sessions: number
  topics: Array<{ topic: string; averageScore: number; attempts: number }>
  toReview: string[]
  strengths: string[]
}

export type WeakArea = {
  topic: string
  /** Practice average on the 1–10 scale, when the topic has scored answers. */
  score: number | null
  attempts: number
  reason: string
}

const WEAK_SCORE = 6

/**
 * Practice results for the plan. Session averages are attributed to every topic the session covered,
 * and drill scores add to the same totals, so a topic's score reflects all recorded answers.
 */
export function buildPracticePerformance(
  sessions: Array<Pick<PracticeSessionSummary, 'topics' | 'averageScore' | 'questionsAnswered'>>,
  progress: { strengths: string[]; topicsToReview: string[] } | null,
  drills: Array<{ topic: string; score: number }> = [],
): PracticePerformance {
  const totals = new Map<string, { topic: string; weighted: number; attempts: number }>()
  const add = (topic: string, score: number, attempts: number) => {
    const key = topicKey(topic)
    if (!key || attempts < 1) return
    const current = totals.get(key) ?? { topic: topic.trim(), weighted: 0, attempts: 0 }
    current.weighted += score * attempts
    current.attempts += attempts
    totals.set(key, current)
  }
  for (const session of sessions) {
    if (session.averageScore == null) continue
    for (const topic of session.topics) add(topic, session.averageScore, Math.max(1, session.questionsAnswered))
  }
  for (const drill of drills) add(drill.topic, drill.score, 1)

  return {
    sessions: sessions.length,
    topics: [...totals.values()]
      .map((entry) => ({ topic: entry.topic, averageScore: Math.round((entry.weighted / entry.attempts) * 10) / 10, attempts: entry.attempts }))
      .sort((a, b) => a.averageScore - b.averageScore)
      .slice(0, 20),
    toReview: [...new Set((progress?.topicsToReview ?? []).map((item) => item.trim()).filter(Boolean))].slice(0, 8),
    strengths: [...new Set((progress?.strengths ?? []).map((item) => item.trim()).filter(Boolean))].slice(0, 8),
  }
}

export function hasPracticePerformance(performance: PracticePerformance | null) {
  return Boolean(performance && (performance.topics.length > 0 || performance.toReview.length > 0))
}

/** Weak areas inside this plan: low practice scores and gaps flagged in practice feedback. */
export function weakAreasForPlan(
  plan: Array<string | { topic: string; subtopics: Array<{ name: string }> }>,
  performance: PracticePerformance | null,
): WeakArea[] {
  if (!performance) return []
  const areas: WeakArea[] = []
  const inPlan = (label: string) => {
    for (const entry of plan) {
      const topic = typeof entry === 'string' ? entry : entry.topic
      if (topicsRelate(topic, label)) return topic
      if (typeof entry !== 'string' && entry.subtopics.some((sub) => topicsRelate(sub.name, label))) return topic
    }
    return ''
  }

  for (const entry of performance.topics) {
    const topic = inPlan(entry.topic)
    if (!topic || entry.averageScore >= WEAK_SCORE) continue
    areas.push({
      topic,
      score: entry.averageScore,
      attempts: entry.attempts,
      reason: `Practice average ${entry.averageScore}/10 across ${entry.attempts} answer${entry.attempts === 1 ? '' : 's'}.`,
    })
  }
  for (const flagged of performance.toReview) {
    const topic = inPlan(flagged)
    if (!topic || areas.some((area) => area.topic === topic)) continue
    areas.push({ topic, score: null, attempts: 0, reason: `Flagged for review in practice feedback: ${flagged}.` })
  }
  return areas
}

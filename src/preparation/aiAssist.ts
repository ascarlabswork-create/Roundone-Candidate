import { supabase } from '../lib/supabase.ts'
import {
  PREPARATION_AI_FUNCTION,
  PREPARATION_AI_MODE,
  PREPARATION_TIMEOUT_MS,
  PREPARATION_TOPIC_MODE,
  PREPARATION_TOPIC_TIMEOUT_MS,
  parsePreparationResult,
  parsePreparationTopicDetail,
  preparationRequestInput,
  type PreparationInput,
  type PreparationResult,
  type PreparationTopic,
  type PreparationTopicDetail,
} from './aiModel.ts'
import { hasPracticePerformance, type PracticePerformance } from './performance.ts'

export type PreparationAssistOutcome =
  | { ok: true; result: PreparationResult }
  | { ok: false; reason: 'consent_required' | 'unavailable' }

function withTimeout<T>(promise: Promise<T>, ms: number) {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('timeout')), ms)
    promise.then(
      (value) => {
        window.clearTimeout(timer)
        resolve(value)
      },
      (error) => {
        window.clearTimeout(timer)
        reject(error)
      },
    )
  })
}

function failedResult(data: unknown) {
  return typeof data === 'object' && data != null && 'error' in data && !('profile_summary' in data) && !('profileSummary' in data) && !('subtopics' in data)
}

async function errorCode(error: unknown) {
  const context = (error as { context?: { json?: () => Promise<unknown> } } | null)?.context
  if (!context?.json) return null
  try {
    const body = (await context.json()) as { error?: unknown } | null
    return typeof body?.error === 'string' ? body.error : null
  } catch {
    return null
  }
}

export async function requestPreparationAssist(
  input: PreparationInput,
  backgroundConsent: boolean,
  performance: PracticePerformance | null,
): Promise<PreparationAssistOutcome> {
  const payload = preparationRequestInput(input, backgroundConsent)
  try {
    const invoke = supabase.functions.invoke(PREPARATION_AI_FUNCTION, {
      body: {
        mode: PREPARATION_AI_MODE,
        input: payload,
        performance: hasPracticePerformance(performance) ? performance : null,
      },
    })
    const { data, error } = await withTimeout(invoke, PREPARATION_TIMEOUT_MS)
    if (error && (await errorCode(error)) === 'consent_required') return { ok: false, reason: 'consent_required' }
    if (error || data == null || failedResult(data)) {
      console.error('preparation assist failed')
      return { ok: false, reason: 'unavailable' }
    }
    const parsed = parsePreparationResult(data)
    if (!parsed) {
      console.error('preparation assist validation failed')
      return { ok: false, reason: 'unavailable' }
    }
    return { ok: true, result: parsed }
  } catch (error) {
    console.error('preparation assist unavailable', error instanceof Error ? error.message : 'error')
    return { ok: false, reason: 'unavailable' }
  }
}

/** Learn Topic: explanations, examples and link-checked resources. No background text is involved. */
export async function requestPreparationTopic(input: PreparationInput, topic: PreparationTopic): Promise<PreparationTopicDetail | null> {
  try {
    const invoke = supabase.functions.invoke(PREPARATION_AI_FUNCTION, {
      body: {
        mode: PREPARATION_TOPIC_MODE,
        input: {
          targetRole: input.targetRole.trim().slice(0, 80),
          experienceLevel: input.experienceLevel.trim().slice(0, 40),
          interviewType: input.interviewType.trim().slice(0, 60),
          skills: input.skills.slice(0, 12),
        },
        topic: { topic: topic.topic, subtopics: topic.subtopics.map((sub) => sub.name) },
      },
    })
    const { data, error } = await withTimeout(invoke, PREPARATION_TOPIC_TIMEOUT_MS)
    if (error || data == null || failedResult(data)) return null
    return parsePreparationTopicDetail(data, topic.topic)
  } catch {
    return null
  }
}

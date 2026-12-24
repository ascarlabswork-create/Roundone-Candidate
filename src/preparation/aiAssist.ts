import { supabase } from '../lib/supabase.ts'
import {
  PREPARATION_AI_FUNCTION,
  PREPARATION_AI_MODE,
  PREPARATION_TIMEOUT_MS,
  parsePreparationResult,
  preparationRequestInput,
  type PreparationInput,
  type PreparationResult,
} from './aiModel.ts'

const memoryCache = new Map<string, PreparationResult>()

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
  return typeof data === 'object' && data != null && 'error' in data && !('profile_summary' in data) && !('profileSummary' in data)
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
  cacheKey: string,
  backgroundConsent: boolean,
): Promise<PreparationAssistOutcome> {
  const payload = preparationRequestInput(input, backgroundConsent)
  const key = `${cacheKey}|${payload.backgroundConsent ? 'bg' : 'no-bg'}`
  const cached = memoryCache.get(key)
  if (cached) return { ok: true, result: cached }

  try {
    const invoke = supabase.functions.invoke(PREPARATION_AI_FUNCTION, {
      body: { mode: PREPARATION_AI_MODE, input: payload },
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
    memoryCache.set(key, parsed)
    return { ok: true, result: parsed }
  } catch (error) {
    console.error('preparation assist unavailable', error instanceof Error ? error.message : 'error')
    return { ok: false, reason: 'unavailable' }
  }
}

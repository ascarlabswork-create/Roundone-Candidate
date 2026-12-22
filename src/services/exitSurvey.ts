import { FunctionsHttpError } from '@supabase/supabase-js'
import type { ExitSurveyAnswers, ExitSurveyApp } from '../../supabase/functions/exit-survey/survey.ts'
import { supabase } from '../lib/supabase.ts'

export const EXIT_SURVEY_FUNCTION = 'exit-survey'

const PREPARE_TIMEOUT_MS = 5000
const SEND_TIMEOUT_MS = 8000

export type ExitSurveyTicket = { inviteId: string; sendKey: string }

export type ExitSurveyLoadResult =
  | { status: 'ready'; app: ExitSurveyApp }
  | { status: 'submitted' | 'expired' | 'invalid' | 'error' }

export type ExitSurveySubmitResult = 'submitted' | 'already_submitted' | 'expired' | 'invalid' | 'error'

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

async function errorCode(error: unknown) {
  if (!(error instanceof FunctionsHttpError)) return null
  const context: unknown = error.context
  if (!(context instanceof Response)) return null
  try {
    const code = asRecord(await context.clone().json())?.error
    return typeof code === 'string' ? code : null
  } catch {
    return null
  }
}

function invoke(body: Record<string, unknown>) {
  return supabase.functions.invoke(EXIT_SURVEY_FUNCTION, { body })
}

async function invokeWithTimeout(body: Record<string, unknown>, timeoutMs: number) {
  const request = invoke(body)
  const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs))
  return Promise.race([request, timeout])
}

/** Call while still signed in, right before deleting. Never throws: the survey must not block deletion. */
export async function prepareExitSurvey(app: ExitSurveyApp): Promise<ExitSurveyTicket | null> {
  try {
    const result = await invokeWithTimeout(
      { action: 'prepare', app, origin: window.location.origin },
      PREPARE_TIMEOUT_MS,
    )
    const row = asRecord(result?.data)
    if (!result || result.error || typeof row?.invite_id !== 'string' || typeof row.send_key !== 'string') return null
    return { inviteId: row.invite_id, sendKey: row.send_key }
  } catch {
    return null
  }
}

/** Call after the account is deleted. Emails the deletion confirmation with the survey link. Never throws. */
export async function sendExitSurvey(ticket: ExitSurveyTicket | null) {
  if (!ticket) return
  try {
    await invokeWithTimeout({ action: 'send', invite_id: ticket.inviteId, send_key: ticket.sendKey }, SEND_TIMEOUT_MS)
  } catch {
    // The account is already deleted; a missing survey email is not worth surfacing.
  }
}

export async function loadExitSurvey(token: string): Promise<ExitSurveyLoadResult> {
  if (!token) return { status: 'invalid' }
  try {
    const { data, error } = await invoke({ action: 'load', token })
    if (error) return { status: (await errorCode(error)) === 'not_found' ? 'invalid' : 'error' }
    const row = asRecord(data)
    if (row?.app !== 'candidate' && row?.app !== 'interviewer') return { status: 'invalid' }
    if (row.submitted === true) return { status: 'submitted' }
    if (row.expired === true) return { status: 'expired' }
    return { status: 'ready', app: row.app }
  } catch {
    return { status: 'error' }
  }
}

export async function submitExitSurvey(token: string, answers: ExitSurveyAnswers): Promise<ExitSurveySubmitResult> {
  try {
    const { error } = await invoke({ action: 'submit', token, answers })
    if (!error) return 'submitted'
    const code = await errorCode(error)
    if (code === 'already_submitted') return 'already_submitted'
    if (code === 'expired') return 'expired'
    if (code === 'not_found') return 'invalid'
    return 'error'
  } catch {
    return 'error'
  }
}

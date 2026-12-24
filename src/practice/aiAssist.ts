import { supabase } from '../lib/supabase.ts'
import { toSafeJobContext, type CandidateContext, type AdaptiveState, type StructuredInterviewContext } from './contextEngine.ts'
import {
  PRACTICE_AI_FUNCTION,
  PRACTICE_FEEDBACK_TIMEOUT_MS,
  PRACTICE_QUESTION_TIMEOUT_MS,
  parsePracticeFeedback,
  parsePracticeNextQuestion,
  parsePracticeQuestions,
  pickRandomFocusDimension,
  type PracticeAiFeedback,
  type PracticeAiQuestion,
  type PracticePriorTurn,
  type PracticeSetup,
} from './aiModel.ts'
import type { DrillDifficulty, PracticeDrill, PracticeQuestion } from '../data/practiceDrills.ts'
import { parseCodeReview, parseGeneratedDrill, type CodeReview } from './drillSpec.ts'

const PRACTICE_DRILL_TIMEOUT_MS = 32_000
const PRACTICE_CODE_REVIEW_TIMEOUT_MS = 18_000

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
  return (
    typeof data === 'object' &&
    data != null &&
    'error' in data &&
    !('questions' in data) &&
    !('question' in data) &&
    !('score' in data) &&
    !('drill' in data) &&
    !('review' in data) &&
    !('client_secret' in data) &&
    !('audio_base64' in data)
  )
}

function setupBody(setup: PracticeSetup) {
  return {
    targetRole: setup.targetRole.trim().slice(0, 80),
    interviewType: setup.interviewType.trim().slice(0, 60),
    skills: setup.skills.map((skill) => skill.trim()).filter(Boolean),
    difficulty: setup.difficulty,
    questionCount: setup.questionCount,
  }
}

function jobRequestFields(setup: PracticeSetup) {
  const job = toSafeJobContext(setup.jobContext)
  return job ? { job_context: job } : {}
}

export async function requestRealtimeSession(
  setup: PracticeSetup,
  voice?: string,
  interviewerName?: string,
): Promise<string | null> {
  try {
    const invoke = supabase.functions.invoke(PRACTICE_AI_FUNCTION, {
      body: {
        mode: 'realtime_session',
        setup: setupBody(setup),
        voice: voice || 'echo',
        interviewerName: interviewerName || 'John',
      },
    })
    const { data, error } = await withTimeout(invoke, 8_000)
    if (error || data == null || failedResult(data)) {
      return null
    }
    const secret = (data as Record<string, unknown>).client_secret
    return typeof secret === 'string' && secret ? secret : null
  } catch {
    return null
  }
}

export async function requestSpeechAudio(text: string, voice?: string): Promise<string | null> {
  try {
    const invoke = supabase.functions.invoke(PRACTICE_AI_FUNCTION, {
      body: {
        mode: 'tts',
        text: text.trim().slice(0, 600),
        voice: voice || 'echo',
      },
    })
    const { data, error } = await withTimeout(invoke, 10_000)
    if (error || data == null || failedResult(data)) {
      return null
    }
    const base64 = (data as Record<string, unknown>).audio_base64
    return typeof base64 === 'string' && base64 ? base64 : null
  } catch {
    return null
  }
}

export async function requestPracticeQuestions(
  setup: PracticeSetup,
  excludeQuestions?: string[],
): Promise<PracticeAiQuestion[] | null> {
  try {
    const invoke = supabase.functions.invoke(PRACTICE_AI_FUNCTION, {
      body: {
        mode: 'practice_questions',
        setup: setupBody(setup),
        ...jobRequestFields(setup),
        exclude_questions: (excludeQuestions ?? []).slice(0, 40),
        session_seed: `${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      },
    })
    const { data, error } = await withTimeout(invoke, PRACTICE_QUESTION_TIMEOUT_MS)
    if (error || data == null || failedResult(data)) {
      console.error('practice questions failed')
      return null
    }
    return parsePracticeQuestions(data, setup)
  } catch (error) {
    console.error('practice questions unavailable', error instanceof Error ? error.message : 'error')
    return null
  }
}

export async function requestNextPracticeQuestion(
  setup: PracticeSetup,
  questionNumber: number,
  priorTurns: (PracticePriorTurn & { answer?: string })[],
  context?: {
    candidate?: CandidateContext
    state?: AdaptiveState
    structured?: StructuredInterviewContext
    interviewerName?: string
    excludeQuestions?: string[]
    focusDimension?: string
    sessionSeed?: string
  },
): Promise<PracticeAiQuestion | null> {
  const banList = [
    ...priorTurns.map((turn) => turn.question),
    ...(context?.excludeQuestions ?? []),
  ]
  const focusDimension = context?.focusDimension || pickRandomFocusDimension()
  const sessionSeed = context?.sessionSeed || `${Date.now()}-${Math.random().toString(36).substring(2, 7)}`

  try {
    const invoke = supabase.functions.invoke(PRACTICE_AI_FUNCTION, {
      body: {
        mode: 'practice_next_question',
        setup: setupBody(setup),
        ...jobRequestFields(setup),
        interviewerName: context?.interviewerName || 'John',
        question_number: questionNumber,
        prior_turns: priorTurns.map((turn) => ({
          question: turn.question.slice(0, 600),
          topic: turn.topic.slice(0, 40),
          answer: turn.answer ? turn.answer.slice(0, 1000) : undefined,
          score: turn.score,
          missing_points: turn.missingPoints.slice(0, 5),
        })),
        candidate_context: context?.candidate ?? context?.structured?.candidate,
        adaptive_state: context?.state ?? context?.structured?.state,
        exclude_questions: banList.slice(0, 40),
        focus_dimension: focusDimension,
        session_seed: sessionSeed,
      },
    })
    const { data, error } = await withTimeout(invoke, PRACTICE_QUESTION_TIMEOUT_MS)
    if (error || data == null || failedResult(data)) {
      console.error('practice next question failed')
      return null
    }

    let question = parsePracticeNextQuestion(
      data,
      setup,
      questionNumber,
      banList,
    )

    // If duplicate check rejected it, retry once with an alternate scenario focus and fresh seed
    if (!question) {
      const alternateDimension = pickRandomFocusDimension([focusDimension])
      const retryInvoke = supabase.functions.invoke(PRACTICE_AI_FUNCTION, {
        body: {
          mode: 'practice_next_question',
          setup: setupBody(setup),
          ...jobRequestFields(setup),
          interviewerName: context?.interviewerName || 'John',
          question_number: questionNumber,
          prior_turns: priorTurns.map((turn) => ({
            question: turn.question.slice(0, 600),
            topic: turn.topic.slice(0, 40),
            answer: turn.answer ? turn.answer.slice(0, 1000) : undefined,
            score: turn.score,
            missing_points: turn.missingPoints.slice(0, 5),
          })),
          candidate_context: context?.candidate ?? context?.structured?.candidate,
          adaptive_state: context?.state ?? context?.structured?.state,
          exclude_questions: banList.slice(0, 40),
          focus_dimension: alternateDimension,
          session_seed: `${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
        },
      })
      const { data: retryData, error: retryError } = await withTimeout(retryInvoke, PRACTICE_QUESTION_TIMEOUT_MS)
      if (!retryError && retryData && !failedResult(retryData)) {
        question = parsePracticeNextQuestion(
          retryData,
          setup,
          questionNumber,
          banList,
        )
      }
    }

    return question
  } catch (error) {
    console.error('practice next question unavailable', error instanceof Error ? error.message : 'error')
    return null
  }
}

export type PracticeDrillRequest = {
  skill: string
  topic?: string
  interviewType?: string
  targetRole?: string
  difficulty: DrillDifficulty
  questionCount?: number
  excludeQuestions?: string[]
}

/** Generates a drill for any skill. Returns null on failure — callers must not substitute canned content. */
export async function requestPracticeDrill(input: PracticeDrillRequest): Promise<PracticeDrill | null> {
  try {
    const invoke = supabase.functions.invoke(PRACTICE_AI_FUNCTION, {
      body: {
        mode: 'practice_drill',
        skill: input.skill.trim().slice(0, 60),
        topic: (input.topic ?? '').trim().slice(0, 120),
        interview_type: (input.interviewType ?? '').trim().slice(0, 60),
        target_role: (input.targetRole ?? '').trim().slice(0, 80),
        difficulty: input.difficulty,
        question_count: input.questionCount ?? 3,
        exclude_questions: (input.excludeQuestions ?? []).slice(0, 30),
      },
    })
    const { data, error } = await withTimeout(invoke, PRACTICE_DRILL_TIMEOUT_MS)
    if (error || data == null || failedResult(data)) {
      console.error('practice drill failed')
      return null
    }
    return parseGeneratedDrill(data)
  } catch (error) {
    console.error('practice drill unavailable', error instanceof Error ? error.message : 'error')
    return null
  }
}

/** Static AI review of code in any language. The code is never executed by this call. */
export async function requestCodeReview(input: {
  question: PracticeQuestion
  languageLabel: string
  code: string
  executedSummary?: string
}): Promise<CodeReview | null> {
  try {
    const invoke = supabase.functions.invoke(PRACTICE_AI_FUNCTION, {
      body: {
        mode: 'practice_code_review',
        question: {
          title: input.question.title,
          prompt: input.question.prompt,
          criteria: input.question.expectedPoints.map((point) => point.label),
        },
        language: input.languageLabel.slice(0, 32),
        code: input.code.slice(0, 12_000),
        executed: (input.executedSummary ?? '').slice(0, 600),
      },
    })
    const { data, error } = await withTimeout(invoke, PRACTICE_CODE_REVIEW_TIMEOUT_MS)
    if (error || data == null || failedResult(data)) {
      console.error('practice code review failed')
      return null
    }
    return parseCodeReview(data)
  } catch (error) {
    console.error('practice code review unavailable', error instanceof Error ? error.message : 'error')
    return null
  }
}

export async function requestPracticeFeedback(
  question: PracticeAiQuestion,
  answer: string,
): Promise<PracticeAiFeedback | null> {
  try {
    const invoke = supabase.functions.invoke(PRACTICE_AI_FUNCTION, {
      body: {
        mode: 'practice_feedback',
        question: {
          question: question.question,
          topic: question.topic,
          difficulty: question.difficulty,
          expectedFocus: question.expectedFocus,
        },
        answer: answer.trim().slice(0, 4000),
      },
    })
    const { data, error } = await withTimeout(invoke, PRACTICE_FEEDBACK_TIMEOUT_MS)
    if (error || data == null || failedResult(data)) {
      console.error('practice feedback failed')
      return null
    }
    return parsePracticeFeedback(data)
  } catch (error) {
    console.error('practice feedback unavailable', error instanceof Error ? error.message : 'error')
    return null
  }
}

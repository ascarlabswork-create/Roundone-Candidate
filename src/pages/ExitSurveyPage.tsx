import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Check, Clock, Loader2 } from 'lucide-react'
import { EXIT_SURVEY_QUESTIONS, type ExitSurveyAnswers } from '../../supabase/functions/exit-survey/survey.ts'
import { Logo } from '../components/layout/Logo.tsx'
import { cn } from '../lib/cn.ts'
import { loadExitSurvey, submitExitSurvey, type ExitSurveyLoadResult } from '../services/exitSurvey.ts'

const APP = 'candidate'
const HOME_PATH = '/'
const QUESTIONS = EXIT_SURVEY_QUESTIONS[APP]
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const AUTO_ADVANCE_MS = 280

type Phase = 'loading' | 'intro' | 'questions' | 'submitting' | 'done' | 'closed'

function isAnswered(value: ExitSurveyAnswers[string] | undefined) {
  if (value === undefined) return false
  if (Array.isArray(value)) return value.length > 0
  if (typeof value === 'string') return value.trim().length > 0
  return true
}

function closedCopy(status: ExitSurveyLoadResult['status'] | 'already_submitted' | 'invalid') {
  switch (status) {
    case 'submitted':
    case 'already_submitted':
      return { title: 'You’ve already shared your feedback', body: 'Thank you — we read every response.' }
    case 'expired':
      return { title: 'This survey link has expired', body: 'Survey links stay open for 30 days after an account is deleted.' }
    case 'error':
      return { title: 'We couldn’t open the survey', body: 'Check your connection and reload this page.' }
    default:
      return { title: 'This survey link isn’t valid', body: 'Open the link from your account deletion email again.' }
  }
}

export function ExitSurveyPage() {
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  const [phase, setPhase] = useState<Phase>('loading')
  const [closedStatus, setClosedStatus] = useState<Parameters<typeof closedCopy>[0]>('invalid')
  const [index, setIndex] = useState(0)
  const [answers, setAnswers] = useState<ExitSurveyAnswers>({})
  const [submitError, setSubmitError] = useState<string | null>(null)
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const textRef = useRef<HTMLTextAreaElement | null>(null)
  const keyHandler = useRef<((event: KeyboardEvent) => void) | null>(null)

  const question = QUESTIONS[index]!
  const value = answers[question.id]
  const answered = isAnswered(value)
  const isLast = index === QUESTIONS.length - 1

  useEffect(() => {
    let cancelled = false
    void loadExitSurvey(token).then((result) => {
      if (cancelled) return
      if (result.status === 'ready' && result.app === APP) {
        setPhase('intro')
      } else {
        setClosedStatus(result.status === 'ready' ? 'invalid' : result.status)
        setPhase('closed')
      }
    })
    return () => {
      cancelled = true
    }
  }, [token])

  useEffect(() => {
    return () => {
      if (advanceTimer.current) clearTimeout(advanceTimer.current)
    }
  }, [])

  useEffect(() => {
    if (phase === 'questions' && question.kind === 'text') textRef.current?.focus()
  }, [phase, question])

  useEffect(() => {
    const listener = (event: KeyboardEvent) => keyHandler.current?.(event)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])

  function setAnswer(next: ExitSurveyAnswers[string] | undefined) {
    setSubmitError(null)
    setAnswers((current) => {
      const copy = { ...current }
      if (next === undefined) delete copy[question.id]
      else copy[question.id] = next
      return copy
    })
  }

  async function submit(finalAnswers: ExitSurveyAnswers) {
    setPhase('submitting')
    setSubmitError(null)
    const result = await submitExitSurvey(token, finalAnswers)
    if (result === 'submitted') {
      setPhase('done')
      return
    }
    if (result === 'error') {
      setSubmitError('Your answers could not be sent. Check your connection and try again.')
      setPhase('questions')
      return
    }
    setClosedStatus(result)
    setPhase('closed')
  }

  function goNext(current: ExitSurveyAnswers = answers) {
    if (question.required && !isAnswered(current[question.id])) return
    if (isLast) {
      void submit(current)
      return
    }
    setIndex((value) => Math.min(value + 1, QUESTIONS.length - 1))
  }

  function goBack() {
    if (advanceTimer.current) clearTimeout(advanceTimer.current)
    setSubmitError(null)
    if (index === 0) setPhase('intro')
    else setIndex((value) => value - 1)
  }

  function pickSingle(optionId: string) {
    const next = { ...answers, [question.id]: optionId }
    setAnswer(optionId)
    if (advanceTimer.current) clearTimeout(advanceTimer.current)
    advanceTimer.current = setTimeout(() => goNext(next), AUTO_ADVANCE_MS)
  }

  function toggleMulti(optionId: string) {
    if (question.kind !== 'multi') return
    const picked = Array.isArray(value) ? value : []
    if (picked.includes(optionId)) {
      const rest = picked.filter((item) => item !== optionId)
      setAnswer(rest.length > 0 ? rest : undefined)
      return
    }
    const exclusive = optionId === 'none'
    const base = exclusive ? [] : picked.filter((item) => item !== 'none')
    if (base.length >= question.max) return
    setAnswer([...base, optionId])
  }

  function onKeyDown(event: KeyboardEvent) {
    if (phase !== 'questions' || event.defaultPrevented) return
    const target = event.target as HTMLElement
    if (event.key === 'Enter' && (target.tagName === 'BUTTON' || target.tagName === 'A')) return
    if (question.kind === 'text') {
      if (event.key === 'Enter' && !event.shiftKey && target.tagName === 'TEXTAREA') {
        event.preventDefault()
        goNext()
      }
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      goNext()
      return
    }
    if (event.metaKey || event.ctrlKey || event.altKey) return
    if (question.kind === 'single' || question.kind === 'multi') {
      const position = LETTERS.indexOf(event.key.toUpperCase())
      const option = position >= 0 ? question.options[position] : undefined
      if (!option) return
      event.preventDefault()
      if (question.kind === 'single') pickSingle(option.id)
      else toggleMulti(option.id)
    } else if (question.kind === 'rating' && /^[0-9]$/.test(event.key)) {
      event.preventDefault()
      setAnswer(event.key === '0' ? 10 : Number(event.key))
    }
  }

  useEffect(() => {
    keyHandler.current = onKeyDown
  })

  const progress = phase === 'done' ? 100 : phase === 'questions' || phase === 'submitting' ? (index / QUESTIONS.length) * 100 : 0

  return (
    <div className="flex min-h-dvh flex-col bg-gradient-to-b from-slate-50 via-white to-blue-50/40">
      <div className="h-1 w-full bg-slate-200/70">
        <div className="h-full bg-[#2563eb] transition-[width] duration-500 ease-out" style={{ width: `${progress}%` }} />
      </div>
      <header className="px-5 py-5 sm:px-10">
        <Logo to={HOME_PATH} />
      </header>

      <main className="flex flex-1 items-center justify-center px-5 pb-16 sm:px-10">
        <div className="w-full max-w-2xl">
          {phase === 'loading' ? (
            <p className="flex items-center gap-2 text-slate-600">
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> Opening the survey…
            </p>
          ) : null}

          {phase === 'closed' ? (
            <section className="exit-survey-step">
              <h1 className="text-3xl font-semibold tracking-tight text-navy-950">{closedCopy(closedStatus).title}</h1>
              <p className="mt-3 text-lg text-slate-600">{closedCopy(closedStatus).body}</p>
              <Link to={HOME_PATH} className="mt-8 inline-block font-medium text-[#2563eb] underline decoration-blue-200">
                Go to jobround.ai
              </Link>
            </section>
          ) : null}

          {phase === 'intro' ? (
            <section className="exit-survey-step">
              <h1 className="text-3xl font-semibold tracking-tight text-navy-950 sm:text-4xl">
                Help us understand why you left
              </h1>
              <p className="mt-4 text-lg leading-relaxed text-slate-600">
                Your account is deleted. A few honest answers about what didn’t work will help us make jobround.ai better
                for the next person preparing for interviews.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  autoFocus
                  onClick={() => setPhase('questions')}
                  className="rounded-xl bg-navy-950 px-7 py-3 text-base font-semibold text-white shadow-sm transition hover:bg-navy-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563eb]"
                >
                  Start
                </button>
                <span className="inline-flex items-center gap-1.5 text-sm text-slate-500">
                  <Clock className="h-4 w-4" aria-hidden /> About 2 minutes · anonymous
                </span>
              </div>
            </section>
          ) : null}

          {phase === 'questions' || phase === 'submitting' ? (
            <section key={question.id} className="exit-survey-step" aria-live="polite">
              <p className="text-sm font-medium text-slate-500">
                Question {index + 1} of {QUESTIONS.length}
              </p>
              <h1 className="mt-2 text-2xl font-semibold tracking-tight text-navy-950 sm:text-3xl">
                {question.title}
                {question.required ? <span className="text-[#2563eb]"> *</span> : null}
              </h1>
              {question.hint ? <p className="mt-2 text-base text-slate-600">{question.hint}</p> : null}

              <div className="mt-7">
                {question.kind === 'single' || question.kind === 'multi' ? (
                  <div className="grid gap-2.5 sm:max-w-md" role={question.kind === 'single' ? 'radiogroup' : 'group'}>
                    {question.options.map((option, position) => {
                      const selected = Array.isArray(value) ? value.includes(option.id) : value === option.id
                      const full =
                        question.kind === 'multi' &&
                        !selected &&
                        option.id !== 'none' &&
                        Array.isArray(value) &&
                        value.filter((item) => item !== 'none').length >= question.max
                      return (
                        <button
                          key={option.id}
                          type="button"
                          role={question.kind === 'single' ? 'radio' : 'checkbox'}
                          aria-checked={selected}
                          disabled={full || phase === 'submitting'}
                          onClick={() => (question.kind === 'single' ? pickSingle(option.id) : toggleMulti(option.id))}
                          className={cn(
                            'flex items-center gap-3 rounded-xl border px-3.5 py-3 text-left text-base transition',
                            selected
                              ? 'border-[#2563eb] bg-blue-50 text-navy-950 shadow-sm'
                              : 'border-slate-200 bg-white text-slate-800 hover:border-blue-300 hover:bg-blue-50/50',
                            full && 'cursor-not-allowed opacity-45',
                          )}
                        >
                          <span
                            className={cn(
                              'flex h-7 w-7 shrink-0 items-center justify-center rounded-md border text-xs font-semibold',
                              selected ? 'border-[#2563eb] bg-[#2563eb] text-white' : 'border-slate-300 text-slate-500',
                            )}
                          >
                            {selected && question.kind === 'multi' ? <Check className="h-4 w-4" aria-hidden /> : LETTERS[position]}
                          </span>
                          {option.label}
                        </button>
                      )
                    })}
                  </div>
                ) : null}

                {question.kind === 'rating' ? (
                  <div>
                    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={question.title}>
                      {Array.from({ length: 10 }, (_, position) => position + 1).map((score) => (
                        <button
                          key={score}
                          type="button"
                          role="radio"
                          aria-checked={value === score}
                          disabled={phase === 'submitting'}
                          onClick={() => setAnswer(score)}
                          className={cn(
                            'h-12 w-12 rounded-xl border text-base font-semibold transition',
                            value === score
                              ? 'border-[#2563eb] bg-[#2563eb] text-white shadow-sm'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50/60',
                          )}
                        >
                          {score}
                        </button>
                      ))}
                    </div>
                    <div className="mt-2 flex max-w-[34rem] justify-between text-sm text-slate-500">
                      <span>1 · {question.low}</span>
                      <span>10 · {question.high}</span>
                    </div>
                  </div>
                ) : null}

                {question.kind === 'text' ? (
                  <div>
                    <textarea
                      ref={textRef}
                      rows={3}
                      maxLength={2000}
                      value={typeof value === 'string' ? value : ''}
                      onChange={(event) => setAnswer(event.target.value || undefined)}
                      placeholder={question.placeholder}
                      disabled={phase === 'submitting'}
                      className="w-full resize-none border-0 border-b-2 border-slate-300 bg-transparent px-0 py-2 text-xl text-navy-950 placeholder:text-slate-400 focus:border-[#2563eb] focus:outline-none focus:ring-0"
                    />
                    <p className="mt-2 text-xs text-slate-500">
                      <strong>Shift + Enter</strong> for a new line
                    </p>
                  </div>
                ) : null}
              </div>

              {submitError ? <p className="mt-5 text-sm text-red-700">{submitError}</p> : null}

              <div className="mt-8 flex items-center gap-3">
                <button
                  type="button"
                  onClick={goBack}
                  disabled={phase === 'submitting'}
                  className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden /> Back
                </button>
                <button
                  type="button"
                  onClick={() => goNext()}
                  disabled={(question.required && !answered) || phase === 'submitting'}
                  className="inline-flex items-center gap-2 rounded-xl bg-navy-950 px-6 py-2.5 text-base font-semibold text-white shadow-sm transition hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {phase === 'submitting' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
                  {isLast ? 'Submit' : answered || question.required ? 'OK' : 'Skip'}
                </button>
                <span className="hidden text-xs text-slate-500 sm:inline">
                  press <strong>Enter ↵</strong>
                </span>
              </div>
            </section>
          ) : null}

          {phase === 'done' ? (
            <section className="exit-survey-step">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                <Check className="h-6 w-6" aria-hidden />
              </span>
              <h1 className="mt-5 text-3xl font-semibold tracking-tight text-navy-950">Thank you — that genuinely helps</h1>
              <p className="mt-3 text-lg text-slate-600">
                Your feedback goes straight to the team building jobround.ai. If you ever want to practice again, you’re
                welcome back anytime.
              </p>
              <Link to={HOME_PATH} className="mt-8 inline-block font-medium text-[#2563eb] underline decoration-blue-200">
                Go to jobround.ai
              </Link>
            </section>
          ) : null}
        </div>
      </main>
    </div>
  )
}

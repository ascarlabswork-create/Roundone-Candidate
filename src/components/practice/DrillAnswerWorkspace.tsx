import { useState, type KeyboardEvent } from 'react'
import { CheckCircle2, CircleX, FlaskConical, LoaderCircle, Play, ScanSearch } from 'lucide-react'
import { Button } from '../ui/Button.tsx'
import { FieldLabel, SelectInput, TextArea } from '../ui/primitives.tsx'
import type { AnswerSection, PracticeDrill, PracticeQuestion } from '../../data/practiceDrills.ts'
import { starterForLanguage } from '../../data/practiceDrills.ts'
import { browserRuntime, languageLabel, type CodingLanguage } from '../../practice/codingLanguages.ts'
import {
  canExecuteInBrowser,
  runCodingSolution,
  summarizeRun,
  type CodingRunOutcome,
} from '../../practice/codingRunner.ts'
import { CODE_REVIEW_VERDICT_LABELS, type CodeReview } from '../../practice/drillSpec.ts'
import { cn } from '../../lib/cn.ts'

type StructuredMap = Record<string, string>

const KIND_TITLES: Record<Exclude<PracticeQuestion['kind'], 'coding'>, string> = {
  conceptual: 'Your explanation',
  scenario: 'Scenario response',
  behavioral: 'Story builder',
  design: 'Design worksheet',
}

const STAR_SECTIONS: AnswerSection[] = [
  { key: 'situation', label: 'Situation', placeholder: 'Context and stakes…' },
  { key: 'task', label: 'Task', placeholder: 'What you needed to achieve…' },
  { key: 'action', label: 'Action (your work)', placeholder: 'What you personally did…' },
  { key: 'result', label: 'Result', placeholder: 'Outcome and metric…' },
]

function joinStructured(sections: AnswerSection[], values: StructuredMap) {
  return sections
    .map((section) => {
      const value = (values[section.key] ?? '').trim()
      return value ? `${section.label}:\n${value}` : ''
    })
    .filter(Boolean)
    .join('\n\n')
}

function answerSectionsFor(question: PracticeQuestion): AnswerSection[] {
  if (question.sections.length >= 2) return question.sections
  return question.kind === 'behavioral' ? STAR_SECTIONS : []
}

function submitOnCtrlEnter(onCtrlEnter?: () => void) {
  return (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault()
      onCtrlEnter?.()
    }
  }
}

export function CodeReviewPanel({ review }: { review: CodeReview }) {
  const tone =
    review.verdict === 'likely_correct'
      ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
      : review.verdict === 'partially_correct'
        ? 'border-amber-200 bg-amber-50 text-amber-900'
        : 'border-rose-200 bg-rose-50 text-rose-900'
  const groups: Array<[string, string[]]> = [
    ['Strengths', review.strengths],
    ['Issues', review.issues],
    ['Edge cases to handle', review.edgeCases],
    ['Suggestions', review.suggestions],
  ]
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className={cn('rounded-full border px-2.5 py-0.5 text-xs font-semibold', tone)}>
          {CODE_REVIEW_VERDICT_LABELS[review.verdict]} · {review.score}/10
        </span>
        <span className="text-xs text-slate-500">AI review — your code was read, not executed.</span>
      </div>
      <p className="mt-2 leading-6 text-slate-700">{review.summary}</p>
      {review.complexity ? (
        <p className="mt-1 text-slate-600">
          <span className="font-medium text-navy-950">Complexity: </span>
          {review.complexity}
        </p>
      ) : null}
      {groups
        .filter(([, items]) => items.length > 0)
        .map(([title, items]) => (
          <div key={title} className="mt-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-slate-700">
              {items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        ))}
    </div>
  )
}

function RunConsole({ outcome }: { outcome: CodingRunOutcome }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-950 p-3 text-sm text-slate-100">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Console · executed in browser sandbox</p>
      <div className="mt-2 space-y-1 font-mono text-[12px]">
        {outcome.message ? <p className="text-amber-200">{outcome.message}</p> : null}
        {outcome.lines.map((line, index) => (
          <p
            key={`${line.text}-${index}`}
            className={cn(
              'whitespace-pre-wrap',
              line.level === 'error' && 'text-rose-300',
              line.level === 'info' && 'text-sky-200',
              line.level === 'log' && 'text-emerald-200',
            )}
          >
            {line.text}
          </p>
        ))}
      </div>
      {outcome.tests.length > 0 ? (
        <ul className="mt-3 space-y-1.5 border-t border-slate-800 pt-3">
          {outcome.tests.map((test) => (
            <li key={test.id} className="flex items-start gap-2 text-[12px]">
              {test.passed ? (
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden />
              ) : (
                <CircleX className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" aria-hidden />
              )}
              <span>
                <span className="font-medium">{test.label}</span>
                {test.error ? <span className="block text-rose-300/90">{test.error}</span> : null}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

function CodingWorkspace({
  drill,
  question,
  value,
  language,
  disabled,
  review,
  reviewing,
  reviewError,
  onLanguageChange,
  onChange,
  onRequestReview,
  onCtrlEnter,
}: {
  drill: PracticeDrill
  question: PracticeQuestion
  value: string
  language: CodingLanguage
  disabled?: boolean
  review: CodeReview | null
  reviewing: boolean
  reviewError: string | null
  onLanguageChange: (language: CodingLanguage) => void
  onChange: (value: string) => void
  onRequestReview: (executedSummary: string) => void
  onCtrlEnter?: () => void
}) {
  const [running, setRunning] = useState(false)
  const [lastRun, setLastRun] = useState<{ key: string; outcome: CodingRunOutcome } | null>(null)
  const runKey = `${question.id}:${language}`
  const outcome = lastRun?.key === runKey ? lastRun.outcome : null
  const label = languageLabel(drill.languages, language)
  const executable = canExecuteInBrowser(language, question.functionName, question.tests)

  async function run(mode: 'run' | 'test') {
    setRunning(true)
    try {
      const next = await runCodingSolution({
        language,
        code: value,
        functionName: question.functionName,
        tests: mode === 'run' ? question.tests.slice(0, 1) : question.tests,
      })
      setLastRun({ key: runKey, outcome: next })
    } finally {
      setRunning(false)
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Tab' && !event.shiftKey) {
      event.preventDefault()
      const target = event.currentTarget
      const { selectionStart, selectionEnd } = target
      const next = `${value.slice(0, selectionStart)}  ${value.slice(selectionEnd)}`
      onChange(next)
      window.requestAnimationFrame(() => target.setSelectionRange(selectionStart + 2, selectionStart + 2))
      return
    }
    submitOnCtrlEnter(onCtrlEnter)(event)
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-[10rem]">
          <FieldLabel htmlFor="coding-language">Language</FieldLabel>
          <SelectInput
            id="coding-language"
            value={language}
            disabled={disabled || question.languages.length < 2}
            onChange={(event) => {
              const next = event.target.value
              const prevStarter = starterForLanguage(question, language).trim()
              onLanguageChange(next)
              if (!value.trim() || value.trim() === prevStarter) onChange(starterForLanguage(question, next))
            }}
          >
            {question.languages.map((id) => (
              <option key={id} value={id}>
                {languageLabel(drill.languages, id)}
              </option>
            ))}
          </SelectInput>
        </div>
        <div className="flex flex-wrap gap-2">
          {executable ? (
            <>
              <Button type="button" size="sm" variant="outline" disabled={disabled || running} onClick={() => void run('run')}>
                {running ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden /> : <Play className="h-4 w-4" aria-hidden />}
                Run
              </Button>
              <Button type="button" size="sm" variant="secondary" disabled={disabled || running} onClick={() => void run('test')}>
                {running ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden /> : <FlaskConical className="h-4 w-4" aria-hidden />}
                Run tests
              </Button>
            </>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant={executable ? 'ghost' : 'secondary'}
            disabled={disabled || reviewing || !value.trim()}
            onClick={() => onRequestReview(summarizeRun(outcome))}
          >
            {reviewing ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden /> : <ScanSearch className="h-4 w-4" aria-hidden />}
            AI code review
          </Button>
        </div>
      </div>

      <div>
        <FieldLabel htmlFor="practice-answer">Your code</FieldLabel>
        <TextArea
          id="practice-answer"
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={onKeyDown}
          className="min-h-56 font-mono text-[13px] leading-5"
          placeholder={`Write ${label} here…`}
          spellCheck={false}
        />
        <p className="mt-1 text-xs text-slate-500">
          {question.functionName ? (
            <>
              Implement <span className="font-mono">{question.functionName}</span>.{' '}
            </>
          ) : null}
          Ctrl+Enter submits the answer.
        </p>
      </div>

      {outcome ? <RunConsole outcome={outcome} /> : null}
      {!outcome ? (
        <p className="text-xs text-slate-500">
          {executable
            ? `${question.tests.length} AI-generated tests · Run checks the first case, Run tests checks all. They execute in an isolated browser sandbox.`
            : browserRuntime(language)
              ? 'This prompt has no automated tests. AI code review reads your code and explains issues — it does not execute it.'
              : `${label} does not run in the browser. AI code review reads your code and explains issues — nothing is executed or simulated.`}
        </p>
      ) : null}
      {reviewError ? <p className="text-sm text-rose-700">{reviewError}</p> : null}
      {review ? <CodeReviewPanel review={review} /> : null}
    </div>
  )
}

export function DrillAnswerWorkspace({
  drill,
  question,
  value,
  disabled,
  language,
  structured,
  review,
  reviewing,
  reviewError,
  onLanguageChange,
  onChange,
  onStructuredChange,
  onRequestReview,
  onCtrlEnter,
}: {
  drill: PracticeDrill
  question: PracticeQuestion
  value: string
  disabled?: boolean
  language: CodingLanguage
  structured: StructuredMap
  review: CodeReview | null
  reviewing: boolean
  reviewError: string | null
  onLanguageChange: (language: CodingLanguage) => void
  onChange: (value: string) => void
  onStructuredChange: (next: StructuredMap) => void
  onRequestReview: (executedSummary: string) => void
  onCtrlEnter?: () => void
}) {
  if (question.kind === 'coding') {
    return (
      <CodingWorkspace
        drill={drill}
        question={question}
        value={value}
        language={language}
        disabled={disabled}
        review={review}
        reviewing={reviewing}
        reviewError={reviewError}
        onLanguageChange={onLanguageChange}
        onChange={onChange}
        onRequestReview={onRequestReview}
        onCtrlEnter={onCtrlEnter}
      />
    )
  }

  const sections = answerSectionsFor(question)
  if (sections.length > 0) {
    return (
      <div className="space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{KIND_TITLES[question.kind]}</p>
        {sections.map((section) => (
          <div key={section.key}>
            <FieldLabel htmlFor={`drill-${section.key}`}>{section.label}</FieldLabel>
            <TextArea
              id={`drill-${section.key}`}
              value={structured[section.key] ?? ''}
              disabled={disabled}
              rows={3}
              placeholder={section.placeholder}
              className="min-h-24"
              onKeyDown={submitOnCtrlEnter(onCtrlEnter)}
              onChange={(event) => {
                const next = { ...structured, [section.key]: event.target.value }
                onStructuredChange(next)
                onChange(joinStructured(sections, next))
              }}
            />
          </div>
        ))}
      </div>
    )
  }

  return (
    <div>
      <FieldLabel htmlFor="practice-answer">{KIND_TITLES[question.kind]}</FieldLabel>
      <TextArea
        id="practice-answer"
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={submitOnCtrlEnter(onCtrlEnter)}
        className="min-h-40"
        placeholder="Write your answer here…"
      />
      <p className="mt-1 text-xs text-slate-500">Ctrl+Enter to submit</p>
    </div>
  )
}

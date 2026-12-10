import { useEffect, useState } from 'react'
import { CheckCircle2, CircleX, LoaderCircle, Play, FlaskConical } from 'lucide-react'
import { Button } from '../ui/Button.tsx'
import { FieldLabel, SelectInput, TextArea } from '../ui/primitives.tsx'
import type { PracticeDrill, PracticeQuestion } from '../../data/practiceDrills.ts'
import { starterForLanguage } from '../../data/practiceDrills.ts'
import {
  CODING_LANGUAGES,
  CODING_LANGUAGE_LABELS,
  defaultCodingLanguage,
  type CodingLanguage,
} from '../../practice/codingLanguages.ts'
import { runCodingSolution, type CodingRunOutcome } from '../../practice/codingRunner.ts'
import { cn } from '../../lib/cn.ts'

type StructuredMap = Record<string, string>

function joinStructured(fields: Array<{ key: string; label: string }>, values: StructuredMap) {
  return fields
    .map((field) => {
      const value = (values[field.key] ?? '').trim()
      if (!value) return ''
      return `${field.label}:\n${value}`
    })
    .filter(Boolean)
    .join('\n\n')
}

function CodingWorkspace({
  question,
  value,
  language,
  preferredSkill,
  disabled,
  onLanguageChange,
  onChange,
  onCtrlEnter,
}: {
  question: PracticeQuestion
  value: string
  language: CodingLanguage
  preferredSkill?: string | null
  disabled?: boolean
  onLanguageChange: (language: CodingLanguage) => void
  onChange: (value: string) => void
  onCtrlEnter?: () => void
}) {
  const [running, setRunning] = useState(false)
  const [outcome, setOutcome] = useState<CodingRunOutcome | null>(null)
  const functionName = question.functionName ?? 'solve'
  const tests = question.tests ?? []

  useEffect(() => {
    setOutcome(null)
  }, [question.id, language])

  async function run(mode: 'run' | 'test') {
    setRunning(true)
    try {
      const next = await runCodingSolution({
        language,
        code: value,
        functionName,
        tests: mode === 'run' ? tests.slice(0, 1) : tests,
      })
      setOutcome(next)
    } finally {
      setRunning(false)
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-[10rem]">
          <FieldLabel htmlFor="coding-language">Language</FieldLabel>
          <SelectInput
            id="coding-language"
            value={language}
            disabled={disabled}
            onChange={(event) => {
              const next = event.target.value as CodingLanguage
              const prevStarter = starterForLanguage(question, language).trim()
              const nextStarter = starterForLanguage(question, next)
              onLanguageChange(next)
              if (!value.trim() || value.trim() === prevStarter) {
                onChange(nextStarter)
              }
            }}
          >
            {CODING_LANGUAGES.map((item) => (
              <option key={item} value={item}>
                {CODING_LANGUAGE_LABELS[item]}
              </option>
            ))}
          </SelectInput>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" disabled={disabled || running || tests.length === 0} onClick={() => void run('run')}>
            {running ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden /> : <Play className="h-4 w-4" aria-hidden />}
            Run
          </Button>
          <Button type="button" size="sm" variant="secondary" disabled={disabled || running || tests.length === 0} onClick={() => void run('test')}>
            {running ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden /> : <FlaskConical className="h-4 w-4" aria-hidden />}
            Run tests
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
          onKeyDown={(event) => {
            if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
              event.preventDefault()
              onCtrlEnter?.()
            }
          }}
          className="min-h-56 font-mono text-[13px] leading-5"
          placeholder={`Write ${CODING_LANGUAGE_LABELS[language]} here…`}
          spellCheck={false}
        />
        <p className="mt-1 text-xs text-slate-500">
          Implement <span className="font-mono">{functionName}</span>
          {preferredSkill ? ` · profile hint: ${preferredSkill}` : ''}. Ctrl+Enter submits the drill answer.
        </p>
      </div>

      {outcome ? (
        <div className="rounded-xl border border-slate-200 bg-slate-950 p-3 text-sm text-slate-100">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Console</p>
          <div className="mt-2 space-y-1 font-mono text-[12px]">
            {outcome.message ? <p className="text-amber-200">{outcome.message}</p> : null}
            {outcome.lines.map((line, index) => (
              <p
                key={`${line.text}-${index}`}
                className={cn(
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
      ) : (
        <p className="text-xs text-slate-500">
          {tests.length > 0
            ? `${tests.length} hidden tests ready · Run checks the first case, Run tests checks all.`
            : 'No automated tests on this prompt — write your approach and submit.'}
        </p>
      )}
    </div>
  )
}

function StructuredWorkspace({
  title,
  fields,
  values,
  disabled,
  onChange,
  monoKeys,
}: {
  title: string
  fields: Array<{ key: string; label: string; placeholder: string; rows?: number }>
  values: StructuredMap
  disabled?: boolean
  onChange: (next: StructuredMap) => void
  monoKeys?: string[]
}) {
  return (
    <div className="space-y-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</p>
      {fields.map((field) => (
        <div key={field.key}>
          <FieldLabel htmlFor={`drill-${field.key}`}>{field.label}</FieldLabel>
          <TextArea
            id={`drill-${field.key}`}
            value={values[field.key] ?? ''}
            disabled={disabled}
            rows={field.rows ?? 3}
            placeholder={field.placeholder}
            className={cn('min-h-24', monoKeys?.includes(field.key) && 'font-mono text-[13px]')}
            onChange={(event) => onChange({ ...values, [field.key]: event.target.value })}
          />
        </div>
      ))}
    </div>
  )
}

export function DrillAnswerWorkspace({
  drill,
  question,
  value,
  preferredSkill,
  disabled,
  language,
  structured,
  onLanguageChange,
  onChange,
  onStructuredChange,
  onCtrlEnter,
}: {
  drill: PracticeDrill
  question: PracticeQuestion
  value: string
  preferredSkill?: string | null
  disabled?: boolean
  language: CodingLanguage
  structured: StructuredMap
  onLanguageChange: (language: CodingLanguage) => void
  onChange: (value: string) => void
  onStructuredChange: (next: StructuredMap) => void
  onCtrlEnter?: () => void
}) {
  const theme = drill.type

  if (question.kind === 'coding' || theme === 'Coding' || theme === 'Data Structures & Algorithms' || theme === 'Frontend') {
    return (
      <CodingWorkspace
        question={question}
        value={value}
        language={language}
        preferredSkill={preferredSkill}
        disabled={disabled}
        onLanguageChange={onLanguageChange}
        onChange={onChange}
        onCtrlEnter={onCtrlEnter}
      />
    )
  }

  if (theme === 'Behavioral' || theme === 'HR Round' || theme === 'Leadership / Managerial') {
    const fields = [
      { key: 'situation', label: 'Situation', placeholder: 'Context and stakes…', rows: 3 },
      { key: 'task', label: 'Task', placeholder: 'What you needed to achieve…', rows: 2 },
      { key: 'action', label: 'Action (your work)', placeholder: 'What you personally did…', rows: 4 },
      { key: 'result', label: 'Result', placeholder: 'Outcome and metric…', rows: 3 },
    ]
    return (
      <StructuredWorkspace
        title="STAR answer builder"
        fields={fields}
        values={structured}
        disabled={disabled}
        onChange={(next) => {
          onStructuredChange(next)
          onChange(joinStructured(fields, next))
        }}
      />
    )
  }

  if (theme === 'System Design' || theme === 'High-Level Design' || theme === 'Architecture' || theme === 'Low-Level Design' || theme === 'API Design' || theme === 'Database Design') {
    const fields = [
      { key: 'requirements', label: 'Requirements & constraints', placeholder: 'Users, scale, latency, consistency…', rows: 3 },
      { key: 'api', label: 'API / interface', placeholder: 'Key endpoints or contracts…', rows: 3 },
      { key: 'storage', label: 'Storage & data model', placeholder: 'DB choice, schema, caching…', rows: 3 },
      { key: 'tradeoffs', label: 'Bottlenecks & trade-offs', placeholder: 'What breaks first, and why…', rows: 3 },
    ]
    return (
      <StructuredWorkspace
        title="Design worksheet"
        fields={fields}
        values={structured}
        disabled={disabled}
        onChange={(next) => {
          onStructuredChange(next)
          onChange(joinStructured(fields, next))
        }}
      />
    )
  }

  if (theme === 'Data Science') {
    const fields = [
      { key: 'sql', label: 'SQL / calculation', placeholder: 'Write the query or calculation…', rows: 6 },
      { key: 'definition', label: 'Metric definition', placeholder: 'How you define the metric…', rows: 3 },
      { key: 'caveats', label: 'Bias / caveats', placeholder: 'What could go wrong…', rows: 3 },
    ]
    return (
      <StructuredWorkspace
        title="Data science worksheet"
        fields={fields}
        values={structured}
        disabled={disabled}
        monoKeys={['sql']}
        onChange={(next) => {
          onStructuredChange(next)
          onChange(joinStructured(fields, next))
        }}
      />
    )
  }

  if (theme === 'Machine Learning' || theme === 'LLM / GenAI') {
    const fields = [
      { key: 'framing', label: 'Problem framing', placeholder: 'Label, prediction target, time window…', rows: 3 },
      { key: 'metric', label: 'Metric', placeholder: 'What you optimize and why…', rows: 2 },
      { key: 'data', label: 'Data & leakage', placeholder: 'Features, split, leakage risks…', rows: 3 },
      { key: 'serving', label: 'Serving / production', placeholder: 'How it ships and is monitored…', rows: 3 },
    ]
    return (
      <StructuredWorkspace
        title="ML worksheet"
        fields={fields}
        values={structured}
        disabled={disabled}
        onChange={(next) => {
          onStructuredChange(next)
          onChange(joinStructured(fields, next))
        }}
      />
    )
  }

  if (theme === 'Product' || theme === 'Case Study') {
    const fields = [
      { key: 'user', label: 'User & goal', placeholder: 'Who and what success looks like…', rows: 3 },
      { key: 'metric', label: 'North-star metric', placeholder: 'Primary metric + guardrail…', rows: 2 },
      { key: 'solution', label: 'Solution', placeholder: 'Your proposal…', rows: 4 },
      { key: 'tradeoffs', label: 'Trade-offs', placeholder: 'What you would not do…', rows: 3 },
    ]
    return (
      <StructuredWorkspace
        title="Product worksheet"
        fields={fields}
        values={structured}
        disabled={disabled}
        onChange={(next) => {
          onStructuredChange(next)
          onChange(joinStructured(fields, next))
        }}
      />
    )
  }

  // Technical / debugging / default written
  return (
    <div>
      <FieldLabel htmlFor="practice-answer">Your answer</FieldLabel>
      <TextArea
        id="practice-answer"
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
            event.preventDefault()
            onCtrlEnter?.()
          }
        }}
        className="min-h-40"
        placeholder="Write your answer here…"
      />
      <p className="mt-1 text-xs text-slate-500">Ctrl+Enter to submit</p>
    </div>
  )
}

export function initialCodingLanguage(preferredSkill?: string | null): CodingLanguage {
  return defaultCodingLanguage(preferredSkill)
}

export function initialStarter(question: PracticeQuestion, language: CodingLanguage) {
  return starterForLanguage(question, language)
}

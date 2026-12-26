import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Circle,
  Compass,
  ExternalLink,
  Library,
  MessageSquare,
  RefreshCw,
  Sparkles,
  Target,
  Users,
} from 'lucide-react'
import { DataUseConsent } from '../components/legal/DataUseConsent.tsx'
import { Button } from '../components/ui/Button.tsx'
import { SkillMultiInput } from '../components/ui/SkillMultiInput.tsx'
import { Badge, Card, Chip, EmptyState, FieldLabel, SelectInput, TextArea, TextInput } from '../components/ui/primitives.tsx'
import { CANDIDATE_LEVELS, INTERVIEW_TYPES, TARGET_ROLES } from '../data/catalogs.ts'
import { uniqueCandidateSkillWording } from '../matching/skills.ts'
import { resolveMatchingCandidateSkills } from '../matching/candidateSkills.ts'
import { requestPreparationAssist, requestPreparationTopic } from '../preparation/aiAssist.ts'
import {
  backgroundConsentRequired,
  preparationBlocker,
  topicKey,
  topicsRelate,
  type PreparationInput,
  type PreparationResult,
  type PreparationTopic,
  type PreparationTopicDetail,
} from '../preparation/aiModel.ts'
import { drillHref, findInterviewersHref, mockInterviewHref, resourcesHref } from '../preparation/links.ts'
import { buildPracticePerformance, hasPracticePerformance, weakAreasForPlan, type PracticePerformance } from '../preparation/performance.ts'
import { deletePlan, listPlans, newPlanId, openPlan, readActivePlan, savePlan, type SavedPlan } from '../preparation/planStore.ts'
import {
  DEFAULT_STUDY_SETTINGS,
  STUDY_MINUTES_OPTIONS,
  buildSchedule,
  formatMinutes,
  planTasks,
  taskId,
  toYmd,
  type ScheduleTask,
  type StudySettings,
} from '../preparation/schedule.ts'
import { difficultyFromCandidateLevel } from '../practice/aiModel.ts'
import { createDrillSessionStore } from '../practice/drillSessions.ts'
import { getCandidatePreferencesIfPresent } from '../services/candidateProfile.ts'
import { getPracticeProgress, listPracticeSessions } from '../services/practiceProgress.ts'
import { useSession } from '../state/session.tsx'
import { cn } from '../lib/cn.ts'

const UNAVAILABLE = 'Preparation suggestions are temporarily unavailable. Please try again.'
const CONSENT_NEEDED = 'Tick the box to share your background with AI, or clear the background to generate from your role and skills only.'
const INPUT_NEEDED = 'Add a target role or at least one skill to generate a study plan.'

const SOURCE_LABEL = { skill: 'Your skill', role: 'Role essential', round: 'This round' } as const

function priorityTone(priority: string): 'violet' | 'blue' | 'slate' {
  if (priority === 'high') return 'violet'
  if (priority === 'medium') return 'blue'
  return 'slate'
}

function dayLabel(date: string, index: number) {
  const parsed = new Date(`${date}T00:00:00`)
  const weekday = parsed.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
  return `Day ${index + 1} · ${weekday}`
}

function topicTaskIds(topic: PreparationTopic) {
  return topic.subtopics.map((sub) => taskId(topic.topic, sub.name))
}

function difficultyFor(result: PreparationResult | null, topic: string, level: string) {
  const rec = result?.practiceRecommendations.find((item) => topicsRelate(item.topic, topic))
  return rec?.difficulty ?? difficultyFromCandidateLevel(level)
}

export function PreparationPage() {
  const { account, user } = useSession()
  const userId = user?.id ?? ''

  const [input, setInput] = useState<PreparationInput>({
    targetRole: '',
    experienceLevel: '',
    skills: [],
    interviewType: '',
    resumeText: '',
  })
  const [skillDraft, setSkillDraft] = useState('')
  const [plan, setPlan] = useState<SavedPlan | null>(null)
  const [otherPlans, setOtherPlans] = useState<SavedPlan[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [preparationConsent, setPreparationConsent] = useState(false)
  const [prefilled, setPrefilled] = useState(false)
  const [performance, setPerformance] = useState<PracticePerformance | null>(null)
  const [learning, setLearning] = useState<string | null>(null)
  const [detailBusy, setDetailBusy] = useState<string | null>(null)
  const [detailError, setDetailError] = useState<string | null>(null)
  const [showWeakOnly, setShowWeakOnly] = useState(false)
  const submittingRef = useRef(false)
  const loadedFor = useRef('')

  useEffect(() => {
    if (!userId || loadedFor.current === userId) return
    loadedFor.current = userId
    const active = readActivePlan(userId)
    setOtherPlans(listPlans(userId))
    if (active) {
      setPlan(active)
      setInput(active.input)
      setPrefilled(true)
    }
  }, [userId])

  useEffect(() => {
    if (prefilled || !account) return
    let cancelled = false
    void getCandidatePreferencesIfPresent()
      .then(async (preferences) => {
        const skills = await resolveMatchingCandidateSkills(preferences?.skills ?? [])
        if (cancelled) return
        setInput((current) => ({
          targetRole: current.targetRole || account.candidate.target_role || '',
          experienceLevel: current.experienceLevel || account.candidate.candidate_level || '',
          interviewType: current.interviewType || preferences?.interview_type || '',
          skills: current.skills.length > 0 ? current.skills : (skills.length > 0 ? skills : preferences?.skills ?? []).slice(0, 12),
          resumeText: current.resumeText,
        }))
        setPrefilled(true)
      })
      .catch(() => {
        if (!cancelled) setPrefilled(true)
      })
    return () => {
      cancelled = true
    }
  }, [account, prefilled])

  useEffect(() => {
    if (!userId) return
    let cancelled = false
    void Promise.all([listPracticeSessions().catch(() => []), getPracticeProgress().catch(() => null)])
      .then(([sessions, progress]) => {
        if (cancelled) return
        const drills = createDrillSessionStore(userId)
          .list()
          .flatMap((session) =>
            Object.values(session.feedback).map((feedback) => ({
              topic: session.identity.topic || session.identity.skill,
              score: feedback.score,
            })),
          )
          .filter((drill) => Number.isFinite(drill.score))
        setPerformance(
          buildPracticePerformance(sessions, progress ? { strengths: progress.strengths, topicsToReview: progress.topicsToReview } : null, drills),
        )
      })
      .catch(() => {
        /* recommendations fall back to the plan alone */
      })
    return () => {
      cancelled = true
    }
  }, [userId])

  const result = plan?.result ?? null
  const settings = plan?.settings ?? DEFAULT_STUDY_SETTINGS
  const done = useMemo(() => new Set(plan?.completed ?? []), [plan?.completed])
  const tasks = useMemo(() => (result ? planTasks(result.topics) : []), [result])
  const schedule = useMemo(() => buildSchedule(tasks, done, settings), [tasks, done, settings])
  const totalMinutes = tasks.reduce((sum, task) => sum + task.minutes, 0)
  const doneCount = tasks.filter((task) => done.has(task.id)).length
  const progressPercent = tasks.length > 0 ? Math.round((doneCount / tasks.length) * 100) : 0

  const weakAreas = useMemo(
    () => (result ? weakAreasForPlan(result.topics, performance) : []),
    [result, performance],
  )
  const briefChanged = Boolean(
    plan &&
      (plan.input.targetRole !== input.targetRole.trim() ||
        plan.input.experienceLevel !== input.experienceLevel ||
        plan.input.interviewType !== input.interviewType ||
        plan.input.skills.join('\u0001') !== input.skills.join('\u0001') ||
        input.resumeText.trim().length > 0),
  )

  const blocker = preparationBlocker(input, preparationConsent)
  const hasBackground = backgroundConsentRequired(input)

  function persist(next: SavedPlan) {
    setPlan(next)
    if (userId) {
      savePlan(userId, next)
      setOtherPlans(listPlans(userId))
    }
  }

  function addSkills(values: string[]) {
    if (values.length === 0 || input.skills.length >= 12) return
    setInput({ ...input, skills: uniqueCandidateSkillWording([...input.skills, ...values]).slice(0, 12) })
    setSkillDraft('')
  }

  function setBackground(text: string) {
    if (!text.trim()) setPreparationConsent(false)
    setInput({ ...input, resumeText: text.slice(0, 8000) })
  }

  async function generate(event?: FormEvent) {
    event?.preventDefault()
    if (busy || submittingRef.current || preparationBlocker(input, preparationConsent)) return
    submittingRef.current = true
    setBusy(true)
    setError(null)
    const outcome = await requestPreparationAssist(input, preparationConsent, performance)
    submittingRef.current = false
    setBusy(false)
    if (!outcome.ok) {
      setError(outcome.reason === 'consent_required' ? CONSENT_NEEDED : UNAVAILABLE)
      return
    }
    const now = new Date().toISOString()
    const storedInput: PreparationInput = {
      targetRole: input.targetRole.trim(),
      experienceLevel: input.experienceLevel,
      skills: input.skills,
      interviewType: input.interviewType,
      resumeText: '',
    }
    persist({
      version: 2,
      planId: newPlanId(),
      input: storedInput,
      result: outcome.result,
      generatedAt: now,
      lastOpenedAt: now,
      completed: [],
      settings: plan?.settings ?? DEFAULT_STUDY_SETTINGS,
      details: {},
    })
    setLearning(null)
    setShowWeakOnly(false)
    window.requestAnimationFrame(() => document.getElementById('prep-dashboard')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  function resume(planId: string) {
    if (!userId) return
    const opened = openPlan(userId, planId)
    if (!opened) return
    setPlan(opened)
    setInput(opened.input)
    setOtherPlans(listPlans(userId))
    setError(null)
    setLearning(null)
    window.requestAnimationFrame(() => document.getElementById('prep-dashboard')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  function discardPlan() {
    if (plan && userId) deletePlan(userId, plan.planId)
    setPlan(null)
    setOtherPlans(userId ? listPlans(userId) : [])
    setLearning(null)
  }

  function setSettings(patch: Partial<StudySettings>) {
    if (!plan) return
    persist({ ...plan, settings: { ...plan.settings, ...patch } })
  }

  function toggleTasks(ids: string[], complete: boolean) {
    if (!plan) return
    const next = new Set(plan.completed)
    for (const id of ids) {
      if (complete) next.add(id)
      else next.delete(id)
    }
    persist({ ...plan, completed: [...next] })
  }

  async function learnTopic(topic: PreparationTopic) {
    if (!plan) return
    setLearning(topic.topic)
    setDetailError(null)
    if (plan.details[topic.topic]) return
    setDetailBusy(topic.topic)
    const detail = await requestPreparationTopic(plan.input, topic)
    setDetailBusy(null)
    if (!detail) {
      setDetailError(`We couldn't load the study guide for ${topic.topic}. Please try again.`)
      return
    }
    setPlan((current) => {
      if (!current || current.planId !== plan.planId) return current
      const next = { ...current, details: { ...current.details, [topic.topic]: detail } }
      if (userId) savePlan(userId, next)
      return next
    })
  }

  const visibleTopics = result
    ? showWeakOnly
      ? result.topics.filter((topic) => weakAreas.some((area) => area.topic === topic.topic))
      : result.topics
    : []

  const findSkills = result
    ? [...new Set([...plan!.input.skills, ...result.topics.filter((topic) => topic.source === 'skill').map((topic) => topic.topic)])]
    : input.skills

  return (
    <div className="prep-studio relative isolate overflow-hidden pb-16">
      <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[28rem] bg-gradient-to-b from-emerald-50/95 via-teal-50/40 to-transparent" aria-hidden />

      <section className="mx-auto max-w-6xl px-4 pt-10 sm:px-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-emerald-800">
              <Compass className="h-4 w-4" aria-hidden />
              Preparation coach
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-navy-950 sm:text-4xl">Your interview preparation roadmap</h1>
            <p className="mt-3 text-sm leading-6 text-slate-600 sm:text-base">
              Generate a plan from your role, level, round and skills. Study each topic, practice it, then test yourself in an AI Interview.
              Progress is saved on this device for your account.
            </p>
          </div>
          {plan ? (
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => document.getElementById('prep-brief')?.scrollIntoView({ behavior: 'smooth' })}>
                Edit brief
              </Button>
              <Button type="button" size="sm" disabled={busy || Boolean(blocker)} onClick={() => void generate()}>
                <RefreshCw className={cn('h-4 w-4', busy && 'animate-spin')} aria-hidden />
                Regenerate plan
              </Button>
            </div>
          ) : null}
        </div>
      </section>

      <section id="prep-brief" className="mx-auto mt-8 max-w-6xl px-4 sm:px-6">
        <form
          className="space-y-5 rounded-2xl border border-emerald-200/60 bg-white/95 p-5 shadow-sm sm:p-7"
          onSubmit={(event) => void generate(event)}
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-navy-950">
            <Target className="h-4 w-4 text-emerald-700" aria-hidden />
            Interview brief
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <FieldLabel htmlFor="prep-role">Target role</FieldLabel>
              <TextInput
                id="prep-role"
                list="prep-role-options"
                placeholder="Software Engineer, Staff Nurse…"
                value={input.targetRole}
                onChange={(event) => setInput({ ...input, targetRole: event.target.value })}
              />
              <datalist id="prep-role-options">
                {TARGET_ROLES.map((role) => (
                  <option key={role} value={role} />
                ))}
              </datalist>
            </div>
            <div>
              <FieldLabel htmlFor="prep-level">Experience level</FieldLabel>
              <SelectInput id="prep-level" value={input.experienceLevel} onChange={(event) => setInput({ ...input, experienceLevel: event.target.value })}>
                <option value="">From profile or select</option>
                {CANDIDATE_LEVELS.map((level) => (
                  <option key={level} value={level}>
                    {level}
                  </option>
                ))}
              </SelectInput>
            </div>
            <div>
              <FieldLabel htmlFor="prep-round">Interview round</FieldLabel>
              <SelectInput id="prep-round" value={input.interviewType} onChange={(event) => setInput({ ...input, interviewType: event.target.value })}>
                <option value="">Any / not sure yet</option>
                {INTERVIEW_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </SelectInput>
            </div>
          </div>

          <div>
            <FieldLabel htmlFor="prep-skills">Skills to emphasize</FieldLabel>
            <SkillMultiInput
              id="prep-skills"
              value={skillDraft}
              onChange={setSkillDraft}
              selected={input.skills}
              onAdd={addSkills}
              max={12}
              placeholder="Python, SQL, Patient Care"
            />
            <div className="mt-3 flex flex-wrap gap-2">
              {input.skills.map((skill) => (
                <Chip key={skill} active onClick={() => setInput({ ...input, skills: input.skills.filter((item) => item !== skill) })}>
                  {skill} ×
                </Chip>
              ))}
            </div>
          </div>

          <div>
            <FieldLabel htmlFor="prep-resume">Resume / background (optional)</FieldLabel>
            <TextArea
              id="prep-resume"
              className="min-h-32"
              value={input.resumeText}
              onChange={(event) => setBackground(event.target.value)}
              placeholder="Paste relevant experience, projects, or skills. Leave empty to plan from your role and skills only."
            />
          </div>

          <div className="rounded-lg border border-emerald-100 bg-emerald-50/50 p-3 text-xs leading-5 text-slate-600" data-testid="prep-ai-sharing">
            <p className="font-semibold text-navy-950">What is shared with AI</p>
            <p className="mt-1">
              Generating sends your target role, experience level, interview round and skills to our AI provider.{' '}
              {hasBackground ? 'Your background text is sent only if you agree below.' : 'No background text is sent because the field is empty.'}{' '}
              {hasPracticePerformance(performance)
                ? 'Recent AI Practice scores and feedback topics are also sent so the plan can target weak areas. '
                : ''}
              Opening a study guide sends the topic name and your role, level, round and skills. Nothing is saved to your public profile.{' '}
              <Link to="/privacy" className="underline">
                Privacy Policy
              </Link>
            </p>
          </div>

          {hasBackground ? (
            <DataUseConsent id="preparation-consent" checked={preparationConsent} onChange={setPreparationConsent}>
              I agree to share the background text above with AI to tailor this study plan.
            </DataUseConsent>
          ) : null}

          {blocker && !busy ? (
            <p className="text-sm text-slate-600" data-testid="prep-blocker">
              {blocker === 'needs_consent' ? CONSENT_NEEDED : INPUT_NEEDED}
            </p>
          ) : null}
          {error ? <p className="text-sm text-red-700">{error}</p> : null}
          {briefChanged && plan ? (
            <p className="text-sm text-amber-800">Your brief changed since this plan was generated. Regenerate to refresh the roadmap.</p>
          ) : null}

          <div className="flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
            {otherPlans.length > 0 ? (
              <label className="flex items-center gap-2 text-sm text-slate-600">
                Resume
                <select
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm text-navy-950"
                  value={plan?.planId ?? ''}
                  onChange={(event) => resume(event.target.value)}
                >
                  <option value="" disabled>
                    A saved plan
                  </option>
                  {otherPlans.map((item) => (
                    <option key={item.planId} value={item.planId}>
                      {item.input.targetRole || item.input.skills[0] || 'Plan'} · {new Date(item.generatedAt).toLocaleDateString()}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <span />
            )}
            <Button type="submit" disabled={Boolean(blocker) || busy}>
              {busy ? 'Building your roadmap…' : plan ? 'Regenerate study plan' : 'Generate study plan'}
            </Button>
          </div>
        </form>
      </section>

      {!result || !plan ? (
        <div className="mx-auto mt-8 max-w-6xl px-4 sm:px-6">
          <EmptyState
            title="No study plan yet"
            body="Fill in your brief and generate a roadmap. Topics, timing and resources come from what you provide — nothing is invented as experience."
          />
        </div>
      ) : (
        <div id="prep-dashboard" className="mx-auto mt-8 max-w-6xl space-y-6 px-4 sm:px-6">
          <Card className="p-5 sm:p-6">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
              <div className="max-w-2xl">
                <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">Preparation overview</p>
                <h2 className="mt-1 text-xl font-semibold text-navy-950">
                  {plan.input.targetRole || 'Your interview'}
                  {plan.input.interviewType ? ` · ${plan.input.interviewType}` : ''}
                </h2>
                <p className="mt-2 text-sm leading-6 text-slate-700">{result.profileSummary}</p>
                {result.alignment.status !== 'aligned' && result.alignment.note ? (
                  <p className="mt-3 flex gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950" data-testid="prep-alignment">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                    <span>{result.alignment.note}</span>
                  </p>
                ) : null}
                {result.uncoveredSkills.length > 0 ? (
                  <p className="mt-2 text-sm text-slate-600">
                    Selected skills not covered as their own topic: {result.uncoveredSkills.join(', ')}. Add them to practice from the topic
                    cards if they still matter for this round.
                  </p>
                ) : null}
              </div>
              <div className="w-full max-w-xs rounded-xl border border-emerald-100 bg-emerald-50/40 p-4">
                <div className="flex items-end justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Plan progress</p>
                  <p className="text-2xl font-semibold text-navy-950">{progressPercent}%</p>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-white">
                  <div className="h-full rounded-full bg-emerald-600 transition-[width]" style={{ width: `${progressPercent}%` }} />
                </div>
                <p className="mt-2 text-xs text-slate-600">
                  {doneCount} of {tasks.length} tasks · {formatMinutes(schedule.remainingMinutes)} remaining of {formatMinutes(totalMinutes)}
                </p>
              </div>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="text-sm">
                <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Daily study time</span>
                <SelectInput
                  id="prep-daily-minutes"
                  value={String(settings.minutesPerDay)}
                  onChange={(event) => setSettings({ minutesPerDay: Number(event.target.value) })}
                >
                  {STUDY_MINUTES_OPTIONS.map((minutes) => (
                    <option key={minutes} value={minutes}>
                      {`${formatMinutes(minutes)} / day`}
                    </option>
                  ))}
                </SelectInput>
              </label>
              <label className="text-sm">
                <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Interview date (optional)</span>
                <TextInput
                  type="date"
                  min={toYmd(new Date())}
                  value={settings.interviewDate}
                  onChange={(event) => setSettings({ interviewDate: event.target.value })}
                />
              </label>
              <div className="rounded-xl border border-slate-100 px-3 py-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Schedule length</p>
                <p className="mt-1 text-sm font-semibold text-navy-950" data-testid="prep-schedule-length">
                  {schedule.days.length === 0 ? 'All tasks done' : `${schedule.days.length} day${schedule.days.length === 1 ? '' : 's'}`}
                </p>
              </div>
              <div className="rounded-xl border border-slate-100 px-3 py-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Topics</p>
                <p className="mt-1 text-sm font-semibold text-navy-950">{result.topics.length} priority topics</p>
              </div>
            </div>
            {schedule.deadlinePassed ? (
              <p className="mt-3 text-sm text-amber-800">That interview date has passed or is today. Clear it or pick a future date to rebuild the schedule.</p>
            ) : null}
            {schedule.overflow.length > 0 ? (
              <p className="mt-3 text-sm text-amber-800">
                {schedule.overflow.length} lower-priority task{schedule.overflow.length === 1 ? '' : 's'} ({formatMinutes(schedule.overflow.reduce((sum, task) => sum + task.minutes, 0))}) do not fit before your interview. Increase daily time, or study them after the higher-priority work.
              </p>
            ) : null}
          </Card>

          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => document.getElementById('prep-dashboard')?.scrollIntoView({ behavior: 'smooth' })}>
              Resume plan
            </Button>
            <Button
              type="button"
              variant={showWeakOnly ? 'secondary' : 'outline'}
              size="sm"
              disabled={weakAreas.length === 0}
              onClick={() => setShowWeakOnly((value) => !value)}
            >
              {showWeakOnly ? 'Show all topics' : `Review weak areas${weakAreas.length ? ` (${weakAreas.length})` : ''}`}
            </Button>
            <Link to={findInterviewersHref(findSkills)}>
              <Button type="button" variant="outline" size="sm">
                <Users className="h-4 w-4" aria-hidden />
                Find interviewers
              </Button>
            </Link>
            <Button type="button" variant="ghost" size="sm" onClick={discardPlan}>
              Remove this plan
            </Button>
          </div>

          {weakAreas.length > 0 ? (
            <div data-testid="prep-weak-areas">
            <Card className="border-amber-100 p-5">
              <h2 className="font-semibold text-navy-950">Weak areas from your practice</h2>
              <ul className="mt-3 space-y-2">
                {weakAreas.map((area) => {
                  const topic = result.topics.find((item) => item.topic === area.topic)
                  return (
                    <li key={area.topic} className="flex flex-col gap-2 rounded-lg border border-slate-100 p-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="text-sm font-semibold text-navy-950">{area.topic}</p>
                        <p className="text-sm text-slate-600">{area.reason}</p>
                      </div>
                      {topic ? (
                        <div className="flex flex-wrap gap-2">
                          <Button type="button" size="sm" variant="outline" onClick={() => void learnTopic(topic)}>
                            Learn
                          </Button>
                          <Link to={drillHref(topic, plan.input.skills, difficultyFor(result, topic.topic, plan.input.experienceLevel))}>
                            <Button type="button" size="sm" variant="outline">
                              Practice
                            </Button>
                          </Link>
                        </div>
                      ) : null}
                    </li>
                  )
                })}
              </ul>
            </Card>
            </div>
          ) : hasPracticePerformance(performance) ? (
            <p className="text-sm text-slate-600">No weak areas in this plan from your recorded practice yet. Keep practicing to refine recommendations.</p>
          ) : (
            <p className="text-sm text-slate-600">Complete an AI Practice drill or interview to get recommendations based on your scores.</p>
          )}

          <Card className="p-5 sm:p-6">
            <h2 className="flex items-center gap-2 font-semibold text-navy-950">
              <CalendarDays className="h-5 w-5 text-emerald-700" aria-hidden />
              Daily roadmap
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Built from this plan&apos;s study times and your daily budget
              {settings.interviewDate && !schedule.deadlinePassed ? ', finishing before your interview' : ''}. Completed tasks drop off the next days.
            </p>
            {schedule.days.length === 0 ? (
              <p className="mt-4 text-sm text-slate-600">Every task in this plan is marked complete.</p>
            ) : (
              <ol className="mt-4 grid gap-3 md:grid-cols-2">
                {schedule.days.map((day) => (
                  <li key={day.date} className="rounded-xl border border-emerald-100 bg-gradient-to-br from-emerald-50/40 to-white p-4">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-sm font-semibold text-navy-950">{dayLabel(day.date, day.index)}</p>
                      <p className="text-xs text-slate-500">{formatMinutes(day.minutes)}</p>
                    </div>
                    <ul className="mt-2 space-y-2">
                      {day.tasks.map((task) => (
                        <li key={task.id}>
                          <TaskRow
                            task={task}
                            done={done.has(task.id)}
                            onToggle={() => toggleTasks([task.id], !done.has(task.id))}
                            interviewHref={
                              task.kind === 'interview'
                                ? mockInterviewHref(plan.input, task.topic.split(', '), difficultyFromCandidateLevel(plan.input.experienceLevel))
                                : undefined
                            }
                          />
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ol>
            )}
          </Card>

          <div className="space-y-4">
            <h2 className="font-semibold text-navy-950">{showWeakOnly ? 'Weak topics' : 'Priority topics'}</h2>
            {visibleTopics.map((topic, index) => {
              const ids = topicTaskIds(topic)
              const complete = ids.length > 0 && ids.every((id) => done.has(id))
              const doneSubs = ids.filter((id) => done.has(id)).length
              const difficulty = difficultyFor(result, topic.topic, plan.input.experienceLevel)
              const open = learning === topic.topic
              return (
                <div key={topic.topic} data-testid="prep-topic-card">
                <Card className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-navy-950">
                          {index + 1}. {topic.topic}
                        </h3>
                        <Badge tone={priorityTone(topic.priority)}>{topic.priority}</Badge>
                        <Badge tone="slate">{SOURCE_LABEL[topic.source]}</Badge>
                        {complete ? <Badge tone="green">Completed</Badge> : null}
                      </div>
                      <p className="mt-2 text-sm leading-6 text-slate-700">{topic.why}</p>
                      {topic.overview ? <p className="mt-1 text-sm leading-6 text-slate-600">{topic.overview}</p> : null}
                      {topic.performanceNote ? <p className="mt-2 text-sm text-amber-900">{topic.performanceNote}</p> : null}
                    </div>
                    <p className="text-xs font-medium text-slate-500">
                      {formatMinutes(topic.estimatedMinutes)} · {doneSubs}/{ids.length} subtopics
                    </p>
                  </div>

                  <ul className="mt-3 space-y-2">
                    {topic.subtopics.map((sub) => {
                      const id = taskId(topic.topic, sub.name)
                      const checked = done.has(id)
                      return (
                        <li key={id} className="rounded-lg border border-slate-100 px-3 py-2">
                          <label className="flex cursor-pointer items-start gap-2">
                            <input
                              type="checkbox"
                              className="mt-1 h-4 w-4 rounded border-slate-300 text-emerald-700"
                              checked={checked}
                              onChange={() => toggleTasks([id], !checked)}
                            />
                            <span>
                              <span className={cn('text-sm font-medium text-navy-950', checked && 'text-slate-500 line-through')}>{sub.name}</span>
                              <span className="mt-0.5 block text-sm text-slate-600">{sub.objective}</span>
                              <span className="text-xs text-slate-500">
                                {formatMinutes(sub.minutes)} · {sub.kind === 'practice' ? 'Hands-on' : 'Learn'}
                              </span>
                            </span>
                          </label>
                        </li>
                      )
                    })}
                  </ul>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button type="button" size="sm" variant="outline" onClick={() => void learnTopic(topic)}>
                      <BookOpen className="h-4 w-4" aria-hidden />
                      Learn Topic
                    </Button>
                    <Link to={drillHref(topic, plan.input.skills, difficulty)}>
                      <Button type="button" size="sm" variant="outline">
                        <Sparkles className="h-4 w-4" aria-hidden />
                        Practice Topic
                      </Button>
                    </Link>
                    <Link to={mockInterviewHref(plan.input, [topic.topic], difficulty)}>
                      <Button type="button" size="sm" variant="outline">
                        <MessageSquare className="h-4 w-4" aria-hidden />
                        AI Interview
                      </Button>
                    </Link>
                    <Button type="button" size="sm" variant={complete ? 'ghost' : 'secondary'} onClick={() => toggleTasks(ids, !complete)}>
                      {complete ? 'Mark as incomplete' : 'Mark as Completed'}
                    </Button>
                  </div>

                  {open ? (
                    <TopicGuide
                      topic={topic}
                      detail={plan.details[topic.topic]}
                      busy={detailBusy === topic.topic}
                      error={detailError}
                      onRetry={() => void learnTopic(topic)}
                      onClose={() => setLearning(null)}
                    />
                  ) : null}
                </Card>
                </div>
              )
            })}
          </div>

          <Card className="p-5 sm:p-6">
            <h2 className="font-semibold text-navy-950">Interview focus and common questions</h2>
            <ul className="mt-3 space-y-3">
              {result.focusAreas.map((area) => (
                <li key={topicKey(area.area)} className="rounded-lg border border-slate-100 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-navy-950">{area.area}</p>
                    {area.source === 'performance' ? <Badge tone="violet">From your practice</Badge> : null}
                  </div>
                  {area.why ? <p className="mt-1 text-sm text-slate-600">{area.why}</p> : null}
                  {area.sampleQuestion ? <p className="mt-2 text-sm text-navy-950">“{area.sampleQuestion}”</p> : null}
                </li>
              ))}
            </ul>
          </Card>

          {result.practiceRecommendations.length > 0 ? (
            <Card className="p-5 sm:p-6">
              <h2 className="font-semibold text-navy-950">Recommended practice</h2>
              <ul className="mt-3 space-y-3">
                {result.practiceRecommendations.map((item) => {
                  const topic = result.topics.find((entry) => topicsRelate(entry.topic, item.topic))
                  return (
                    <li key={item.topic} className="flex flex-col gap-2 rounded-lg border border-slate-100 p-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="font-medium text-navy-950">{item.topic}</p>
                        <p className="text-sm text-slate-600">
                          {item.questionCount} questions · {item.difficulty}
                          {item.reason ? ` · ${item.reason}` : ''}
                        </p>
                      </div>
                      {topic ? (
                        <Link to={drillHref(topic, plan.input.skills, item.difficulty)}>
                          <Button type="button" size="sm" variant="outline">
                            Practice this topic
                          </Button>
                        </Link>
                      ) : null}
                    </li>
                  )
                })}
              </ul>
            </Card>
          ) : null}

          <Card className="border-coral-100/60 bg-gradient-to-br from-white to-orange-50/30 p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-semibold text-navy-950">Ready for a full mock?</h2>
                <p className="mt-1 text-sm text-slate-600">Starts an AI Interview with this plan&apos;s role, round and priority topics.</p>
              </div>
              <Link
                to={mockInterviewHref(
                  plan.input,
                  result.topics.filter((topic) => topic.priority === 'high').map((topic) => topic.topic),
                  difficultyFromCandidateLevel(plan.input.experienceLevel),
                )}
              >
                <Button type="button">Start AI Interview</Button>
              </Link>
            </div>
          </Card>
        </div>
      )}
    </div>
  )
}

function TaskRow({
  task,
  done,
  onToggle,
  interviewHref,
}: {
  task: ScheduleTask
  done: boolean
  onToggle: () => void
  interviewHref?: string
}) {
  return (
    <div className="flex items-start gap-2">
      <button type="button" onClick={onToggle} className="mt-0.5 text-emerald-700" aria-label={done ? `Mark ${task.subtopic} incomplete` : `Mark ${task.subtopic} complete`}>
        {done ? <CheckCircle2 className="h-4 w-4" aria-hidden /> : <Circle className="h-4 w-4" aria-hidden />}
      </button>
      <div className="min-w-0 flex-1">
        <p className={cn('text-sm text-navy-950', done && 'text-slate-500 line-through')}>{task.subtopic}</p>
        <p className="text-xs text-slate-500">
          {task.topic} · {formatMinutes(task.minutes)}
        </p>
      </div>
      {interviewHref ? (
        <Link to={interviewHref} className="shrink-0 text-xs font-semibold text-violet-800 underline">
          Start
        </Link>
      ) : null}
    </div>
  )
}

function TopicGuide({
  topic,
  detail,
  busy,
  error,
  onRetry,
  onClose,
}: {
  topic: PreparationTopic
  detail: PreparationTopicDetail | undefined
  busy: boolean
  error: string | null
  onRetry: () => void
  onClose: () => void
}) {
  return (
    <div className="mt-4 rounded-xl border border-emerald-100 bg-emerald-50/30 p-4" data-testid="prep-topic-guide">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-navy-950">Study guide · {topic.topic}</h4>
        <button type="button" className="text-sm font-medium text-slate-600" onClick={onClose}>
          Close
        </button>
      </div>
      {busy ? <p className="mt-3 text-sm text-slate-600">Writing explanations and checking resource links…</p> : null}
      {error ? (
        <div className="mt-3">
          <p className="text-sm text-red-700">{error}</p>
          <Button type="button" size="sm" variant="outline" className="mt-2" onClick={onRetry}>
            Try again
          </Button>
        </div>
      ) : null}
      {detail ? (
        <div className="mt-3 space-y-4">
          {detail.overview ? <p className="text-sm leading-6 text-slate-700">{detail.overview}</p> : null}
          {detail.subtopics.map((sub) => (
            <div key={sub.name}>
              <p className="text-sm font-semibold text-navy-950">{sub.name}</p>
              <p className="mt-1 text-sm leading-6 text-slate-700">{sub.explanation}</p>
              {sub.example ? (
                <pre className="mt-2 overflow-x-auto rounded-lg bg-white p-3 text-xs leading-5 text-slate-800 whitespace-pre-wrap">{sub.example}</pre>
              ) : null}
              {sub.pitfalls.length > 0 ? (
                <ul className="mt-2 list-disc pl-5 text-sm text-slate-600">
                  {sub.pitfalls.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              ) : null}
              {sub.checkQuestion ? <p className="mt-2 text-sm text-navy-950">Check yourself: {sub.checkQuestion}</p> : null}
            </div>
          ))}
          {detail.keyTakeaways.length > 0 ? (
            <div>
              <p className="text-sm font-semibold text-navy-950">Key takeaways</p>
              <ul className="mt-1 list-disc pl-5 text-sm text-slate-700">
                {detail.keyTakeaways.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ) : null}
          <div>
            <p className="flex items-center gap-2 text-sm font-semibold text-navy-950">
              <Library className="h-4 w-4" aria-hidden />
              Learning resources
            </p>
            {detail.resources.length > 0 ? (
              <ul className="mt-2 space-y-1">
                {detail.resources.map((resource) => (
                  <li key={resource.url}>
                    <a href={resource.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm font-medium text-violet-800 underline">
                      {resource.title}
                      <span className="font-normal text-slate-500">({resource.host})</span>
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-sm text-slate-600">
                No external link passed our live check for this topic.{' '}
                <Link to={resourcesHref(topic.topic)} className="font-medium text-violet-800 underline">
                  Search the prep library
                </Link>
                .
              </p>
            )}
          </div>
        </div>
      ) : null}
    </div>
  )
}

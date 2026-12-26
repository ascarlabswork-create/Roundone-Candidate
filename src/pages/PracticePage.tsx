import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { BookOpen, History, LoaderCircle, Mic, Sparkles, Target, Timer, TrendingUp } from 'lucide-react'
import { Button } from '../components/ui/Button.tsx'
import { Badge, Card, ErrorState, FieldLabel, PageHeader, SelectInput, Skeleton, TextArea, TextInput } from '../components/ui/primitives.tsx'
import { getPracticeProgress } from '../services/practiceProgress.ts'
import {
  DRILL_DIFFICULTIES,
  coverageForAnswer,
  isAttemptedAnswer,
  practiceTypeFromSlug,
  starterForLanguage,
  type DrillDifficulty,
  type PracticeDrill,
  type PracticeQuestion,
} from '../data/practiceDrills.ts'
import { CodeReviewPanel, DrillAnswerWorkspace } from '../components/practice/DrillAnswerWorkspace.tsx'
import type { CodingLanguage } from '../practice/codingLanguages.ts'
import { languageLabel } from '../practice/codingLanguages.ts'
import type { InterviewType } from '../data/catalogs.ts'
import { buildSkillDrillCards, drillPath, rankInterviewTypes } from '../practice/personalizeDrills.ts'
import { drillHasCoding } from '../practice/drillSpec.ts'
import { requestCodeReview, requestPracticeDrill, requestPracticeFeedback } from '../practice/aiAssist.ts'
import { difficultyFromCandidateLevel, type PracticeAiFeedback } from '../practice/aiModel.ts'
import {
  clearLegacyDrillSessions,
  createDrillSessionStore,
  isUnfinished,
  type DrillIdentity,
  type DrillSessionStore,
  type ReviewEntry,
  type SavedPractice,
  type SessionAnswer,
} from '../practice/drillSessions.ts'
import {
  getCandidatePreferencesIfPresent,
  getCandidateProfile,
  getCandidateSkills,
} from '../services/candidateProfile.ts'
import { useSession } from '../state/session.tsx'

type PracticeProfile = {
  skills: string[]
  targetRole: string
  preferredType: string | null
  difficulty: DrillDifficulty
}

function useDrillStore(): DrillSessionStore {
  const { user } = useSession()
  const userId = user?.id ?? ''
  useEffect(() => {
    clearLegacyDrillSessions()
  }, [])
  return useMemo(() => createDrillSessionStore(userId), [userId])
}

function isDifficulty(value: string | null): value is DrillDifficulty {
  return DRILL_DIFFICULTIES.includes(value as DrillDifficulty)
}

const DIFFICULTY_LABELS: Record<DrillDifficulty, string> = {
  beginner: 'Beginner',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
}

const KIND_LABELS: Record<PracticeQuestion['kind'], string> = {
  coding: 'Coding',
  conceptual: 'Conceptual',
  scenario: 'Scenario',
  behavioral: 'Behavioral',
  design: 'Design',
}

function formatClock(totalSeconds: number) {
  const clamped = Math.max(0, totalSeconds)
  const mm = String(Math.floor(clamped / 60)).padStart(2, '0')
  const ss = String(clamped % 60).padStart(2, '0')
  return `${mm}:${ss}`
}

function emptyLanguages(drill: PracticeDrill): Record<string, CodingLanguage> {
  return Object.fromEntries(
    drill.questions.filter((question) => question.languages.length > 0).map((question) => [question.id, question.languages[0]]),
  )
}

function emptyAnswers(drill: PracticeDrill): Record<string, string> {
  const languages = emptyLanguages(drill)
  return Object.fromEntries(
    drill.questions.map((question) => [question.id, languages[question.id] ? starterForLanguage(question, languages[question.id]) : '']),
  )
}

function freshPractice(drill: PracticeDrill, identity: DrillIdentity): SavedPractice {
  return {
    version: 3,
    identity,
    drill,
    started: false,
    done: false,
    index: 0,
    revealed: false,
    notes: '',
    checked: [],
    answers: emptyAnswers(drill),
    languages: emptyLanguages(drill),
    structured: {},
    recap: [],
    reviews: {},
    feedback: {},
    endsAt: null,
    updatedAt: Date.now(),
  }
}

function sessionStatus(session: SavedPractice) {
  if (session.done) {
    const scores = session.drill.questions
      .map((item) => session.feedback[item.id]?.score ?? session.reviews[item.id]?.review.score)
      .filter((score): score is number => typeof score === 'number')
    const average = scores.length ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : null
    return average != null ? `Completed · ${average}/10` : 'Completed'
  }
  if (!session.started) return 'Not started'
  const left = secondsLeft(session.endsAt)
  return `In progress · question ${session.index + 1} of ${session.drill.questions.length}${left > 0 ? ` · ${formatClock(left)} left` : ''}`
}

function secondsLeft(endsAt: number | null) {
  if (!endsAt) return 0
  return Math.max(0, Math.ceil((endsAt - Date.now()) / 1000))
}

function scoredAnswer(item: PracticeQuestion, text: string): SessionAnswer {
  const points = coverageForAnswer(text, item.expectedPoints)
  return { questionId: item.id, text, covered: points.covered, missed: points.missed }
}

function feedbackQuestionType(kind: PracticeQuestion['kind']) {
  if (kind === 'behavioral') return 'behavioral' as const
  if (kind === 'design') return 'system_design' as const
  return 'technical' as const
}

export function PracticePage() {
  const { type: typeSlug } = useParams()
  const [params] = useSearchParams()

  if (typeSlug === 'mock') return <Navigate to="/candidate/practice/mock" replace />
  if (typeSlug === 'history') return <Navigate to="/candidate/practice/history" replace />
  if (typeSlug === 'drill') return <DrillLoader />

  if (typeSlug) {
    const legacyType = practiceTypeFromSlug(typeSlug)
    if (legacyType) {
      const skill = (params.get('skill') ?? '').trim()
      return <Navigate to={drillPath(skill ? { skill } : { interviewType: legacyType })} replace />
    }
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <PageHeader title="Practice session not found" subtitle="Pick a drill from AI Practice to start a timed session." />
        <div className="mt-8">
          <Link to="/candidate/practice" className="text-sm font-medium text-coral-700">
            ← Back to AI Practice
          </Link>
        </div>
      </div>
    )
  }

  return <PracticeHub />
}

async function loadPracticeProfile(): Promise<PracticeProfile> {
  const [skills, preferences, account] = await Promise.all([
    getCandidateSkills(),
    getCandidatePreferencesIfPresent(),
    getCandidateProfile(),
  ])
  const mergedSkills = (skills.length > 0 ? skills : preferences?.skills ?? [])
    .map((skill) => skill.trim())
    .filter(Boolean)
  return {
    skills: mergedSkills,
    targetRole: (account.candidate.target_role ?? '').trim(),
    preferredType: preferences?.interview_type?.trim() || null,
    difficulty: difficultyFromCandidateLevel(account.candidate.candidate_level ?? ''),
  }
}

function mockInterviewPath(profile: PracticeProfile | null) {
  if (!profile || profile.skills.length === 0) return '/candidate/practice/mock?fresh=1'
  const params = new URLSearchParams({ fresh: '1' })
  if (profile.targetRole) params.set('role', profile.targetRole.slice(0, 80))
  if (profile.preferredType) params.set('type', profile.preferredType.slice(0, 60))
  params.set('skills', profile.skills.slice(0, 6).join(','))
  return `/candidate/practice/mock?${params.toString()}`
}

function DrillLoader() {
  const [params] = useSearchParams()
  const skill = (params.get('skill') ?? '').trim().slice(0, 60)
  const interviewType = (params.get('type') ?? '').trim().slice(0, 60)
  const subject = skill || interviewType
  if (!subject) return <Navigate to="/candidate/practice" replace />
  return <DrillFlow key={subject} subject={subject} skill={skill} interviewType={interviewType} />
}

function DrillFlow({ subject, skill, interviewType }: { subject: string; skill: string; interviewType: string }) {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const store = useDrillStore()
  const urlDifficulty = params.get('difficulty')
  const [profile, setProfile] = useState<PracticeProfile | null>(null)
  const [topic, setTopic] = useState(() => (params.get('topic') ?? '').slice(0, 120))
  const [difficulty, setDifficulty] = useState<DrillDifficulty | null>(() => (isDifficulty(urlDifficulty) ? urlDifficulty : null))
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [active, setActive] = useState<SavedPractice | null>(() => {
    if (params.get('open') !== '1' || !isDifficulty(urlDifficulty)) return null
    return store.read({ skill: subject, topic: params.get('topic') ?? '', difficulty: urlDifficulty })
  })

  useEffect(() => {
    let cancelled = false
    void loadPracticeProfile()
      .then((next) => {
        if (!cancelled) setProfile(next)
      })
      .catch(() => {
        if (!cancelled) setProfile({ skills: [], targetRole: '', preferredType: null, difficulty: 'intermediate' })
      })
    return () => {
      cancelled = true
    }
  }, [])

  const chosenDifficulty = difficulty ?? profile?.difficulty ?? 'intermediate'
  const identity: DrillIdentity = { skill: subject, topic: topic.trim(), difficulty: chosenDifficulty }
  const existing = active ? null : store.read(identity)
  const existingResumable = existing ? isUnfinished(existing) : false
  const skillSessions = active ? [] : store.forSkill(subject)

  function syncUrl(target: DrillIdentity | null, open: boolean) {
    const next = new URLSearchParams(params)
    next.delete('topic')
    next.delete('difficulty')
    next.delete('open')
    if (target) {
      if (target.topic) next.set('topic', target.topic)
      next.set('difficulty', target.difficulty)
    }
    if (open) next.set('open', '1')
    setParams(next, { replace: true })
  }

  function openSession(session: SavedPractice) {
    setError(null)
    setTopic(session.identity.topic)
    setDifficulty(session.identity.difficulty)
    setActive(session)
    syncUrl(session.identity, true)
  }

  function exitSession() {
    if (active) syncUrl(active.identity, false)
    setActive(null)
  }

  async function generate(target: DrillIdentity, previous: SavedPractice | null) {
    setActive(null)
    setTopic(target.topic)
    setDifficulty(target.difficulty)
    syncUrl(target, false)
    setGenerating(true)
    setError(null)
    const drill = await requestPracticeDrill({
      skill: skill || interviewType,
      interviewType,
      topic: target.topic,
      targetRole: profile?.targetRole ?? '',
      difficulty: target.difficulty,
      excludeQuestions: previous?.drill.questions.map((question) => question.prompt) ?? [],
    })
    setGenerating(false)
    if (!drill) {
      setError(`We couldn't generate a drill for ${subject} right now. No placeholder questions were used — please try again.`)
      return
    }
    const next = freshPractice(drill, target)
    store.write(next)
    openSession(next)
  }

  function submitPrimary() {
    if (generating) return
    if (existing && (existingResumable || (!existing.started && !existing.done))) openSession(existing)
    else void generate(identity, existing)
  }

  if (active && !generating) {
    return (
      <PracticeSession
        key={`${active.identity.topic}|${active.identity.difficulty}|${active.drill.questions.map((question) => question.id + question.title).join('|')}`}
        initial={active}
        store={store}
        onExit={exitSession}
        onNewQuestions={() => void generate(active.identity, store.read(active.identity) ?? active)}
      />
    )
  }

  const primaryLabel = generating
    ? 'Generating drill…'
    : existingResumable
      ? 'Resume drill'
      : existing && !existing.started && !existing.done
        ? 'Start drill'
        : existing
          ? 'Start a new drill'
          : 'Generate drill'

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <button type="button" className="text-sm font-medium text-coral-700" onClick={() => navigate('/candidate/practice')}>
        ← All drills
      </button>
      <PageHeader
        title={`${subject} drill`}
        subtitle="Questions, format, languages, and the scoring rubric are generated for this skill."
      />
      <Card className="mt-8 p-6">
        <form
          className="space-y-5"
          onSubmit={(event) => {
            event.preventDefault()
            submitPrimary()
          }}
        >
          <div>
            <FieldLabel htmlFor="drill-topic">Topic (optional)</FieldLabel>
            <TextInput
              id="drill-topic"
              value={topic}
              maxLength={120}
              disabled={generating}
              placeholder={`A specific area of ${subject} to focus on`}
              onChange={(event) => setTopic(event.target.value)}
            />
            <p className="mt-1 text-xs text-slate-500">Leave blank for a balanced mix across {subject}.</p>
          </div>
          <div className="max-w-xs">
            <FieldLabel htmlFor="drill-difficulty">Difficulty</FieldLabel>
            <SelectInput
              id="drill-difficulty"
              value={chosenDifficulty}
              disabled={generating}
              onChange={(event) => setDifficulty(event.target.value as DrillDifficulty)}
            >
              {DRILL_DIFFICULTIES.map((level) => (
                <option key={level} value={level}>
                  {DIFFICULTY_LABELS[level]}
                </option>
              ))}
            </SelectInput>
          </div>
          {error ? <ErrorState title="Drill not generated" body={error} onRetry={() => void generate(identity, existing)} /> : null}
          {existing && !generating ? (
            <p className="text-sm text-slate-600" data-testid="drill-status">
              {existing.identity.topic || 'Mixed topics'} · {DIFFICULTY_LABELS[existing.identity.difficulty]}: {sessionStatus(existing)}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-3">
            <Button type="submit" disabled={generating || !profile}>
              {generating ? (
                <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden />
              ) : existingResumable ? (
                <History className="h-4 w-4" aria-hidden />
              ) : (
                <Sparkles className="h-4 w-4" aria-hidden />
              )}
              {primaryLabel}
            </Button>
            {existing && existing.done && !generating ? (
              <Button type="button" variant="outline" onClick={() => openSession(existing)}>
                View last recap
              </Button>
            ) : null}
            {existing && !existing.done && !generating ? (
              <Button type="button" variant="outline" disabled={!profile} onClick={() => void generate(identity, existing)}>
                Replace with new questions
              </Button>
            ) : null}
          </div>
          {generating ? (
            <p className="text-sm text-slate-500">This usually takes 5–15 seconds.</p>
          ) : null}
        </form>
      </Card>
      {skillSessions.length > 0 && !generating ? (
        <Card className="mt-6 p-6">
          <h2 className="text-base font-semibold text-navy-950">Your {subject} drills</h2>
          <p className="mt-1 text-sm text-slate-500">Each topic and difficulty keeps its own questions, answers, and timer.</p>
          <ul className="mt-4 divide-y divide-slate-100">
            {skillSessions.map((session) => {
              const resumable = isUnfinished(session)
              const current =
                session.identity.topic.toLowerCase() === identity.topic.toLowerCase() &&
                session.identity.difficulty === identity.difficulty
              return (
                <li
                  key={`${session.identity.topic}|${session.identity.difficulty}`}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                  data-testid="drill-session-row"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-navy-950">
                      {session.identity.topic || 'Mixed topics'}{' '}
                      <Badge tone={current ? 'navy' : 'slate'}>{DIFFICULTY_LABELS[session.identity.difficulty]}</Badge>
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">{sessionStatus(session)}</p>
                  </div>
                  <Button type="button" variant="outline" onClick={() => openSession(session)}>
                    {resumable ? 'Resume' : session.done || session.started ? 'View recap' : 'Start'}
                  </Button>
                </li>
              )
            })}
          </ul>
        </Card>
      ) : null}
    </div>
  )
}

function PracticeHub() {
  const navigate = useNavigate()
  const store = useDrillStore()
  const [progress, setProgress] = useState<Awaited<ReturnType<typeof getPracticeProgress>> | null>(null)
  const [profile, setProfile] = useState<PracticeProfile | null>(null)

  useEffect(() => {
    let cancelled = false
    void getPracticeProgress()
      .then((summary) => {
        if (!cancelled) setProgress(summary)
      })
      .catch(() => {
        /* hub still works without stats */
      })
    void loadPracticeProfile()
      .then((next) => {
        if (!cancelled) setProfile(next)
      })
      .catch(() => {
        if (!cancelled) setProfile({ skills: [], targetRole: '', preferredType: null, difficulty: 'intermediate' })
      })
    return () => {
      cancelled = true
    }
  }, [])

  const skillCards = useMemo(() => buildSkillDrillCards(profile?.skills ?? []), [profile])
  const catalogTypes = useMemo<InterviewType[]>(
    () => (!profile || skillCards.length > 0 ? [] : rankInterviewTypes(profile.preferredType)),
    [profile, skillCards.length],
  )

  const skillPreview = (profile?.skills ?? []).slice(0, 4)
  const hasSkills = skillPreview.length > 0

  const statLine =
    progress && progress.sessionCount > 0
      ? `${progress.sessionCount} session${progress.sessionCount === 1 ? '' : 's'} · ${
          progress.averageScore != null ? `${Math.round(progress.averageScore)} avg score` : 'scores building'
        }`
      : 'No scored sessions yet — your first mock takes about 15 minutes.'

  const tiles = skillCards.length > 0
    ? skillCards.map((card) => ({
        key: card.key,
        title: card.skill,
        skill: card.skill,
        interviewType: undefined,
        recommended: card.recommended,
        href: drillPath({ skill: card.skill }),
      }))
    : catalogTypes.map((type) => ({
        key: type,
        title: type,
        skill: undefined,
        interviewType: type,
        recommended: false,
        href: drillPath({ interviewType: type }),
      }))

  return (
    <div className="practice-arena relative isolate overflow-hidden pb-16">
      <div
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[26rem] bg-gradient-to-b from-orange-50/90 via-rose-50/35 to-transparent"
        aria-hidden
      />
      <section className="practice-hero mx-auto max-w-5xl px-4 pt-10 sm:px-6">
        <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-coral-800">
          <Sparkles className="h-4 w-4" aria-hidden />
          Performance studio
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-navy-950 sm:text-4xl">Practice under pressure</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600 sm:text-base">
          Timed drills, scored AI mocks, and session history live here. Need a study map first? Use{' '}
          <Link
            to="/candidate/preparation"
            className="font-medium text-coral-800 underline decoration-coral-300 underline-offset-2"
          >
            AI Prep
          </Link>{' '}
          to prioritize topics, then come back to answer for real.
        </p>
        <p className="practice-stat-pill mt-4 inline-flex items-center gap-2 rounded-full border border-coral-100 bg-white/80 px-4 py-2 text-sm text-slate-700 shadow-sm backdrop-blur-sm">
          <TrendingUp className="h-4 w-4 text-coral-700" aria-hidden />
          {statLine}
        </p>
        {hasSkills ? (
          <p className="mt-3 text-sm text-slate-600">
            Drills for your skills:{' '}
            <span className="font-medium text-navy-900">{skillPreview.join(' · ')}</span>
            {(profile?.skills.length ?? 0) > skillPreview.length ? '…' : ''}
          </p>
        ) : profile ? (
          <p className="mt-3 text-sm text-slate-600">
            Add skills on{' '}
            <Link to="/candidate/welcome" className="font-medium text-coral-800 underline underline-offset-2">
              your profile
            </Link>{' '}
            to personalize drills and AI mocks.
          </p>
        ) : null}
      </section>

      <FadeIn className="mx-auto mt-10 grid max-w-5xl gap-5 px-4 sm:px-6 lg:grid-cols-3" stagger>
        <Card className="practice-lane-card practice-lane-featured flex flex-col border-coral-100/80 bg-gradient-to-br from-white via-white to-orange-50/40 p-6 shadow-sm">
          <span className="inline-flex w-fit items-center gap-2 rounded-full bg-coral-100/80 px-3 py-1 text-xs font-semibold text-coral-900">
            <Mic className="h-3.5 w-3.5" aria-hidden />
            Flagship
          </span>
          <h2 className="mt-4 text-xl font-semibold text-navy-950">AI mock interview</h2>
          <p className="mt-2 flex-1 text-sm leading-6 text-slate-600">
            One-to-one session with follow-ups, voice optional, and a scored report saved to your history.
          </p>
          <ul className="mt-4 space-y-2 text-sm text-slate-700">
            <li className="flex gap-2">
              <Target className="mt-0.5 h-4 w-4 shrink-0 text-coral-600" aria-hidden />
              {hasSkills ? `Questions grounded in ${skillPreview.slice(0, 2).join(', ')}` : 'Role-specific questions only'}
            </li>
            <li className="flex gap-2">
              <History className="mt-0.5 h-4 w-4 shrink-0 text-coral-600" aria-hidden />
              Full transcript + rubric feedback
            </li>
          </ul>
          <div className="mt-6 flex flex-col gap-2">
            <Button onClick={() => navigate(mockInterviewPath(profile))}>Start AI interview</Button>
            <Button variant="outline" onClick={() => navigate('/candidate/practice/history')}>
              View progress & history
            </Button>
          </div>
        </Card>

        <Card className="practice-lane-card flex flex-col border-slate-200/80 p-6 lg:col-span-2">
          <div className="flex items-center gap-2">
            <Timer className="h-5 w-5 text-navy-900" aria-hidden />
            <h2 className="text-lg font-semibold text-navy-950">Timed drills</h2>
          </div>
          <p className="mt-1 text-sm text-slate-600">
            {!profile
              ? 'Loading drills for your skills…'
              : hasSkills
                ? 'Every skill gets its own AI-generated drill — coding, concepts, scenarios, or behavioral, whichever fits.'
                : 'Fast reps by interview type, generated fresh each time with a scoring rubric.'}
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2" aria-busy={!profile}>
            {!profile
              ? [0, 1].map((slot) => <Skeleton key={slot} className="h-40 rounded-xl" />)
              : null}
            {tiles.map((tile) => {
              const sessions = store.forSkill(tile.title.trim().slice(0, 60))
              const unfinished = sessions.filter((session) => isUnfinished(session))
              const saved = unfinished[0] ?? sessions[0] ?? null
              const inProgress = unfinished.length > 0
              const highlight = inProgress || tile.recommended
              const href =
                unfinished.length === 1
                  ? drillPath({
                      skill: tile.skill,
                      interviewType: tile.interviewType,
                      topic: unfinished[0].identity.topic,
                      difficulty: unfinished[0].identity.difficulty,
                      open: true,
                    })
                  : tile.href
              return (
                <div
                  key={tile.key}
                  className={`practice-drill-tile flex flex-col rounded-xl border p-4 transition hover:border-coral-200 hover:bg-white ${
                    tile.recommended ? 'border-coral-200 bg-orange-50/40' : 'border-slate-100 bg-slate-50/50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-semibold text-navy-950">{tile.title}</h3>
                    <Badge tone={highlight ? 'violet' : 'blue'}>
                      {inProgress ? 'Resume' : tile.recommended ? 'For you' : 'AI drill'}
                    </Badge>
                  </div>
                  {saved ? (
                    <p className="mt-1 text-[11px] font-medium uppercase tracking-wide text-coral-800">
                      {saved.identity.topic || saved.drill.category} · {DIFFICULTY_LABELS[saved.identity.difficulty]}
                    </p>
                  ) : null}
                  <p className="mt-2 flex-1 text-xs leading-5 text-slate-600 line-clamp-2">
                    {saved?.drill.summary || `Questions, format, and rubric generated for ${tile.title}.`}
                  </p>
                  <Button
                    className="mt-3"
                    size="sm"
                    fullWidth
                    variant={highlight ? 'primary' : 'outline'}
                    onClick={() => navigate(href)}
                  >
                    {inProgress ? (unfinished.length > 1 ? `Resume (${unfinished.length} open)` : 'Resume drill') : 'Start drill'}
                  </Button>
                </div>
              )
            })}
          </div>
          {skillCards.length > 0 ? (
            <p className="mt-3 text-xs text-slate-500">
              Showing drills for your skills. Add more skills on{' '}
              <Link to="/candidate/welcome" className="font-medium text-coral-800 underline underline-offset-2">
                your profile
              </Link>{' '}
              to unlock more.
            </p>
          ) : null}
        </Card>
      </FadeIn>

      <FadeIn className="mx-auto mt-8 max-w-5xl px-4 sm:px-6">
        <div className="practice-prep-nudge flex flex-col gap-3 rounded-2xl border border-emerald-100 bg-emerald-50/50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800">
              <BookOpen className="h-5 w-5" aria-hidden />
            </span>
            <div>
              <p className="text-sm font-medium text-navy-950">Not sure what to study?</p>
              <p className="text-sm text-slate-600">AI Prep builds a study roadmap from your role, skills and practice scores.</p>
            </div>
          </div>
          <Button variant="outline" onClick={() => navigate('/candidate/preparation')}>
            Open AI Prep
          </Button>
        </div>
      </FadeIn>

      <section className="mx-auto mt-10 max-w-5xl px-4 sm:px-6">
        <Button variant="ghost" onClick={() => navigate('/candidate/find')}>
          Prefer a human interviewer instead →
        </Button>
      </section>
    </div>
  )
}

function FadeIn({
  className,
  children,
  stagger,
}: {
  className?: string
  children?: ReactNode
  stagger?: boolean
}) {
  const cls = [className, stagger ? 'practice-stagger' : 'practice-fade-up'].filter(Boolean).join(' ')
  return <div className={cls}>{children}</div>
}

function AiFeedbackPanel({ feedback }: { feedback: PracticeAiFeedback }) {
  return (
    <div className="mt-3 rounded-lg border border-violet-100 bg-white p-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-violet-700">AI evaluation · {feedback.score}/10</p>
      <p className="mt-1 leading-6 text-slate-700">{feedback.summary}</p>
      {feedback.strengths.length ? <p className="mt-1 text-emerald-700">Strengths: {feedback.strengths.join(' · ')}</p> : null}
      {feedback.improvements.length ? <p className="mt-1 text-slate-700">Improve: {feedback.improvements.join(' · ')}</p> : null}
    </div>
  )
}

function PracticeSession({
  initial,
  store,
  onExit,
  onNewQuestions,
}: {
  initial: SavedPractice
  store: DrillSessionStore
  onExit: () => void
  onNewQuestions: () => void
}) {
  const navigate = useNavigate()
  const drill = initial.drill
  const identity = initial.identity
  const [started, setStarted] = useState(initial.started)
  const [done, setDone] = useState(initial.done)
  const [index, setIndex] = useState(initial.index)
  const [revealed, setRevealed] = useState(initial.revealed)
  const [notes, setNotes] = useState(initial.notes)
  const [checked, setChecked] = useState<string[]>(initial.checked)
  const [answers, setAnswers] = useState<Record<string, string>>(initial.answers)
  const [languages, setLanguages] = useState<Record<string, CodingLanguage>>(initial.languages)
  const [structured, setStructured] = useState<Record<string, Record<string, string>>>(initial.structured)
  const [recap, setRecap] = useState<SessionAnswer[]>(initial.recap)
  const [reviews, setReviews] = useState<Record<string, ReviewEntry>>(initial.reviews)
  const [feedback, setFeedback] = useState<Record<string, PracticeAiFeedback>>(initial.feedback)
  const [pending, setPending] = useState<Record<string, boolean>>({})
  const [aiErrors, setAiErrors] = useState<Record<string, string>>({})
  const [endsAt, setEndsAt] = useState<number | null>(initial.endsAt)
  const [remaining, setRemaining] = useState(() => (initial.endsAt ? secondsLeft(initial.endsAt) : drill.durationMin * 60))

  const finishingRef = useRef(false)
  const recapRef = useRef(recap)
  const answersRef = useRef(answers)
  recapRef.current = recap
  answersRef.current = answers

  const question = drill.questions[index] ?? drill.questions[0]
  const answerText = question ? (answers[question.id] ?? '') : ''
  const language = question ? (languages[question.id] ?? question.languages[0] ?? '') : ''
  const coverage = useMemo(
    () => (revealed && question ? coverageForAnswer(answerText, question.expectedPoints) : null),
    [answerText, question, revealed],
  )

  useEffect(() => {
    const payload: SavedPractice = {
      version: 3,
      identity,
      drill,
      started,
      done,
      index,
      revealed,
      notes,
      checked,
      answers,
      languages,
      structured,
      recap,
      reviews,
      feedback,
      endsAt,
      updatedAt: Date.now(),
    }
    store.write(payload)
  }, [drill, identity, store, started, done, index, revealed, notes, checked, answers, languages, structured, recap, reviews, feedback, endsAt])

  function finishSession() {
    if (finishingRef.current) return
    finishingRef.current = true
    const currentRecap = recapRef.current
    const currentAnswers = answersRef.current
    const completedIds = new Set(currentRecap.map((item) => item.questionId))
    const unsubmitted = drill.questions
      .filter((item) => !completedIds.has(item.id) && isAttemptedAnswer(item, currentAnswers[item.id] ?? ''))
      .map((item) => scoredAnswer(item, currentAnswers[item.id] ?? ''))
    setRecap([...currentRecap, ...unsubmitted])
    setDone(true)
  }

  function beginSession() {
    finishingRef.current = false
    setStarted(true)
    setDone(false)
    setIndex(0)
    setRevealed(false)
    setRecap([])
    setAnswers(emptyAnswers(drill))
    setLanguages(emptyLanguages(drill))
    setStructured({})
    setReviews({})
    setFeedback({})
    setAiErrors({})
    setChecked([])
    setNotes('')
    setEndsAt(Date.now() + drill.durationMin * 60_000)
    setRemaining(drill.durationMin * 60)
  }

  useEffect(() => {
    if (!started || done || !endsAt) return
    const tick = () => {
      const left = secondsLeft(endsAt)
      setRemaining(left)
      if (left <= 0) finishSession()
    }
    tick()
    const id = window.setInterval(tick, 250)
    return () => window.clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started, done, endsAt])

  async function reviewCode(item: PracticeQuestion, code: string, itemLanguage: CodingLanguage, executedSummary: string) {
    const cached = reviews[item.id]
    if (cached && cached.code === code) return cached.review
    setPending((current) => ({ ...current, [item.id]: true }))
    setAiErrors((current) => ({ ...current, [item.id]: '' }))
    const review = await requestCodeReview({
      question: item,
      languageLabel: languageLabel(drill.languages, itemLanguage),
      code,
      executedSummary,
    })
    setPending((current) => ({ ...current, [item.id]: false }))
    if (review) {
      setReviews((current) => ({ ...current, [item.id]: { code, review } }))
    } else {
      setAiErrors((current) => ({ ...current, [item.id]: 'AI review is unavailable right now. Your rubric coverage is shown below.' }))
    }
    return review
  }

  async function evaluateWritten(item: PracticeQuestion, text: string) {
    setPending((current) => ({ ...current, [item.id]: true }))
    setAiErrors((current) => ({ ...current, [item.id]: '' }))
    const result = await requestPracticeFeedback(
      {
        id: item.id,
        question: item.prompt,
        questionType: feedbackQuestionType(item.kind),
        topic: drill.skill,
        difficulty: item.difficulty,
        expectedFocus: item.expectedPoints.map((point) => point.label),
      },
      text,
    )
    setPending((current) => ({ ...current, [item.id]: false }))
    if (result) {
      setFeedback((current) => ({ ...current, [item.id]: result }))
    } else {
      setAiErrors((current) => ({ ...current, [item.id]: 'AI evaluation is unavailable right now. Your rubric coverage is shown below.' }))
    }
  }

  function submitCurrent() {
    if (!question || !isAttemptedAnswer(question, answerText)) return
    const next = scoredAnswer(question, answerText)
    setRecap((current) => [...current.filter((item) => item.questionId !== question.id), next])
    setRevealed(true)
    if (question.kind === 'coding') void reviewCode(question, answerText, language, '')
    else void evaluateWritten(question, answerText)
  }

  function goNext() {
    if (index >= drill.questions.length - 1) {
      finishSession()
      return
    }
    setIndex((value) => value + 1)
    setRevealed(false)
  }

  function skipCurrent() {
    if (!question) return
    setRecap((current) => current.filter((item) => item.questionId !== question.id))
    goNext()
  }

  const bookHumanPath = `/candidate/find?q=${encodeURIComponent(`${drill.skill} mock interview`)}`

  if (!started) {
    const coding = drillHasCoding(drill)
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <button type="button" className="text-sm font-medium text-coral-700" onClick={() => navigate('/candidate/practice')}>
          ← All drills
        </button>
        <PageHeader
          title={`${drill.skill} drill`}
          subtitle={`${drill.category} · ${DIFFICULTY_LABELS[drill.difficulty]} · ${drill.durationMin}-minute timed session · ${drill.questions.length} prompts${drill.topic ? ` · ${drill.topic}` : ''}`}
        />
        <Card className="mt-8 p-6">
          {drill.summary ? <p className="text-sm leading-6 text-slate-600">{drill.summary}</p> : null}
          {coding ? (
            <p className="mt-3 rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-950">
              Languages: {drill.languages.map((item) => item.label).join(', ')}. JavaScript and Python tests run in an isolated
              browser sandbox; every language can get an AI code review (read, not executed).
            </p>
          ) : null}
          <ul className="mt-4 space-y-2 text-sm text-slate-700">
            {drill.questions.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center gap-2">
                <Badge tone="slate">{KIND_LABELS[item.kind]}</Badge>
                {item.title}
              </li>
            ))}
          </ul>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button onClick={beginSession}>Start {drill.durationMin}-minute session</Button>
            <Button variant="outline" onClick={onExit}>
              Choose a different drill
            </Button>
          </div>
        </Card>
      </div>
    )
  }

  if (done) {
    const answered = recap.filter((item) => {
      const q = drill.questions.find((entry) => entry.id === item.questionId)
      return q ? isAttemptedAnswer(q, item.text) : Boolean(item.text.trim())
    })
    const coveredCount = recap.reduce((sum, item) => sum + item.covered.length, 0)
    const missedCount = recap.reduce((sum, item) => sum + item.missed.length, 0)
    const aiScores = drill.questions
      .map((item) => feedback[item.id]?.score ?? reviews[item.id]?.review.score)
      .filter((score): score is number => typeof score === 'number')
    const averageScore = aiScores.length ? Math.round((aiScores.reduce((a, b) => a + b, 0) / aiScores.length) * 10) / 10 : null

    return (
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <PageHeader
          title="Session recap"
          subtitle={`${drill.skill} · ${answered.length} of ${drill.questions.length} prompts answered`}
        />
        <Card className="mt-8 p-6">
          <dl className="grid gap-3 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-slate-500">Time left</dt>
              <dd className="font-semibold text-navy-950">{formatClock(remaining)}</dd>
            </div>
            <div>
              <dt className="text-slate-500">AI score</dt>
              <dd className="font-semibold text-violet-700">{averageScore != null ? `${averageScore}/10` : '—'}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Rubric points hit</dt>
              <dd className="font-semibold text-emerald-700">{coveredCount}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Still to cover</dt>
              <dd className="font-semibold text-navy-950">{missedCount}</dd>
            </div>
          </dl>
          <div className="mt-6 space-y-4">
            {drill.questions.map((item) => {
              const result = recap.find((entry) => entry.questionId === item.id)
              const attempted = result ? isAttemptedAnswer(item, result.text) : false
              const review = reviews[item.id]?.review
              return (
                <div key={item.id} className="rounded-lg border border-slate-200 p-4 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="slate">{KIND_LABELS[item.kind]}</Badge>
                    <h2 className="font-semibold text-navy-950">{item.title}</h2>
                  </div>
                  {attempted ? (
                    <p className={`mt-2 whitespace-pre-wrap text-slate-700 ${item.kind === 'coding' ? 'font-mono text-[12px]' : ''}`}>
                      {result?.text}
                    </p>
                  ) : (
                    <p className="mt-2 text-slate-500">Skipped</p>
                  )}
                  {attempted && feedback[item.id] ? <AiFeedbackPanel feedback={feedback[item.id]} /> : null}
                  {attempted && review ? (
                    <div className="mt-3">
                      <CodeReviewPanel review={review} />
                    </div>
                  ) : null}
                  {attempted && result?.covered.length ? (
                    <p className="mt-3 text-emerald-700">Covered: {result.covered.join(' · ')}</p>
                  ) : null}
                  {attempted && result?.missed.length ? (
                    <p className="mt-1 text-slate-600">Coach still wants: {result.missed.join(' · ')}</p>
                  ) : null}
                  {item.modelOutline ? (
                    <p className="mt-3 leading-6 text-slate-600">
                      <span className="font-medium text-navy-950">Strong answer: </span>
                      {item.modelOutline}
                    </p>
                  ) : null}
                </div>
              )
            })}
          </div>
          {notes.trim() ? (
            <div className="mt-6 rounded-lg bg-slate-50 p-4">
              <h3 className="text-sm font-semibold text-navy-950">Your notes</h3>
              <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{notes}</p>
            </div>
          ) : null}
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Button onClick={onNewQuestions}>Practice with new questions</Button>
            <Button variant="outline" onClick={beginSession}>
              Retry these questions
            </Button>
            <Button variant="outline" onClick={() => navigate(bookHumanPath)}>
              Book a human mock
            </Button>
            <Button variant="ghost" onClick={() => navigate('/candidate/practice')}>
              All drills
            </Button>
          </div>
        </Card>
      </div>
    )
  }

  if (!question) return null

  const canSubmit = isAttemptedAnswer(question, answerText)
  const currentFeedback = feedback[question.id]
  const currentReview = reviews[question.id]?.review ?? null
  const evaluating = Boolean(pending[question.id])
  const aiError = aiErrors[question.id] || null

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" className="text-sm font-medium text-coral-700" onClick={() => navigate('/candidate/practice')}>
          ← Exit drill
        </button>
        <div className="flex items-center gap-3">
          <Badge tone={remaining <= 60 ? 'violet' : 'navy'}>{formatClock(remaining)} left</Badge>
          <span className="text-sm text-slate-600">
            Question {index + 1} of {drill.questions.length}
          </span>
        </div>
      </div>
      <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-slate-200">
        <div
          className="h-full rounded-full bg-navy-900 transition-[width]"
          style={{ width: `${((index + (revealed ? 1 : 0)) / drill.questions.length) * 100}%` }}
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
        <Card className="p-5 sm:p-6">
          <p className="text-xs font-semibold uppercase tracking-wide text-coral-700">
            {drill.skill} · {KIND_LABELS[question.kind]} · {DIFFICULTY_LABELS[question.difficulty]}
          </p>
          <h1 className="mt-1 text-xl font-semibold text-navy-950">{question.title}</h1>
          <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-700">{question.prompt}</p>

          <div className="mt-5">
            <DrillAnswerWorkspace
              drill={drill}
              question={question}
              value={answerText}
              disabled={revealed}
              language={language}
              structured={structured[question.id] ?? {}}
              review={revealed ? null : currentReview}
              reviewing={!revealed && evaluating}
              reviewError={revealed ? null : aiError}
              onLanguageChange={(next) => setLanguages((current) => ({ ...current, [question.id]: next }))}
              onChange={(next) => setAnswers((current) => ({ ...current, [question.id]: next }))}
              onStructuredChange={(next) => setStructured((current) => ({ ...current, [question.id]: next }))}
              onRequestReview={(executedSummary) => void reviewCode(question, answerText, language, executedSummary)}
              onCtrlEnter={submitCurrent}
            />
          </div>

          {revealed && coverage ? (
            <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm">
              <h2 className="font-semibold text-navy-950">Coach debrief</h2>
              {evaluating ? (
                <p className="mt-2 inline-flex items-center gap-2 text-violet-700">
                  <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden />
                  {question.kind === 'coding' ? 'AI is reviewing your code…' : 'AI is evaluating your answer…'}
                </p>
              ) : null}
              {aiError ? <p className="mt-2 text-amber-800">{aiError}</p> : null}
              {currentFeedback ? <AiFeedbackPanel feedback={currentFeedback} /> : null}
              {currentReview ? (
                <div className="mt-3">
                  <CodeReviewPanel review={currentReview} />
                </div>
              ) : null}
              {coverage.covered.length ? (
                <p className="mt-3 text-emerald-700">Rubric points you hit: {coverage.covered.join(' · ')}</p>
              ) : (
                <p className="mt-3 text-slate-600">No rubric keywords detected — compare with the outline below.</p>
              )}
              {coverage.missed.length ? (
                <p className="mt-1 text-slate-700">Mention next time: {coverage.missed.join(' · ')}</p>
              ) : (
                <p className="mt-1 text-emerald-700">You covered the main rubric points.</p>
              )}
              {question.modelOutline ? (
                <p className="mt-3 leading-6 text-slate-700">
                  <span className="font-medium text-navy-950">Strong answer: </span>
                  {question.modelOutline}
                </p>
              ) : null}
              {question.followUp ? (
                <p className="mt-3 leading-6 text-slate-700">
                  <span className="font-medium text-navy-950">Follow-up: </span>
                  {question.followUp}
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="mt-6 flex flex-wrap gap-3">
            {!revealed ? (
              <Button onClick={submitCurrent} disabled={!canSubmit}>
                Submit answer
              </Button>
            ) : (
              <Button onClick={goNext}>{index >= drill.questions.length - 1 ? 'Finish session' : 'Next question'}</Button>
            )}
            {!revealed ? (
              <Button variant="outline" onClick={skipCurrent}>
                Skip
              </Button>
            ) : null}
            <Button variant="ghost" onClick={finishSession}>
              End session
            </Button>
          </div>
        </Card>

        <Card className="h-fit p-5">
          <h2 className="font-semibold text-navy-950">Notes</h2>
          <TextArea
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            className="mt-2 min-h-32"
            placeholder="Private scratch pad for this session."
          />
          {drill.checklist.length > 0 ? (
            <>
              <h3 className="mt-4 text-sm font-semibold text-navy-950">Checklist</h3>
              <ul className="mt-2 space-y-2 text-sm text-slate-700">
                {drill.checklist.map((item) => {
                  const on = checked.includes(item)
                  return (
                    <li key={item}>
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={() =>
                            setChecked((current) => (on ? current.filter((entry) => entry !== item) : [...current, item]))
                          }
                          className="h-4 w-4 rounded border-slate-300 text-navy-950 focus:ring-blue-600"
                        />
                        {item}
                      </label>
                    </li>
                  )
                })}
              </ul>
            </>
          ) : null}
          <h3 className="mt-4 text-sm font-semibold text-navy-950">Scored on</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600">
            {question.expectedPoints.map((point) => (
              <li key={point.label}>{point.label}</li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  )
}

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { DataUseConsent } from '../components/legal/DataUseConsent.tsx'
import { Button } from '../components/ui/Button.tsx'
import {
  Badge,
  Card,
  Chip,
  FieldLabel,
  PageHeader,
  SelectInput,
  TextInput,
} from '../components/ui/primitives.tsx'
import { Sparkles, Target, UserRound } from 'lucide-react'
import { SkillMultiInput } from '../components/ui/SkillMultiInput.tsx'
import { INTERVIEW_TYPES, SKILLS, TARGET_ROLES } from '../data/catalogs.ts'
import { useBodyScrollLock } from '../lib/bodyScrollLock.ts'
import { dedupeSkills, uniqueCandidateSkillWording } from '../matching/skills.ts'
import { isUuid } from '../lib/uuid.ts'
import { requestNextPracticeQuestion, requestPracticeFeedback } from '../practice/aiAssist.ts'
import {
  PRACTICE_ANSWER_MAX,
  PRACTICE_DIFFICULTIES,
  PRACTICE_QUESTION_COUNTS,
  INTERVIEWER_PERSONAS,
  averagePracticeScore,
  difficultyFromCandidateLevel,
  estimatedInterviewMinutes,
  formatPracticeDuration,
  getInterviewerPersona,
  getRecentAskedQuestions,
  isPracticeDifficulty,
  pickRandomFocusDimension,
  recordAskedQuestion,
  recordAskedQuestions,
  uniqueThemes,
  type PracticeAiFeedback,
  type PracticeAiQuestion,
  type PracticeDifficulty,
  type PracticeQuestionCount,
  type PracticeSetup,
  type PracticeTurn,
} from '../practice/aiModel.ts'
import { classifyPracticeTurnIntent } from '../practice/turnIntent.ts'
import {
  buildStructuredContext,
  type CandidateContext,
} from '../practice/contextEngine.ts'
import {
  clearPracticeSession,
  emptyPracticeSession,
  readPracticeSession,
  writePracticeSession,
  type SavedPracticeSession,
} from '../practice/session.ts'
import { microphoneFailureMessage, requestPracticeMicrophone } from '../practice/microphoneAccess.ts'
import { PracticeConversation } from '../components/practice/PracticeConversation.tsx'
import { VoiceClient, type VoiceState } from '../practice/voiceClient.ts'
import { resolveMatchingCandidateSkills } from '../matching/candidateSkills.ts'
import { getCandidatePreferencesIfPresent } from '../services/candidateProfile.ts'
import { getJobTarget } from '../services/jobTargets.ts'
import { getResumeProjects } from '../services/resumeSkills.ts'
import {
  failPracticeSession,
  fetchRecentPracticeQuestionTexts,
  savePracticeTurn,
  startPracticeSession,
} from '../services/practiceProgress.ts'
import { useSession } from '../state/session.tsx'

const UNAVAILABLE = 'AI interview is temporarily unavailable. Please try again.'

function difficultyLabel(value: PracticeDifficulty) {
  if (value === 'beginner') return 'Beginner'
  if (value === 'advanced') return 'Advanced'
  return 'Intermediate'
}

function JobPracticeContext({ setup }: { setup: PracticeSetup }) {
  const job = setup.jobContext
  if (!job) return null
  const title = job.jobTitle || 'Saved job'
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Practice for this job</p>
      <p className="mt-1 text-sm font-semibold text-navy-950">
        {title}
        {job.companyName ? ` · ${job.companyName}` : ''}
      </p>
            {job.skills.length > 0 ? <p className="mt-1 text-sm text-slate-600">{job.skills.join(', ')}</p> : null}
      <p className="mt-1 text-xs text-slate-500">Practice questions for this role. Not the company's real interview.</p>
    </div>
  )
}

export function AiPracticePage() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { account } = useSession()
  const [session, setSession] = useState<SavedPracticeSession>(() => readPracticeSession())
  const [skillDraft, setSkillDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [aiConsent, setAiConsent] = useState(false)
  const [persistError, setPersistError] = useState<string | null>(null)
  const [prefilled, setPrefilled] = useState(false)
  const [voiceState, setVoiceState] = useState<VoiceState>('idle')
  const [confirmEndOpen, setConfirmEndOpen] = useState(false)
  useBodyScrollLock(confirmEndOpen)
  const [resumePrompt, setResumePrompt] = useState(false)
  const [jobNotice, setJobNotice] = useState<string | null>(null)

  const submittingRef = useRef(false)
  const sessionRef = useRef(session)
  sessionRef.current = session

  const voiceClientRef = useRef<VoiceClient | null>(null)
  // Resume-identified projects (formatted) used to ground project questions.
  const resumeProjectsRef = useRef<string[]>([])

  useEffect(() => {
    writePracticeSession(session)
  }, [session])

  useEffect(() => {
    // Check if valid unfinished session exists on mount
    const saved = readPracticeSession()
    if (saved.savedSessionId && saved.phase === 'question' && saved.questions.length > 0) {
      setResumePrompt(true)
    }

    // Prefetch past question history into local avoidance memory
    void fetchRecentPracticeQuestionTexts().then((serverQuestions) => {
      if (serverQuestions.length > 0) {
        recordAskedQuestions(serverQuestions)
      }
    })
  }, [])

  useEffect(() => {
    const again = searchParams.get('again') === '1'
    const fresh = searchParams.get('fresh') === '1'
    const jobTargetId = searchParams.get('job') ?? ''
    if (!again && !fresh) return
    const next = emptyPracticeSession()
    const difficultyRaw = (searchParams.get('difficulty') ?? '').trim().toLowerCase()
    const roleFromUrl = (searchParams.get('role') ?? '').trim().slice(0, 80)
    const typeFromUrl = (searchParams.get('type') ?? '').trim().slice(0, 60)
    const skillsFromUrl = (searchParams.get('skills') ?? '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
    if (again || skillsFromUrl.length > 0 || roleFromUrl || typeFromUrl) {
      next.setup = {
        ...next.setup,
        targetRole: roleFromUrl || next.setup.targetRole,
        interviewType: typeFromUrl || next.setup.interviewType || 'Technical',
        difficulty: isPracticeDifficulty(difficultyRaw) ? difficultyRaw : next.setup.difficulty,
        skills: skillsFromUrl.length > 0 ? skillsFromUrl : next.setup.skills,
      }
    }
    if (isUuid(jobTargetId)) {
      next.setup = { ...next.setup, jobTargetId }
    }
    setSession(next)
    setError(null)
    setPersistError(null)
    setPrefilled(again || skillsFromUrl.length > 0 || Boolean(roleFromUrl))
    setResumePrompt(false)
    setSearchParams({}, { replace: true })
  }, [searchParams, setSearchParams])

  useEffect(() => {
    const id = session.setup.jobTargetId
    if (!id || session.setup.jobContext || session.phase !== 'setup') return
    let cancelled = false
    setJobNotice(null)
    void getJobTarget(id)
      .then((target) => {
        if (cancelled) return
        if (!target) {
          setJobNotice('That saved job is not available for this account. You can still start a general practice interview.')
          setSession((current) => ({
            ...current,
            setup: { ...current.setup, jobTargetId: undefined, jobContext: undefined },
          }))
          return
        }
        const jobContext = {
          companyName: target.companyName ?? '',
          jobTitle: target.jobTitle ?? '',
          description: target.description ?? '',
          skills: target.skills,
        }
        setSession((current) => {
          if (current.setup.jobTargetId !== id) return current
          const skills = dedupeSkills([...jobContext.skills, ...current.setup.skills])
          return {
            ...current,
            setup: {
              ...current.setup,
              jobContext,
              targetRole: jobContext.jobTitle || current.setup.targetRole,
              interviewType: current.setup.interviewType || 'Technical',
              skills: skills.length > 0 ? skills : current.setup.skills,
            },
          }
        })
      })
      .catch(() => {
        if (cancelled) return
        setJobNotice('That saved job could not be loaded. You can still start a general practice interview.')
        setSession((current) => ({
          ...current,
          setup: { ...current.setup, jobTargetId: undefined },
        }))
      })
    return () => {
      cancelled = true
    }
  }, [session.phase, session.setup.jobContext, session.setup.jobTargetId])

  useEffect(() => {
    if (prefilled || session.phase !== 'setup' || !account) return
    let cancelled = false
    void getCandidatePreferencesIfPresent()
      .then(async (preferences) => {
        const skills = await resolveMatchingCandidateSkills(preferences?.skills ?? [])
        if (cancelled) return
        setSession((current) => {
          if (current.phase !== 'setup' || current.questions.length > 0) return current
          const nextSkills = skills.length > 0 ? skills : preferences?.skills ?? []
          return {
            ...current,
            setup: {
              ...current.setup,
              targetRole: current.setup.targetRole || account.candidate.target_role || '',
              interviewType: current.setup.interviewType || preferences?.interview_type || 'Technical',
              skills: current.setup.skills.length > 0 ? current.setup.skills : nextSkills,
              difficulty:
                current.setup.difficulty !== 'intermediate' || !account.candidate.candidate_level
                  ? current.setup.difficulty
                  : difficultyFromCandidateLevel(account.candidate.candidate_level),
            },
          }
        })
        setPrefilled(true)
      })
      .catch(() => {
        if (!cancelled) setPrefilled(true)
      })
    return () => {
      cancelled = true
    }
  }, [account, prefilled, session.phase, session.questions.length])

  // Load resume-identified projects so the interviewer can ground project
  // questions to real resume projects only (never invented ones).
  useEffect(() => {
    if (!account) return
    let cancelled = false
    void getResumeProjects()
      .then((projects) => {
        if (cancelled) return
        resumeProjectsRef.current = projects.map((project) => {
          const tech = project.technologies.length > 0 ? ` [${project.technologies.join(', ')}]` : ''
          const desc = project.description ? ` — ${project.description}` : ''
          return `${project.name}${desc}${tech}`.slice(0, 160)
        })
      })
      .catch(() => {
        /* no resume projects yet */
      })
    return () => {
      cancelled = true
    }
  }, [account])

  // Cleanup voice client when unmounting or leaving question phase
  useEffect(() => {
    return () => {
      if (voiceClientRef.current) {
        voiceClientRef.current.close()
        voiceClientRef.current = null
      }
    }
  }, [])

  function getCandidateContext(): CandidateContext {
    return {
      role: account?.candidate.target_role || session.setup.targetRole || 'Software Engineer',
      level: account?.candidate.candidate_level || 'Mid-Level',
      skills: session.setup.skills,
      headline: account?.candidate.headline || undefined,
      bio: account?.candidate.bio || undefined,
      projects: resumeProjectsRef.current.length > 0 ? resumeProjectsRef.current : undefined,
    }
  }

  function updateSetup(patch: Partial<PracticeSetup>) {
    setSession((current) => ({ ...current, setup: { ...current.setup, ...patch } }))
  }

  function addSkills(values: string[]) {
    if (values.length === 0) return
    const next = uniqueCandidateSkillWording([...session.setup.skills, ...values])
    if (next.length === session.setup.skills.length) return
    updateSetup({ skills: next })
    setSkillDraft('')
  }

  function goToIntro(event: FormEvent) {
    event.preventDefault()
    if (!canStart) return
    setError(null)
    setSession({
      ...session,
      phase: 'intro',
      questions: [],
      index: 0,
      turns: [],
      currentAnswer: '',
      savedSessionId: null,
      startedAt: null,
    })
  }

  async function startInterview() {
    if (busy || submittingRef.current || !aiConsent) return
    submittingRef.current = true
    setBusy(true)
    setError(null)
    setPersistError(null)

    let micStream: MediaStream | null = null
    try {
      micStream = await requestPracticeMicrophone()
    } catch (caught) {
      submittingRef.current = false
      setBusy(false)
      setError(microphoneFailureMessage(caught))
      return
    }

    const persona = getInterviewerPersona(session.setup.interviewerId)
    const candContext = getCandidateContext()
    const recent = getRecentAskedQuestions()
    const focusDim = pickRandomFocusDimension()
    const seed = `${Date.now()}-${Math.random().toString(36).substring(2, 7)}`

    // Connect the live voice AND generate the first question at the same time so the
    // interview starts as fast as possible instead of waiting on them one after another.
    const client = createVoiceClient()
    voiceClientRef.current = client
    const connectPromise = client.start(session.setup, persona.voice, persona.name, micStream)

    let sessionId: string | null = null
    let handedOff = false
    try {
      const [startedSessionId, first] = await Promise.all([
        startPracticeSession(session.setup).catch(() => null),
        requestNextPracticeQuestion(session.setup, 1, [], {
          candidate: candContext,
          interviewerName: persona.name,
          excludeQuestions: recent,
          focusDimension: focusDim,
          sessionSeed: seed,
        }),
      ])
      sessionId = startedSessionId

      if (!first) {
        await connectPromise.catch(() => false)
        if (client === voiceClientRef.current) {
          client.close()
          voiceClientRef.current = null
        }
        micStream.getTracks().forEach((track) => track.stop())
        if (sessionId) await failPracticeSession(sessionId)
        setError(UNAVAILABLE)
        return
      }

      recordAskedQuestion(first.question)

      const startedAt = new Date().toISOString()
      setSession({
        version: 1,
        phase: 'question',
        setup: session.setup,
        questions: [first],
        index: 0,
        turns: [],
        currentAnswer: '',
        savedSessionId: sessionId,
        startedAt,
      })

      const started = await connectPromise
      handedOff = true
      if (started) {
        setError(null)
        await client.speakQuestion(first.question, persona.voice)
      }
    } catch (caught: unknown) {
      if (!handedOff) {
        if (client === voiceClientRef.current) {
          client.close()
          voiceClientRef.current = null
        }
        micStream.getTracks().forEach((track) => track.stop())
      }
      if (sessionId) await failPracticeSession(sessionId)
      setError(caught instanceof Error ? caught.message : UNAVAILABLE)
    } finally {
      submittingRef.current = false
      setBusy(false)
    }
  }

  async function resumeSession() {
    if (!aiConsent) return
    setResumePrompt(false)
    if (session.questions.length > 0) {
      recordAskedQuestions(session.questions.map((q) => q.question))
    }
    const currentQ = session.questions[session.index]
    if (currentQ) {
      await setupVoiceClient(currentQ)
    }
  }

  async function enableMicrophone() {
    setError(null)
    let stream: MediaStream
    try {
      stream = await requestPracticeMicrophone()
    } catch (caught) {
      setVoiceState('error')
      setError(microphoneFailureMessage(caught))
      return
    }
    const question = sessionRef.current.questions[sessionRef.current.index]
    if (!question) {
      stream.getTracks().forEach((track) => track.stop())
      return
    }
    await setupVoiceClient(question, stream)
  }

  function createVoiceClient(): VoiceClient {
    return new VoiceClient({
      onStateChange: (state) => {
        setVoiceState(state)
      },
      onCandidateTranscript: (transcript) => {
        setSession((current) => ({
          ...current,
          currentAnswer: transcript.slice(0, PRACTICE_ANSWER_MAX),
        }))
      },
      onError: (errMsg) => {
        setError(errMsg)
      },
      onTurnComplete: (transcript) => {
        const text = transcript.trim()
        if (!text || submittingRef.current) return
        const intent = classifyPracticeTurnIntent(text)
        if (intent !== 'answer' || text.length >= 8) {
          void handleTurnAnswer(text)
        }
      },
      onNoSpeechTimeout: () => {
        if (submittingRef.current) return
        void skipCurrentQuestion('no_speech')
      },
    })
  }

  async function setupVoiceClient(initialQuestion: PracticeAiQuestion, existingStream?: MediaStream | null) {
    if (voiceClientRef.current) {
      voiceClientRef.current.close()
    }

    const persona = getInterviewerPersona(sessionRef.current.setup.interviewerId)
    const client = createVoiceClient()

    voiceClientRef.current = client
    const started = await client.start(sessionRef.current.setup, persona.voice, persona.name, existingStream)
    if (started) {
      setError(null)
      await client.speakQuestion(initialQuestion.question, persona.voice)
    }
  }

  function skipFeedback(
    question: PracticeAiQuestion,
    reason: 'dont_know' | 'no_speech',
  ): PracticeAiFeedback {
    if (reason === 'no_speech') {
      return {
        score: 0,
        strengths: [],
        improvements: [
          'Even a short partial answer helps — interviewers prefer an attempt over silence.',
        ],
        missingPoints: question.expectedFocus.slice(0, 3),
        summary: 'No answer was given, so this question scores 0.',
        communicationObservations: ['Moved on after a long silence with no answer.'],
      }
    }
    return {
      score: 0,
      strengths: [],
      improvements: [
        'Next time, outline how you would approach finding the answer or what you do know nearby.',
      ],
      missingPoints: question.expectedFocus.slice(0, 3),
      summary: 'No technical answer was given, so this question scores 0.',
      communicationObservations: ['Candidate chose to skip or said they did not know.'],
    }
  }

  function buildPriorTurns(turns: PracticeTurn[]) {
    return turns.map((t) => ({
      question: t.question.question,
      topic: t.question.topic,
      answer: t.answer,
      score: t.feedback?.score ?? null,
      missingPoints: t.feedback?.missingPoints ?? [],
    }))
  }

  // Generate the next question grounded in the candidate's actual answers, skills, and projects.
  async function generateNextQuestion(turns: PracticeTurn[], nextIndex: number) {
    const curSession = sessionRef.current
    const candContext = getCandidateContext()
    const structured = buildStructuredContext(candContext, curSession.setup, turns)
    const persona = getInterviewerPersona(curSession.setup.interviewerId)
    const recent = [
      ...curSession.questions.map((q) => q.question),
      ...getRecentAskedQuestions(),
    ]
    const focusDim = pickRandomFocusDimension(curSession.questions.map((q) => q.topic))
    const seed = `${Date.now()}-${Math.random().toString(36).substring(2, 7)}`

    return requestNextPracticeQuestion(curSession.setup, nextIndex + 1, buildPriorTurns(turns), {
      candidate: candContext,
      structured,
      interviewerName: persona.name,
      excludeQuestions: recent,
      focusDimension: focusDim,
      sessionSeed: seed,
    })
  }

  function completeInterview(turns: PracticeTurn[]) {
    const curSession = sessionRef.current
    if (voiceClientRef.current) {
      voiceClientRef.current.close()
      voiceClientRef.current = null
    }
    setSession({
      ...curSession,
      phase: 'complete',
      turns,
      currentAnswer: '',
    })
    submittingRef.current = false
    setBusy(false)
  }

  async function commitNextQuestion(
    turns: PracticeTurn[],
    nextIndex: number,
    nextQuestion: PracticeAiQuestion,
    bridgeLine: string | null,
  ) {
    const curSession = sessionRef.current
    const persona = getInterviewerPersona(curSession.setup.interviewerId)
    recordAskedQuestion(nextQuestion.question)
    const nextQuestions = [...curSession.questions, nextQuestion]
    voiceClientRef.current?.resetTurnTranscript()

    setSession({
      ...curSession,
      phase: 'question',
      index: nextIndex,
      questions: nextQuestions,
      turns,
      currentAnswer: '',
    })

    submittingRef.current = false
    setBusy(false)

    if (voiceClientRef.current) {
      const spoken = bridgeLine ? `${bridgeLine} ${nextQuestion.question}` : nextQuestion.question
      await voiceClientRef.current.speakQuestion(spoken, persona.voice)
    }
  }

  // Used by skip / no-speech: the synthetic turn is already built, just move on.
  async function advanceAfterTurn(turns: PracticeTurn[], bridgeLine: string | null) {
    const curSession = sessionRef.current
    const nextIndex = curSession.index + 1
    if (nextIndex >= curSession.setup.questionCount) {
      completeInterview(turns)
      return
    }

    setVoiceState('thinking')
    const nextQuestion = await generateNextQuestion(turns, nextIndex)
    if (!nextQuestion) {
      submittingRef.current = false
      setBusy(false)
      setError(UNAVAILABLE)
      return
    }
    await commitNextQuestion(turns, nextIndex, nextQuestion, bridgeLine)
  }

  async function skipCurrentQuestion(reason: 'dont_know' | 'no_speech', spokenText?: string) {
    const curSession = sessionRef.current
    const question = curSession.questions[curSession.index]
    if (!question || busy || submittingRef.current) return

    voiceClientRef.current?.cancelSilenceTimer()
    voiceClientRef.current?.cancelNoSpeechTimer()
    submittingRef.current = true
    setBusy(true)
    setError(null)
    setPersistError(null)
    setVoiceState('thinking')

    const answer =
      spokenText?.trim() ||
      (reason === 'no_speech' ? '(No answer — moved on after silence)' : "I don't know")
    const feedback = skipFeedback(question, reason)
    const turn: PracticeTurn = { question, answer, feedback }
    const turns = [...curSession.turns.filter((item) => item.question.id !== question.id), turn]

    if (curSession.savedSessionId) {
      try {
        await savePracticeTurn(curSession.savedSessionId, curSession.index, turn)
      } catch (caught: unknown) {
        setPersistError(caught instanceof Error ? caught.message : 'Unable to save this answer.')
      }
    }

    const bridge =
      reason === 'dont_know'
        ? "That's alright. Let's move to the next question."
        : "No worries — we'll move to the next question."

    try {
      await advanceAfterTurn(turns, bridge)
    } catch (err: unknown) {
      submittingRef.current = false
      setBusy(false)
      setVoiceState('listening')
      setError(err instanceof Error ? err.message : UNAVAILABLE)
    }
  }

  async function handleTurnAnswer(answerText: string) {
    const curSession = sessionRef.current
    const question = curSession.questions[curSession.index]
    if (!question || busy || submittingRef.current) return
    const intent = classifyPracticeTurnIntent(answerText)
    if (intent === 'answer' && answerText.length < 8) return

    voiceClientRef.current?.cancelSilenceTimer()
    voiceClientRef.current?.cancelNoSpeechTimer()

    // Real conversation: "repeat the question" stays on the same turn.
    if (intent === 'repeat') {
      submittingRef.current = true
      setBusy(true)
      setError(null)
      const persona = getInterviewerPersona(curSession.setup.interviewerId)
      voiceClientRef.current?.resetTurnTranscript()
      setSession((current) => ({ ...current, currentAnswer: '' }))
      try {
        if (voiceClientRef.current) {
          await voiceClientRef.current.speakQuestion(
            `Of course. Here's the question again. ${question.question}`,
            persona.voice,
          )
        }
      } finally {
        submittingRef.current = false
        setBusy(false)
        setVoiceState('listening')
      }
      return
    }

    // "I don't know" / skip / pass — move on like a live interviewer.
    if (intent === 'skip') {
      await skipCurrentQuestion('dont_know', answerText)
      return
    }

    submittingRef.current = true
    setBusy(true)
    setError(null)
    setPersistError(null)
    setVoiceState('evaluating')

    const turnsWithout = curSession.turns.filter((item) => item.question.id !== question.id)
    const nextIndex = curSession.index + 1
    const willComplete = nextIndex >= curSession.setup.questionCount

    try {
      // Analyse the spoken answer AND prepare the follow-up at the same time, so the
      // interviewer reacts quickly like a real back-and-forth conversation.
      const provisionalTurns: PracticeTurn[] = [
        ...turnsWithout,
        { question, answer: answerText, feedback: null },
      ]
      const [feedback, nextQuestion] = await Promise.all([
        requestPracticeFeedback(question, answerText).catch(() => null),
        willComplete ? Promise.resolve(null) : generateNextQuestion(provisionalTurns, nextIndex),
      ])

      const turn: PracticeTurn = { question, answer: answerText, feedback }
      const turns = [...turnsWithout, turn]

      if (curSession.savedSessionId) {
        try {
          await savePracticeTurn(curSession.savedSessionId, curSession.index, turn)
        } catch (caught: unknown) {
          setPersistError(caught instanceof Error ? caught.message : 'Unable to save this answer.')
        }
      }

      if (willComplete) {
        completeInterview(turns)
        return
      }
      if (!nextQuestion) {
        submittingRef.current = false
        setBusy(false)
        setVoiceState('listening')
        setError(UNAVAILABLE)
        return
      }
      await commitNextQuestion(turns, nextIndex, nextQuestion, null)
    } catch (err: unknown) {
      submittingRef.current = false
      setBusy(false)
      setVoiceState('listening')
      setError(err instanceof Error ? err.message : UNAVAILABLE)
    }
  }

  function confirmEndInterview() {
    if (voiceClientRef.current) {
      voiceClientRef.current.close()
      voiceClientRef.current = null
    }
    setConfirmEndOpen(false)
    if (session.turns.length > 0) {
      setSession({ ...session, phase: 'complete' })
    } else {
      restartSetup()
    }
  }

  function restartSetup() {
    if (voiceClientRef.current) {
      voiceClientRef.current.close()
      voiceClientRef.current = null
    }
    clearPracticeSession()
    setSession(emptyPracticeSession())
    setError(null)
    setPersistError(null)
    setPrefilled(false)
    setResumePrompt(false)
  }

  const question = session.questions[session.index]
  const waitingForJob = Boolean(session.setup.jobTargetId && !session.setup.jobContext)
  const canStart =
    Boolean(session.setup.targetRole.trim()) &&
    session.setup.skills.length > 0 &&
    !waitingForJob
  const totalQuestions = session.setup.questionCount

  // Resumption prompt modal
  if (resumePrompt) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 sm:px-6">
        <Card className="p-6">
          <Badge tone="blue">Active Session Found</Badge>
          <h2 className="mt-3 text-lg font-semibold text-navy-950">Resume your AI Interview?</h2>
          <p className="mt-2 text-sm text-slate-600">
            You have an interview in progress for <strong>{session.setup.targetRole}</strong> with{' '}
            {session.turns.length} answer{session.turns.length === 1 ? '' : 's'} recorded.
          </p>
          <div className="mt-4">
            <DataUseConsent id="practice-resume-consent" checked={aiConsent} onChange={setAiConsent}>
              I agree to use my microphone and send this practice session for optional AI questions and feedback.{' '}
              <Link to="/privacy" className="underline">
                Privacy Policy
              </Link>
            </DataUseConsent>
          </div>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={restartSetup}>
              Start Fresh
            </Button>
            <Button onClick={() => void resumeSession()} disabled={!aiConsent}>
              Resume Interview
            </Button>
          </div>
        </Card>
      </div>
    )
  }

  // Phase: Complete (Final AI Practice Report)
  if (session.phase === 'complete') {
    const scored = session.turns.filter((turn) => turn.feedback)
    const average = averagePracticeScore(session.turns)
    const strengths = uniqueThemes(session.turns, 'strengths')
    const improvements = uniqueThemes(session.turns, 'improvements')
    const review = uniqueThemes(session.turns, 'missingPoints')
    const duration = formatPracticeDuration(session.startedAt)

    // Aggregate qualitative observations
    const techObs = Array.from(
      new Set(
        session.turns.flatMap((t) => t.feedback?.technicalObservations || []).filter(Boolean),
      ),
    ).slice(0, 5)

    const commObs = Array.from(
      new Set(
        session.turns.flatMap((t) => t.feedback?.communicationObservations || []).filter(Boolean),
      ),
    ).slice(0, 5)

    const interviewer = getInterviewerPersona(session.setup.interviewerId)

    return (
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <PageHeader
          title="AI Practice Report"
          subtitle="Comprehensive, context-aware summary of your AI interview. Grounded strictly in your spoken answers."
        />
        <Card className="mt-8 p-5 sm:p-6">
          <div className="rounded-xl border border-blue-100 bg-blue-50/50 p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-blue-800">
                  jobround.ai AI Practice Evaluation · Conducted by {interviewer.name}
                </p>
                <h2 className="mt-1 text-2xl font-bold text-navy-950 sm:text-3xl">
                  AI Practice Score:{' '}
                  <span className="text-coral-700">{average == null ? '—' : `${average} / 10`}</span>
                </h2>
              </div>
              <Badge tone="blue">Completed</Badge>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              Evaluated on technical knowledge, problem solving, role depth, and communication clarity. This is an
              AI practice score, not an official hiring or employability ranking.
            </p>
          </div>

          <dl className="mt-6 grid grid-cols-2 gap-4 border-b border-slate-100 pb-6 sm:grid-cols-5">
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Interviewer</dt>
              <dd className="mt-1 text-sm font-semibold text-navy-950">
                {interviewer.name} <span className="text-xs font-normal text-slate-500">({interviewer.voice})</span>
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Role</dt>
              <dd className="mt-1 text-sm font-semibold text-navy-950">{session.setup.targetRole}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Type</dt>
              <dd className="mt-1 text-sm font-semibold text-navy-950">{session.setup.interviewType}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Questions</dt>
              <dd className="mt-1 text-sm font-semibold text-navy-950">
                {scored.length} of {totalQuestions}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Duration</dt>
              <dd className="mt-1 text-sm font-semibold text-navy-950">{duration ?? '—'}</dd>
            </div>
          </dl>

          {techObs.length > 0 && <SummaryList title="Technical Observations" items={techObs} />}
          {commObs.length > 0 && <SummaryList title="Communication Observations" items={commObs} />}
          <SummaryList title="Observed Strengths" items={strengths} />
          <SummaryList title="Areas to Improve" items={improvements} />
          <SummaryList title="Topics to Practice" items={review} />

          {/* Question Breakdown */}
          <div className="mt-8 border-t border-slate-100 pt-6">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
              Question Summary & Evaluations
            </h3>
            <div className="mt-4 space-y-4">
              {session.turns.map((turn, idx) => (
                <div key={turn.question.id || idx} className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase text-coral-700">Question {idx + 1}</span>
                    {turn.feedback?.score != null && (
                      <span className="text-xs font-semibold text-navy-900">
                        Score: {turn.feedback.score} / 10
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-sm font-medium text-navy-950">{turn.question.question}</p>
                  <div className="mt-2 rounded bg-white p-2.5 text-xs text-slate-700 border border-slate-100">
                    <span className="font-semibold text-slate-500">Your response: </span>
                    {turn.answer || '(No response recorded)'}
                  </div>
                  {turn.feedback?.summary && (
                    <p className="mt-2 text-xs leading-relaxed text-slate-600">{turn.feedback.summary}</p>
                  )}
                </div>
              ))}
            </div>
          </div>

          {persistError ? <p className="mt-4 text-sm text-red-700">{persistError}</p> : null}

          <div className="mt-8 flex flex-col gap-3 border-t border-slate-100 pt-6 sm:flex-row sm:flex-wrap">
            <Button onClick={restartSetup}>Practice Again</Button>
            <Link to="/candidate/practice/history">
              <Button variant="outline">View Practice History</Button>
            </Link>
            {session.savedSessionId ? (
              <Link to={`/candidate/practice/history/${session.savedSessionId}`}>
                <Button variant="outline">View Saved Session</Button>
              </Link>
            ) : null}
            <Button variant="ghost" onClick={() => navigate('/')}>
              Dashboard
            </Button>
          </div>
        </Card>
      </div>
    )
  }

  // Phase: Intro
  if (session.phase === 'intro') {
    const minutes = estimatedInterviewMinutes(session.setup.questionCount)
    const interviewer = getInterviewerPersona(session.setup.interviewerId)
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <button
          type="button"
          className="text-sm font-medium text-coral-700"
          onClick={() => setSession({ ...session, phase: 'setup' })}
        >
          ← Back to setup
        </button>
        <PageHeader
          title="You're about to start a one-to-one AI interview"
          subtitle="One interviewer. Your role and skills. Answer out loud like a real call."
        />
        {session.setup.jobContext ? (
          <div className="mt-6">
            <JobPracticeContext setup={session.setup} />
          </div>
        ) : null}
        <Card className="mt-8 space-y-4 p-5 sm:p-6">
          {/* Selected Interviewer Banner */}
          <div className="flex items-center gap-3.5 rounded-xl border border-blue-200 bg-blue-50/70 p-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-600 font-bold text-white shadow-sm">
              {interviewer.name[0]}
            </div>
            <div className="flex-1">
              <div className="flex items-center gap-2">
                <h3 className="text-base font-semibold text-navy-950">{interviewer.name}</h3>
                <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-medium text-blue-800">
                  Voice: {interviewer.voice}
                </span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                  {interviewer.gender}
                </span>
              </div>
              <p className="text-xs font-medium text-coral-700">{interviewer.title}</p>
              <p className="mt-0.5 text-xs text-slate-600">{interviewer.style}</p>
            </div>
          </div>

          <dl className="grid gap-4 sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Role</dt>
              <dd className="mt-1 text-sm font-medium text-navy-950">{session.setup.targetRole}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Interview type</dt>
              <dd className="mt-1 text-sm font-medium text-navy-950">{session.setup.interviewType}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Difficulty</dt>
              <dd className="mt-1 text-sm font-medium text-navy-950">{difficultyLabel(session.setup.difficulty)}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Questions</dt>
              <dd className="mt-1 text-sm font-medium text-navy-950">
                {session.setup.questionCount} · about {minutes} min
              </dd>
            </div>
          </dl>
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Topics</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {session.setup.skills.map((skill) => (
                <Badge key={skill}>{skill}</Badge>
              ))}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <h3 className="text-sm font-semibold text-navy-950">Voice Interview Guidelines</h3>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-xs text-slate-600">
              <li>
                This is a one-to-one call with <strong>{interviewer.name}</strong>. They ask about{' '}
                {session.setup.targetRole || 'your role'}
                {session.setup.skills.length > 0 ? ` and ${session.setup.skills.slice(0, 3).join(', ')}` : ''}.
              </li>
              <li>Questions are spoken, not shown as a quiz. Listen, then answer out loud when it is your turn.</li>
              <li>A short pause to think is fine. When you finish, the interviewer continues to the next question.</li>
            </ul>
          </div>

          <DataUseConsent id="practice-start-consent" checked={aiConsent} onChange={setAiConsent}>
            I agree to use my microphone and send my answers for optional AI questions and feedback. This is not a
            recording of a live interview with a person.{' '}
            <Link to="/privacy" className="underline">
              Privacy Policy
            </Link>
          </DataUseConsent>

          {error ? <p className="text-sm text-red-700">{error}</p> : null}

          <div className="flex flex-col gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={() => setSession({ ...session, phase: 'setup' })} disabled={busy}>
              Edit setup
            </Button>
            <Button onClick={() => void startInterview()} disabled={busy || !aiConsent}>
              {busy ? 'Connecting AI Interviewer…' : 'Start Interview'}
            </Button>
          </div>
        </Card>
      </div>
    )
  }

  if (session.phase === 'question' && question) {
    const interviewer = getInterviewerPersona(session.setup.interviewerId)

    return (
      <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
        {session.setup.jobContext ? <JobPracticeContext setup={session.setup} /> : null}
        <PracticeConversation
          interviewerName={interviewer.name}
          interviewerTitle={interviewer.title}
          targetRole={session.setup.targetRole}
          skills={session.setup.skills}
          questionNumber={session.index + 1}
          totalQuestions={totalQuestions}
          currentQuestion={question.question}
          currentAnswer={session.currentAnswer}
          voiceState={voiceState}
          micMuted={false}
          busy={busy}
          error={error}
          persistError={persistError}
          answerMax={PRACTICE_ANSWER_MAX}
          onAnswerChange={(value) => {
            setSession((current) => ({ ...current, currentAnswer: value }))
            voiceClientRef.current?.setAccumulatedTranscript(value)
          }}
          onLeave={() => setConfirmEndOpen(true)}
          onEnableMicrophone={() => void enableMicrophone()}
        />

        {/* End Interview Confirmation Modal */}
        {confirmEndOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
            <Card className="max-w-md p-6 shadow-xl">
              <h3 className="text-base font-semibold text-navy-950">End AI Interview Early?</h3>
              <p className="mt-2 text-sm text-slate-600">
                Are you sure you want to end this interview? All answers and evaluations recorded up to this point
                will be preserved in your AI Practice Report and History.
              </p>
              <div className="mt-6 flex justify-end gap-3">
                <Button variant="outline" onClick={() => setConfirmEndOpen(false)}>
                  Continue Interview
                </Button>
                <Button variant="danger" onClick={confirmEndInterview}>
                  End Now
                </Button>
              </div>
            </Card>
          </div>
        )}
      </div>
    )
  }

  // Phase: Setup (Initial screen)
  return (
    <div className="practice-mock-setup relative isolate mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <div
        className="pointer-events-none absolute inset-x-4 top-0 -z-10 h-44 rounded-3xl bg-gradient-to-r from-coral-100/80 via-violet-100/60 to-orange-100/50 blur-sm practice-mock-hero-glow"
        aria-hidden
      />
      <button
        type="button"
        className="text-sm font-medium text-coral-700 practice-fade-up"
        onClick={() => navigate('/candidate/practice')}
      >
        ← All practice
      </button>
      <div className="practice-fade-up mt-6 rounded-2xl border border-coral-100/90 bg-white/90 px-5 py-4 shadow-sm backdrop-blur-sm">
        <p className="text-xs font-semibold uppercase tracking-wide text-coral-800">Live mock</p>
        <h1 className="mt-1 text-2xl font-semibold text-navy-950 sm:text-3xl">AI interview setup</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Set the role and skills this one-to-one interview will cover. The AI interviewer asks about that role only.
        </p>
        <p className="mt-2 text-xs text-slate-500">
          Want a study plan first?{' '}
          <Link to="/candidate/preparation" className="font-medium text-emerald-800 underline decoration-emerald-200">
            Open AI Prep
          </Link>
          .
        </p>
      </div>
      {waitingForJob ? <p className="mt-4 text-sm text-slate-600">Loading saved job...</p> : null}
      {jobNotice ? <p className="mt-4 text-sm text-slate-600">{jobNotice}</p> : null}
      {session.setup.jobContext ? (
        <div className="mt-4">
          <JobPracticeContext setup={session.setup} />
        </div>
      ) : null}
      <div className="mt-6 rounded-xl border border-blue-100 bg-blue-50/70 px-4 py-3 text-sm text-slate-700 sm:flex sm:items-center sm:justify-between sm:gap-4">
        <p>
          Want questions based on your resume?{' '}
          <span className="text-slate-600">Upload it first so skills and projects stay grounded in your experience.</span>
        </p>
        <Link
          to="/candidate/resume-skills"
          className="mt-2 inline-block shrink-0 font-medium text-coral-700 hover:text-coral-600 sm:mt-0"
        >
          Build skills from resume →
        </Link>
      </div>
      <form
        className="practice-setup-stagger mt-5 space-y-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8"
        onSubmit={goToIntro}
      >
        <fieldset className="practice-setup-card space-y-4 rounded-xl border border-slate-100 bg-gradient-to-br from-slate-50/80 to-white p-4 transition hover:border-coral-100 sm:p-5">
          <legend className="flex items-center gap-2 px-1 text-sm font-semibold text-navy-950">
            <Target className="h-4 w-4 text-coral-600" aria-hidden />
            What this interview is for
          </legend>
          <p className="text-xs text-slate-500">
            The AI interviews you for this role and asks about the skills you list — grounded in your answers, projects, and experience.
          </p>
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <FieldLabel htmlFor="practice-role">Role they are hiring for</FieldLabel>
              <TextInput
                id="practice-role"
                required
                list="practice-role-options"
                value={session.setup.targetRole}
                onChange={(event) => updateSetup({ targetRole: event.target.value })}
                placeholder="Software Engineer, ML Engineer, Backend Engineer…"
                className="text-base"
              />
              <datalist id="practice-role-options">
                {TARGET_ROLES.map((role) => (
                  <option key={role} value={role} />
                ))}
              </datalist>
            </div>
            <div className="sm:col-span-2">
              <FieldLabel htmlFor="practice-type">Interview type</FieldLabel>
              <TextInput
                id="practice-type"
                list="practice-type-options"
                value={session.setup.interviewType}
                placeholder="Any / not sure yet, or type your own"
                onChange={(event) => updateSetup({ interviewType: event.target.value })}
              />
              <datalist id="practice-type-options">
                {INTERVIEW_TYPES.map((type) => (
                  <option key={type} value={type} />
                ))}
              </datalist>
            </div>
            <div>
              <FieldLabel htmlFor="practice-difficulty">Difficulty</FieldLabel>
              <SelectInput
                id="practice-difficulty"
                value={session.setup.difficulty}
                onChange={(event) =>
                  updateSetup({ difficulty: event.target.value as PracticeDifficulty })
                }
              >
                {PRACTICE_DIFFICULTIES.map((item) => (
                  <option key={item} value={item}>
                    {difficultyLabel(item)}
                  </option>
                ))}
              </SelectInput>
            </div>
            <div>
              <FieldLabel htmlFor="practice-count">Questions</FieldLabel>
              <SelectInput
                id="practice-count"
                value={String(session.setup.questionCount)}
                onChange={(event) =>
                  updateSetup({
                    questionCount: Number(event.target.value) as PracticeQuestionCount,
                  })
                }
              >
                {PRACTICE_QUESTION_COUNTS.map((count) => (
                  <option key={count} value={count}>
                    {count} questions · about {estimatedInterviewMinutes(count)} min
                  </option>
                ))}
              </SelectInput>
            </div>
          </div>
        </fieldset>

        <fieldset className="practice-setup-card space-y-3 rounded-xl border border-slate-100 bg-gradient-to-br from-slate-50/80 to-white p-4 transition hover:border-violet-100 sm:p-5">
          <legend className="flex items-center gap-2 px-1 text-sm font-semibold text-navy-950">
            <Sparkles className="h-4 w-4 text-violet-600" aria-hidden />
            Skills they will ask about
          </legend>
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-slate-500">
              Add several at once — type with commas or pick from the list.
            </p>
            {session.setup.skills.length > 0 ? (
              <span className="shrink-0 rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-semibold text-violet-800">
                {session.setup.skills.length} selected
              </span>
            ) : null}
          </div>
          <SkillMultiInput
            id="practice-skills"
            value={skillDraft}
            onChange={setSkillDraft}
            selected={session.setup.skills}
            onAdd={addSkills}
            placeholder="Python, SQL, System Design"
          />
          <div>
            <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-slate-400">
              Popular — tap to add
            </p>
            <div className="flex flex-wrap gap-2">
              {SKILLS.filter((skill) => !session.setup.skills.includes(skill))
                .slice(0, 10)
                .map((skill) => (
                  <button
                    key={skill}
                    type="button"
                    onClick={() => addSkills([skill])}
                    className="rounded-full border border-dashed border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-600 transition hover:-translate-y-0.5 hover:border-violet-400 hover:text-violet-700"
                  >
                    + {skill}
                  </button>
                ))}
            </div>
          </div>
          <div className="practice-chip-stagger flex flex-wrap gap-2">
            {session.setup.skills.length === 0 ? (
              <p className="text-sm text-slate-500">Add at least one skill for the interviewer to ask about.</p>
            ) : (
              session.setup.skills.map((skill) => (
                <Chip
                  key={skill}
                  active
                  onClick={() =>
                    updateSetup({
                      skills: session.setup.skills.filter((item) => item !== skill),
                    })
                  }
                >
                  {skill} ×
                </Chip>
              ))
            )}
          </div>
        </fieldset>

        <fieldset className="practice-setup-card space-y-3 rounded-xl border border-slate-100 bg-gradient-to-br from-slate-50/80 to-white p-4 transition hover:border-coral-100 sm:p-5">
          <legend className="flex items-center gap-2 px-1 text-sm font-semibold text-navy-950">
            <UserRound className="h-4 w-4 text-coral-600" aria-hidden />
            Your interviewer
          </legend>
          <p className="mb-1 text-xs text-slate-500">
            One interviewer joins this call. Pick the voice and style you want.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {INTERVIEWER_PERSONAS.map((persona) => {
              const selected = (session.setup.interviewerId || 'john') === persona.id
              return (
                <button
                  key={persona.id}
                  type="button"
                  onClick={() => updateSetup({ interviewerId: persona.id })}
                  className={`flex flex-col rounded-xl border p-3.5 text-left transition-all ${
                    selected
                      ? 'border-coral-600 bg-coral-50/70 ring-2 ring-coral-600/20'
                      : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-navy-950">{persona.name}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        selected ? 'bg-navy-950 text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {persona.voice}
                    </span>
                  </div>
                  <span className="mt-0.5 text-xs font-medium text-coral-700">{persona.title}</span>
                  <p className="mt-1 text-xs leading-normal text-slate-600">{persona.style}</p>
                </button>
              )
            })}
          </div>
        </fieldset>

        {(session.setup.targetRole.trim() || session.setup.skills.length > 0) && (
          <div className="rounded-xl border border-violet-100 bg-violet-50/60 px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-violet-700">Interview brief</p>
            <p className="mt-1 text-sm text-navy-950">
              {getInterviewerPersona(session.setup.interviewerId).name} will run a one-to-one{' '}
              {session.setup.interviewType || 'practice'} interview
              {session.setup.targetRole.trim() ? (
                <>
                  {' '}
                  for <span className="font-semibold">{session.setup.targetRole.trim()}</span>
                </>
              ) : null}
              {session.setup.skills.length > 0 ? (
                <>
                  , focused on {session.setup.skills.join(', ')}.
                </>
              ) : (
                '.'
              )}
            </p>
          </div>
        )}

        {error ? <p className="text-sm text-red-700">{error}</p> : null}

        <div className="flex flex-col gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:justify-end">
          <Link to="/candidate/practice">
            <Button variant="outline">Cancel</Button>
          </Link>
          <Button type="submit" disabled={!canStart}>
            Continue to interview
          </Button>
        </div>
      </form>
    </div>
  )
}

function SummaryList({
  title,
  items,
  compact,
}: {
  title: string
  items: string[]
  compact?: boolean
}) {
  if (items.length === 0)
    return compact ? null : <p className="mt-5 text-sm text-slate-600">{title}: none from this session.</p>
  return (
    <div className={compact ? 'mt-3' : 'mt-5'}>
      <h2 className="text-sm font-semibold text-navy-950">{title}</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  )
}

import { isPracticeDifficulty, type PracticeDifficulty } from '../practice/aiModel.ts'

export const PREPARATION_AI_FUNCTION = 'assist-matching'
export const PREPARATION_AI_MODE = 'prepare'
export const PREPARATION_TOPIC_MODE = 'prepare_topic'
export const PREPARATION_TIMEOUT_MS = 55_000
export const PREPARATION_TOPIC_TIMEOUT_MS = 50_000
export const PREPARATION_RESUME_MAX = 8_000
export const PREPARATION_PRIORITIES = ['high', 'medium', 'low'] as const
export const PREPARATION_QUESTION_COUNTS = [3, 5, 8] as const
export const PREPARATION_SOURCES = ['skill', 'role', 'round'] as const
export const PREPARATION_ALIGNMENTS = ['aligned', 'partial', 'unrelated'] as const

export type PreparationPriority = (typeof PREPARATION_PRIORITIES)[number]
export type PreparationSource = (typeof PREPARATION_SOURCES)[number]
export type PreparationAlignmentStatus = (typeof PREPARATION_ALIGNMENTS)[number]

export const PREPARATION_BANNED =
  /\b(guaranteed|job-ready|hiring probability|employability|will get (you )?hired|definitely be asked|resume is ready|recruiter score)\b/i

/** Mirrors PROFICIENCY_CLAIM in supabase/functions/assist-matching/preparePlan.ts. */
export const PREPARATION_PROFICIENCY_CLAIM =
  /\byou(?:'re| are) (?:already )?(?:an? )?(?:expert|proficient|highly skilled|advanced|seasoned)\b|\byour (?:strong|deep|extensive|solid|proven|advanced|expert) (?:experience|knowledge|expertise|background|command|skills?)\b|\byou(?:'ve| have) (?:already )?mastered\b|\bas an expert\b/i

export type PreparationInput = {
  targetRole: string
  experienceLevel: string
  skills: string[]
  interviewType: string
  resumeText: string
}

export type PreparationSubtopic = {
  name: string
  objective: string
  minutes: number
  kind: 'learn' | 'practice'
}

export type PreparationTopic = {
  topic: string
  source: PreparationSource
  priority: PreparationPriority
  why: string
  overview: string
  estimatedMinutes: number
  performanceNote: string
  subtopics: PreparationSubtopic[]
}

export type PreparationFocusArea = {
  area: string
  why: string
  sampleQuestion: string
  topic: string
  source: 'plan' | 'performance'
}

export type PreparationPracticeRecommendation = {
  topic: string
  questionCount: 3 | 5 | 8
  difficulty: PracticeDifficulty
  reason: string
}

export type PreparationResult = {
  profileSummary: string
  alignment: { status: PreparationAlignmentStatus; note: string }
  topics: PreparationTopic[]
  uncoveredSkills: string[]
  focusAreas: PreparationFocusArea[]
  practiceRecommendations: PreparationPracticeRecommendation[]
}

export type PreparationResource = { title: string; url: string; kind: string; host: string }

export type PreparationTopicDetail = {
  topic: string
  overview: string
  subtopics: Array<{ name: string; explanation: string; example: string; pitfalls: string[]; checkQuestion: string }>
  keyTakeaways: string[]
  resources: PreparationResource[]
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function readTrimmed(value: unknown, max: number) {
  if (typeof value !== 'string') return ''
  return value.trim().slice(0, max)
}

function readSafe(value: unknown, max: number) {
  const text = readTrimmed(value, max)
  return PREPARATION_BANNED.test(text) || PREPARATION_PROFICIENCY_CLAIM.test(text) ? '' : text
}

function arrayOf(value: unknown) {
  return Array.isArray(value) ? value : []
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[]): T | null {
  const text = readTrimmed(value, 24).toLowerCase()
  return (allowed as readonly string[]).includes(text) ? (text as T) : null
}

function uniqueStrings(values: unknown, maxItems: number, maxLen: number, minLen = 1) {
  const result: string[] = []
  for (const item of arrayOf(values)) {
    const text = readSafe(item, maxLen)
    if (text.length < minLen) continue
    if (result.some((existing) => existing.toLowerCase() === text.toLowerCase())) continue
    result.push(text)
    if (result.length >= maxItems) break
  }
  return result
}

export function topicKey(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9+#.]+/g, ' ').replace(/\s+/g, ' ').trim()
}

/** Same topic, or one is a whole-word part of the other ("SQL" ~ "SQL joins", not "Java" ~ "JavaScript"). */
export function topicsRelate(a: string, b: string) {
  const left = topicKey(a)
  const right = topicKey(b)
  if (!left || !right) return false
  if (left === right) return true
  const [short, long] = left.length <= right.length ? [left, right] : [right, left]
  return short.length >= 2 && ` ${long} `.includes(` ${short} `)
}

export function preparationInputHash(input: PreparationInput) {
  return JSON.stringify({
    targetRole: input.targetRole.trim().toLowerCase(),
    experienceLevel: input.experienceLevel.trim().toLowerCase(),
    skills: input.skills.map((item) => item.trim().toLowerCase()).filter(Boolean).slice(0, 12),
    interviewType: input.interviewType.trim().toLowerCase(),
    resumeText: input.resumeText.trim().slice(0, PREPARATION_RESUME_MAX).toLowerCase(),
  })
}

/** Identifies a saved plan without the background text, which is never persisted. */
export function preparationPlanHash(input: PreparationInput) {
  return preparationInputHash({ ...input, resumeText: '' })
}

export function canGeneratePreparation(input: PreparationInput) {
  return Boolean(input.targetRole.trim() || input.skills.length > 0 || input.resumeText.trim().length >= 40)
}

/** Background text is optional; only sharing it needs consent. Mirrors the server's prepareConsentError. */
export function backgroundConsentRequired(input: PreparationInput) {
  return input.resumeText.trim().length > 0
}

export type PreparationBlocker = 'needs_consent' | 'needs_input' | null

export function preparationBlocker(input: PreparationInput, backgroundConsent: boolean): PreparationBlocker {
  if (backgroundConsentRequired(input) && !backgroundConsent) return 'needs_consent'
  if (!canGeneratePreparation(input)) return 'needs_input'
  return null
}

/** What is sent to AI. Background text is included only with consent. */
export function preparationRequestInput(input: PreparationInput, backgroundConsent: boolean) {
  const share = backgroundConsent && backgroundConsentRequired(input)
  return {
    targetRole: input.targetRole.trim().slice(0, 80),
    experienceLevel: input.experienceLevel.trim().slice(0, 40),
    skills: input.skills.map((skill) => skill.trim()).filter(Boolean).slice(0, 12),
    interviewType: input.interviewType.trim().slice(0, 60),
    resumeText: share ? input.resumeText.trim().slice(0, PREPARATION_RESUME_MAX) : '',
    backgroundConsent: share,
  }
}

function parseTopic(value: unknown): PreparationTopic | null {
  const row = asRecord(value)
  if (!row) return null
  const topic = readSafe(row.topic, 60)
  const why = readSafe(row.why, 240)
  if (topic.length < 2 || why.length < 10) return null
  const subtopics: PreparationSubtopic[] = []
  for (const item of arrayOf(row.subtopics)) {
    const sub = asRecord(item)
    const name = readSafe(sub?.name, 80)
    const objective = readSafe(sub?.objective, 200)
    const minutes = typeof sub?.minutes === 'number' && Number.isFinite(sub.minutes) ? Math.min(120, Math.max(5, Math.round(sub.minutes))) : 0
    if (name.length < 2 || objective.length < 8 || minutes === 0) continue
    if (subtopics.some((existing) => topicKey(existing.name) === topicKey(name))) continue
    subtopics.push({ name, objective, minutes, kind: sub?.kind === 'practice' ? 'practice' : 'learn' })
    if (subtopics.length >= 6) break
  }
  if (subtopics.length === 0) return null
  return {
    topic,
    source: oneOf(row.source, PREPARATION_SOURCES) ?? 'role',
    priority: oneOf(row.priority, PREPARATION_PRIORITIES) ?? 'medium',
    why,
    overview: readSafe(row.overview, 400),
    estimatedMinutes: subtopics.reduce((sum, sub) => sum + sub.minutes, 0),
    performanceNote: readSafe(row.performance_note ?? row.performanceNote, 240),
    subtopics,
  }
}

export function parsePreparationResult(value: unknown): PreparationResult | null {
  const row = asRecord(value)
  if (!row) return null
  const profileSummary = readSafe(row.profile_summary ?? row.profileSummary, 320)
  if (profileSummary.length < 20) return null

  const topics: PreparationTopic[] = []
  for (const item of arrayOf(row.topics)) {
    const topic = parseTopic(item)
    if (!topic || topics.some((existing) => topicKey(existing.topic) === topicKey(topic.topic))) continue
    topics.push(topic)
    if (topics.length >= 8) break
  }
  if (topics.length === 0) return null

  const alignmentRow = asRecord(row.alignment) ?? {}
  const status = oneOf(alignmentRow.status, PREPARATION_ALIGNMENTS) ?? 'aligned'

  const focusAreas: PreparationFocusArea[] = []
  for (const item of arrayOf(row.focus_areas ?? row.focusAreas)) {
    const area = asRecord(item)
    const name = readSafe(area?.area, 80)
    if (!area || name.length < 2 || focusAreas.some((existing) => topicKey(existing.area) === topicKey(name))) continue
    const question = readSafe(area.sample_question ?? area.sampleQuestion, 200)
    focusAreas.push({
      area: name,
      why: readSafe(area.why, 220),
      sampleQuestion: question.endsWith('?') ? question : '',
      topic: readTrimmed(area.topic, 60),
      source: area.source === 'performance' ? 'performance' : 'plan',
    })
    if (focusAreas.length >= 6) break
  }

  const practiceRecommendations: PreparationPracticeRecommendation[] = []
  for (const item of arrayOf(row.practice_recommendations ?? row.practiceRecommendations)) {
    const practice = asRecord(item)
    if (!practice) continue
    const topic = readSafe(practice.topic, 60)
    const difficulty = readTrimmed(practice.difficulty, 20).toLowerCase()
    const count = practice.question_count ?? practice.questionCount
    if (!topic || !isPracticeDifficulty(difficulty) || !PREPARATION_QUESTION_COUNTS.includes(count as 3 | 5 | 8)) continue
    if (practiceRecommendations.some((existing) => topicKey(existing.topic) === topicKey(topic))) continue
    practiceRecommendations.push({ topic, questionCount: count as 3 | 5 | 8, difficulty, reason: readSafe(practice.reason, 200) })
    if (practiceRecommendations.length >= 6) break
  }

  return {
    profileSummary,
    alignment: { status, note: status === 'aligned' ? '' : readSafe(alignmentRow.note, 280) },
    topics,
    uncoveredSkills: uniqueStrings(row.uncovered_skills ?? row.uncoveredSkills, 12, 40),
    focusAreas,
    practiceRecommendations,
  }
}

export function parsePreparationTopicDetail(value: unknown, topic: string): PreparationTopicDetail | null {
  const row = asRecord(value)
  if (!row) return null
  const subtopics: PreparationTopicDetail['subtopics'] = []
  for (const item of arrayOf(row.subtopics)) {
    const sub = asRecord(item)
    const name = readTrimmed(sub?.name, 80)
    const explanation = readSafe(sub?.explanation, 900)
    if (!sub || name.length < 2 || explanation.length < 30) continue
    const question = readSafe(sub.check_question ?? sub.checkQuestion, 220)
    subtopics.push({
      name,
      explanation,
      example: typeof sub.example === 'string' ? sub.example.trim().slice(0, 800) : '',
      pitfalls: uniqueStrings(sub.pitfalls, 3, 200, 4),
      checkQuestion: question.endsWith('?') ? question : '',
    })
  }
  if (subtopics.length === 0) return null

  const resources: PreparationResource[] = []
  for (const item of arrayOf(row.resources)) {
    const resource = asRecord(item)
    const title = readTrimmed(resource?.title, 120)
    const url = readTrimmed(resource?.url, 400)
    if (!resource || title.length < 3 || !url.startsWith('https://')) continue
    let host = ''
    try {
      host = new URL(url).hostname.replace(/^www\./, '')
    } catch {
      continue
    }
    if (resources.some((existing) => existing.url === url)) continue
    resources.push({ title, url, kind: readTrimmed(resource.kind, 20) || 'reference', host })
    if (resources.length >= 5) break
  }

  return {
    topic,
    overview: readSafe(row.overview, 500),
    subtopics,
    keyTakeaways: uniqueStrings(row.key_takeaways ?? row.keyTakeaways, 5, 200, 4),
    resources,
  }
}

export type PrepareInput = {
  targetRole: string
  experienceLevel: string
  skills: string[]
  interviewType: string
  resumeText: string
}

export type TopicPerformance = { topic: string; averageScore: number; attempts: number }

export type PreparePerformance = {
  sessions: number
  topics: TopicPerformance[]
  toReview: string[]
  strengths: string[]
}

export type PlanSubtopic = { name: string; objective: string; minutes: number; kind: "learn" | "practice" }

export type PlanTopic = {
  topic: string
  source: "skill" | "role" | "round"
  priority: "high" | "medium" | "low"
  why: string
  overview: string
  estimated_minutes: number
  performance_note: string
  subtopics: PlanSubtopic[]
}

export type PlanFocusArea = { area: string; why: string; sample_question: string; topic: string; source: "plan" | "performance" }

export type PlanPracticeRecommendation = {
  topic: string
  question_count: 3 | 5 | 8
  difficulty: "beginner" | "intermediate" | "advanced"
  reason: string
}

export type PreparePlan = {
  profile_summary: string
  alignment: { status: "aligned" | "partial" | "unrelated"; note: string }
  topics: PlanTopic[]
  uncovered_skills: string[]
  focus_areas: PlanFocusArea[]
  practice_recommendations: PlanPracticeRecommendation[]
  /** Kept for clients that still read the original response shape. */
  priority_topics: Array<{ topic: string; reason: string; priority: string }>
  interview_focus_areas: string[]
}

export const PREPARE_PLAN_BANNED =
  /\b(guaranteed|job-ready|hiring probability|employability|will get (you )?hired|definitely be asked|resume is ready|recruiter score)\b/i

/** Statements about the candidate's skill level that the input cannot support. */
export const PROFICIENCY_CLAIM =
  /\byou(?:'re| are) (?:already )?(?:an? )?(?:expert|proficient|highly skilled|advanced|seasoned)\b|\byour (?:strong|deep|extensive|solid|proven|advanced|expert) (?:experience|knowledge|expertise|background|command|skills?)\b|\byou(?:'ve| have) (?:already )?mastered\b|\bas an expert\b/i

const ALIGNMENTS = ["aligned", "partial", "unrelated"] as const
const SOURCES = ["skill", "role", "round"] as const
const PRIORITIES = ["high", "medium", "low"] as const
const DIFFICULTIES = ["beginner", "intermediate", "advanced"] as const
const TASK_KINDS = ["learn", "practice"] as const
const QUESTION_COUNTS = [3, 5, 8] as const
const MAX_TOPICS = 8
const MAX_SUBTOPICS = 6

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function str(value: unknown, max: number) {
  if (typeof value !== "string") return ""
  return value.replace(/\s+/g, " ").trim().slice(0, max)
}

function block(value: unknown, max: number) {
  if (typeof value !== "string") return ""
  return value.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, max)
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[]): T | null {
  const text = str(value, 24).toLowerCase()
  return (allowed as readonly string[]).includes(text) ? (text as T) : null
}

function arrayOf(value: unknown) {
  return Array.isArray(value) ? value : []
}

export function topicKey(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9+#.]+/g, " ").replace(/\s+/g, " ").trim()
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

/** Drops sentences with hiring claims or unsupported proficiency claims instead of rejecting the whole field. */
export function withoutUnsupportedClaims(text: string) {
  return text
    .split(/(?<=[.!?])\s+/)
    .filter((sentence) => sentence && !PREPARE_PLAN_BANNED.test(sentence) && !PROFICIENCY_CLAIM.test(sentence))
    .join(" ")
    .trim()
}

function clean(value: unknown, max: number) {
  return withoutUnsupportedClaims(str(value, max + 200)).slice(0, max).trim()
}

function roundMinutes(value: unknown, fallback: number) {
  const number = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN
  if (!Number.isFinite(number)) return fallback
  return Math.min(120, Math.max(10, Math.round(number / 5) * 5))
}

function uniqueList(value: unknown, maxItems: number, maxLen: number) {
  const result: string[] = []
  for (const item of arrayOf(value)) {
    const text = clean(item, maxLen)
    if (text.length < 2 || result.some((existing) => topicKey(existing) === topicKey(text))) continue
    result.push(text)
    if (result.length >= maxItems) break
  }
  return result
}

export function readPreparePerformance(value: unknown): PreparePerformance {
  const row = asRecord(value) ?? {}
  const sessionsRaw = typeof row.sessions === "number" ? row.sessions : 0
  const topics: TopicPerformance[] = []
  for (const item of arrayOf(row.topics)) {
    const entry = asRecord(item)
    if (!entry) continue
    const topic = str(entry.topic, 60)
    const score = typeof entry.averageScore === "number" ? entry.averageScore : typeof entry.average_score === "number" ? entry.average_score : NaN
    const attempts = typeof entry.attempts === "number" ? Math.round(entry.attempts) : 0
    if (topic.length < 2 || !Number.isFinite(score) || score < 1 || score > 10 || attempts < 1) continue
    if (topics.some((existing) => topicKey(existing.topic) === topicKey(topic))) continue
    topics.push({ topic, averageScore: Math.round(score * 10) / 10, attempts: Math.min(attempts, 500) })
    if (topics.length >= 20) break
  }
  return {
    sessions: Math.max(0, Math.min(1000, Math.round(sessionsRaw))),
    topics,
    toReview: uniqueList(row.toReview ?? row.to_review, 8, 80),
    strengths: uniqueList(row.strengths, 8, 80),
  }
}

export function hasPerformance(performance: PreparePerformance) {
  return performance.topics.length > 0 || performance.toReview.length > 0 || performance.strengths.length > 0
}

export function preparePlanSystemPrompt() {
  return [
    "You build a personalized interview preparation roadmap for a jobround.ai candidate.",
    "This is study guidance only, not a hiring decision, resume score, or interviewer feedback.",
    "Input: target role, experience level, interview round, selected skills, optional background text, and optional practice_performance (real scores from the candidate's AI practice, 1-10).",
    "First judge alignment: 'aligned' when the selected skills are what this role is interviewed on, 'partial' when some are, 'unrelated' when the skills belong to a different field than the role (for example a nursing role with programming skills).",
    "For partial or unrelated input, alignment.note must say plainly which skills do not fit and how the plan handles it. Cover the core topics the role is actually interviewed on (source 'role') and keep a selected skill only where it genuinely transfers. Never pretend an unrelated skill is central.",
    "topics: 4 to 8 items, ordered by importance. Include one topic for each selected skill that fits the role or round (source 'skill'), core role topics (source 'role'), and what this interview round specifically tests (source 'round').",
    "Each topic: topic (short name), source, priority (high|medium|low), why (one sentence naming the topic and why it matters for this role and round), overview (1-2 sentences on what the topic covers), subtopics.",
    "subtopics: 2 to 5 concrete, topic-specific areas (never vague labels like 'basics', 'advanced concepts' or 'best practices'). Each: name, objective (a measurable outcome starting with a verb such as Explain, Implement, Compare, Calculate, Demonstrate), minutes (10-120, scaled to the experience level and how deep this round goes), kind ('learn' for concepts, 'practice' for hands-on drilling).",
    "Do not assume proficiency. The experience level is the only seniority signal. Never say the candidate is an expert, strong, proficient, or experienced in a skill. Use background text only for facts it states, and do not invent employers, projects, or technologies.",
    "If practice_performance is supplied, rank low-scoring topics higher and do not invent scores. If it is null, do not mention practice results.",
    "focus_areas: 3 to 6 items of what interviewers probe in this round for this role. Each: area (specific, e.g. 'Index selection for slow queries'), why (one sentence), sample_question (a realistic interview question ending with ?).",
    "practice_recommendations: 2 to 6 items. Each: topic (one of your topics), question_count (3, 5, or 8), difficulty (beginner|intermediate|advanced, matched to the experience level), reason (one sentence).",
    "profile_summary: 2 sentences describing what this plan focuses on and why, based only on the input.",
    "Never use the words guaranteed, job-ready, hiring probability, employability, or claim questions will definitely be asked.",
    "Return JSON only: { profile_summary, alignment: { status, note }, topics: [{ topic, source, priority, why, overview, subtopics: [{ name, objective, minutes, kind }] }], focus_areas: [{ area, why, sample_question }], practice_recommendations: [{ topic, question_count, difficulty, reason }] }.",
  ].join(" ")
}

function levelDifficulty(level: string): PlanPracticeRecommendation["difficulty"] {
  const needle = level.trim().toLowerCase()
  if (["intern", "new grad", "junior", "sde 1", "entry level", "fresher"].includes(needle)) return "beginner"
  if (["staff", "senior staff", "principal", "distinguished", "director"].includes(needle)) return "advanced"
  return "intermediate"
}

function performanceFor(topic: string, performance: PreparePerformance) {
  return performance.topics.find((item) => topicsRelate(item.topic, topic)) ?? null
}

function performanceNote(topic: string, performance: PreparePerformance) {
  const stats = performanceFor(topic, performance)
  if (stats) {
    const answers = `${stats.attempts} answer${stats.attempts === 1 ? "" : "s"}`
    if (stats.averageScore < 6) return { note: `Your practice average on ${stats.topic} is ${stats.averageScore}/10 across ${answers}, so it is ranked higher.`, raise: true }
    if (stats.averageScore >= 8) return { note: `You averaged ${stats.averageScore}/10 on ${stats.topic} across ${answers}; a short refresher should be enough.`, raise: false }
    return { note: `Your practice average on ${stats.topic} is ${stats.averageScore}/10 across ${answers}.`, raise: false }
  }
  const flagged = performance.toReview.find((item) => topicsRelate(item, topic))
  if (flagged) return { note: `Flagged for review in your recent AI practice feedback (${flagged}).`, raise: true }
  return { note: "", raise: false }
}

function readTopics(raw: unknown, input: PrepareInput, performance: PreparePerformance) {
  const topics: PlanTopic[] = []
  for (const item of arrayOf(raw).slice(0, MAX_TOPICS + 4)) {
    const row = asRecord(item)
    if (!row) continue
    const topic = clean(row.topic, 60)
    if (topic.length < 2 || topics.some((existing) => topicKey(existing.topic) === topicKey(topic))) continue
    const why = clean(row.why ?? row.reason, 240)
    if (why.length < 15) continue

    const subtopics: PlanSubtopic[] = []
    for (const entry of arrayOf(row.subtopics).slice(0, MAX_SUBTOPICS + 2)) {
      const sub = asRecord(entry)
      const name = clean(sub?.name ?? sub?.subtopic, 80)
      const objective = clean(sub?.objective, 200)
      if (!sub || name.length < 2 || objective.length < 10) continue
      if (/^(basics|fundamentals|advanced( concepts| topics)?|best practices|overview|introduction|misc(ellaneous)?)$/i.test(name)) continue
      if (subtopics.some((existing) => topicKey(existing.name) === topicKey(name))) continue
      subtopics.push({ name, objective, minutes: roundMinutes(sub.minutes, 30), kind: oneOf(sub.kind, TASK_KINDS) ?? "learn" })
      if (subtopics.length >= MAX_SUBTOPICS) break
    }
    if (subtopics.length === 0) continue

    const matchesSkill = input.skills.some((skill) => topicsRelate(skill, topic))
    let source = oneOf(row.source, SOURCES) ?? "role"
    if (source === "skill" && !matchesSkill) source = "role"
    if (matchesSkill) source = "skill"

    const evidence = performanceNote(topic, performance)
    let priority = oneOf(row.priority, PRIORITIES) ?? "medium"
    if (evidence.raise) priority = "high"

    topics.push({
      topic,
      source,
      priority,
      why,
      overview: clean(row.overview, 400),
      estimated_minutes: subtopics.reduce((sum, sub) => sum + sub.minutes, 0),
      performance_note: evidence.note,
      subtopics,
    })
    if (topics.length >= MAX_TOPICS) break
  }
  const rank = { high: 0, medium: 1, low: 2 }
  return topics
    .map((topic, index) => ({ topic, index }))
    .sort((a, b) => rank[a.topic.priority] - rank[b.topic.priority] || a.index - b.index)
    .map((entry) => entry.topic)
}

function relatedTopic(text: string, topics: PlanTopic[]) {
  return (
    topics.find((topic) => topicsRelate(topic.topic, text))?.topic ??
    topics.find((topic) => topic.subtopics.some((sub) => topicsRelate(sub.name, text)))?.topic ??
    ""
  )
}

function readFocusAreas(raw: unknown, topics: PlanTopic[], performance: PreparePerformance) {
  const areas: PlanFocusArea[] = []
  const push = (area: PlanFocusArea) => {
    if (areas.some((existing) => topicKey(existing.area) === topicKey(area.area))) return
    areas.push(area)
  }

  for (const flagged of performance.toReview.slice(0, 2)) {
    push({ area: flagged, why: "Flagged as a gap in your recent AI practice feedback.", sample_question: "", topic: relatedTopic(flagged, topics), source: "performance" })
  }
  for (const item of arrayOf(raw)) {
    const row = typeof item === "string" ? { area: item } : asRecord(item)
    if (!row) continue
    const area = clean(row.area ?? row.name, 80)
    if (area.length < 3) continue
    const question = clean(row.sample_question ?? row.sampleQuestion, 200)
    push({
      area,
      why: clean(row.why, 220),
      sample_question: question.endsWith("?") ? question : "",
      topic: relatedTopic(area, topics),
      source: "plan",
    })
    if (areas.length >= 6) break
  }
  // Never leave the section empty: fall back to the plan's own practice subtopics.
  if (areas.filter((area) => area.source === "plan").length === 0) {
    for (const topic of topics.slice(0, 4)) {
      const sub = topic.subtopics.find((entry) => entry.kind === "practice") ?? topic.subtopics[0]
      push({ area: sub.name, why: sub.objective, sample_question: "", topic: topic.topic, source: "plan" })
    }
  }
  return areas.slice(0, 6)
}

function readPracticeRecommendations(raw: unknown, topics: PlanTopic[], input: PrepareInput, performance: PreparePerformance) {
  const fallbackDifficulty = levelDifficulty(input.experienceLevel)
  const adjust = (topic: string, difficulty: PlanPracticeRecommendation["difficulty"]) => {
    const stats = performanceFor(topic, performance)
    if (stats && stats.averageScore < 5) return "beginner" as const
    return difficulty
  }
  const result: PlanPracticeRecommendation[] = []
  for (const item of arrayOf(raw)) {
    const row = asRecord(item)
    if (!row) continue
    const topic = relatedTopic(str(row.topic, 60), topics) || input.skills.find((skill) => topicsRelate(skill, str(row.topic, 60))) || ""
    if (!topic || result.some((existing) => topicKey(existing.topic) === topicKey(topic))) continue
    const count = typeof row.question_count === "number" ? row.question_count : typeof row.questionCount === "number" ? row.questionCount : 5
    const topicRow = topics.find((entry) => entry.topic === topic)
    result.push({
      topic,
      question_count: (QUESTION_COUNTS as readonly number[]).includes(count) ? (count as 3 | 5 | 8) : 5,
      difficulty: adjust(topic, oneOf(row.difficulty, DIFFICULTIES) ?? fallbackDifficulty),
      reason: clean(row.reason, 200) || topicRow?.why || "",
    })
    if (result.length >= 6) break
  }
  if (result.length === 0) {
    for (const topic of topics.slice(0, 3)) {
      result.push({ topic: topic.topic, question_count: 5, difficulty: adjust(topic.topic, fallbackDifficulty), reason: topic.why })
    }
  }
  return result
}

function defaultAlignmentNote(status: PreparePlan["alignment"]["status"], input: PrepareInput) {
  if (status === "aligned") return ""
  const role = input.targetRole || "this role"
  return status === "unrelated"
    ? `Your selected skills (${input.skills.join(", ")}) are not what ${role} interviews usually focus on, so this plan covers the core ${role} topics and keeps your skills only where they transfer.`
    : `Only some of your selected skills are central to ${role} interviews, so this plan adds the core ${role} topics alongside them.`
}

export function normalizePreparePlan(raw: Record<string, unknown>, input: PrepareInput, performance: PreparePerformance): PreparePlan | null {
  const summary = clean(raw.profile_summary ?? raw.profileSummary, 320)
  if (summary.length < 20) return null
  const topics = readTopics(raw.topics, input, performance)
  if (topics.length === 0) return null

  const alignmentRow = asRecord(raw.alignment) ?? {}
  let status = oneOf(alignmentRow.status, ALIGNMENTS) ?? "aligned"
  const skillTopics = topics.filter((topic) => topic.source === "skill").length
  if (status === "aligned" && input.skills.length > 0 && skillTopics === 0) status = "unrelated"
  const note = status === "aligned" ? "" : clean(alignmentRow.note, 280) || defaultAlignmentNote(status, input)

  const uncovered = input.skills.filter(
    (skill) => !topics.some((topic) => topicsRelate(skill, topic.topic) || topic.subtopics.some((sub) => topicsRelate(skill, sub.name))),
  )
  const focusAreas = readFocusAreas(raw.focus_areas ?? raw.interview_focus_areas, topics, performance)

  return {
    profile_summary: summary,
    alignment: { status, note },
    topics,
    uncovered_skills: uncovered,
    focus_areas: focusAreas,
    practice_recommendations: readPracticeRecommendations(raw.practice_recommendations, topics, input, performance),
    priority_topics: topics.map((topic) => ({ topic: topic.topic, reason: topic.why, priority: topic.priority })),
    interview_focus_areas: focusAreas.map((area) => area.area),
  }
}

// ---------- Learn Topic ----------

export type PrepareTopicRequest = {
  targetRole: string
  experienceLevel: string
  interviewType: string
  skills: string[]
  topic: string
  subtopics: string[]
}

export type TopicSubtopicDetail = { name: string; explanation: string; example: string; pitfalls: string[]; check_question: string }

export type TopicResource = { title: string; url: string; kind: string; host: string }

export type PrepareTopicDetail = {
  topic: string
  overview: string
  subtopics: TopicSubtopicDetail[]
  key_takeaways: string[]
}

const RESOURCE_KINDS = ["official_docs", "reference", "course", "article", "video", "book"] as const
const BLOCKED_HOSTS = /(^|\.)(bit\.ly|tinyurl\.com|t\.co|goo\.gl|ow\.ly|is\.gd|buff\.ly|rebrand\.ly|example\.(com|org|net)|localhost)$/i

export function readPrepareTopicRequest(body: Record<string, unknown>): PrepareTopicRequest | null {
  const input = asRecord(body.input) ?? {}
  const topicRow = asRecord(body.topic) ?? {}
  const topic = str(topicRow.topic ?? body.topic, 60)
  const subtopics: string[] = []
  for (const item of arrayOf(topicRow.subtopics)) {
    const name = str(typeof item === "string" ? item : asRecord(item)?.name, 80)
    if (name.length >= 2 && !subtopics.some((existing) => topicKey(existing) === topicKey(name))) subtopics.push(name)
    if (subtopics.length >= MAX_SUBTOPICS) break
  }
  if (topic.length < 2 || subtopics.length === 0) return null
  const skills: string[] = []
  for (const item of arrayOf(input.skills)) {
    const skill = str(item, 40)
    if (skill) skills.push(skill)
    if (skills.length >= 12) break
  }
  return {
    targetRole: str(input.targetRole, 80),
    experienceLevel: str(input.experienceLevel, 40),
    interviewType: str(input.interviewType, 60),
    skills,
    topic,
    subtopics,
  }
}

export function prepareTopicSystemPrompt() {
  return [
    "You write interview study notes for one topic in a jobround.ai preparation plan.",
    "Input: target role, experience level, interview round, selected skills, the topic, and its subtopics.",
    "Return JSON only: { overview, subtopics: [{ name, explanation, example, pitfalls: string[], check_question }], key_takeaways: string[], resources: [{ title, url, kind }] }.",
    "subtopics: one entry for each supplied subtopic, using the same name.",
    "explanation: 3 to 5 accurate, concrete sentences pitched at the experience level and focused on what this interview round asks about. No filler.",
    "example: one practical worked example. Use a short code snippet for programming topics, otherwise a realistic scenario, calculation, or case. At most 600 characters.",
    "pitfalls: 1 to 3 specific mistakes candidates make on this subtopic. check_question: one realistic interview question to self-test, ending with ?.",
    "key_takeaways: 3 to 5 short points to remember.",
    "resources: 2 to 6 learning resources you are confident exist at that exact URL: official documentation, standards bodies, professional associations, or well-known publishers. Prefer stable section pages over deep links. kind is one of official_docs, reference, course, article, video, book. Every link is checked automatically and broken or unreachable links are removed.",
    "Do not assume the candidate's proficiency and do not claim interview outcomes.",
  ].join(" ")
}

export function normalizePrepareTopicDetail(raw: Record<string, unknown>, request: PrepareTopicRequest): PrepareTopicDetail | null {
  const subtopics: TopicSubtopicDetail[] = []
  for (const item of arrayOf(raw.subtopics)) {
    const row = asRecord(item)
    if (!row) continue
    const requested = request.subtopics.find((name) => topicsRelate(name, str(row.name, 80)))
    if (!requested || subtopics.some((existing) => existing.name === requested)) continue
    const explanation = clean(row.explanation, 900)
    if (explanation.length < 40) continue
    const question = clean(row.check_question ?? row.checkQuestion, 220)
    subtopics.push({
      name: requested,
      explanation,
      example: block(row.example, 800),
      pitfalls: uniqueList(row.pitfalls, 3, 200),
      check_question: question.endsWith("?") ? question : "",
    })
  }
  if (subtopics.length === 0) return null
  const order = (name: string) => request.subtopics.indexOf(name)
  subtopics.sort((a, b) => order(a.name) - order(b.name))
  return {
    topic: request.topic,
    overview: clean(raw.overview, 500),
    subtopics,
    key_takeaways: uniqueList(raw.key_takeaways ?? raw.keyTakeaways, 5, 200),
  }
}

export function resourceCandidates(raw: unknown): TopicResource[] {
  const result: TopicResource[] = []
  for (const item of arrayOf(raw)) {
    const row = asRecord(item)
    if (!row) continue
    const title = str(row.title, 120)
    const href = str(row.url, 400)
    if (title.length < 3 || !href) continue
    let url: URL
    try {
      url = new URL(href)
    } catch {
      continue
    }
    if (url.protocol !== "https:" || url.username || url.password) continue
    const host = url.hostname.toLowerCase()
    if (!host.includes(".") || /^[\d.]+$/.test(host) || host.includes(":") || BLOCKED_HOSTS.test(host)) continue
    url.hash = ""
    const key = `${host}${url.pathname.replace(/\/$/, "")}`
    if (result.some((existing) => {
      const other = new URL(existing.url)
      return `${other.hostname}${other.pathname.replace(/\/$/, "")}` === key
    })) continue
    result.push({ title, url: url.toString(), kind: oneOf(row.kind, RESOURCE_KINDS) ?? "reference", host: host.replace(/^www\./, "") })
    if (result.length >= 6) break
  }
  return result
}

type Fetcher = (url: string, init: RequestInit) => Promise<Response>

async function reachable(url: string, fetcher: Fetcher, timeoutMs: number): Promise<string | null> {
  for (const method of ["HEAD", "GET"]) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const response = await fetcher(url, {
        method,
        redirect: "follow",
        signal: controller.signal,
        headers: method === "GET" ? { Range: "bytes=0-2047", "User-Agent": "jobround-link-check/1.0" } : { "User-Agent": "jobround-link-check/1.0" },
      })
      await response.body?.cancel().catch(() => {})
      const type = response.headers.get("content-type") ?? ""
      const readable = !type || /text\/html|application\/xhtml|application\/pdf/i.test(type)
      if (response.ok && readable) {
        const final = response.url || url
        return final.startsWith("https://") ? final : null
      }
      // Some sites reject HEAD; retry those once with a small GET.
      if (method === "HEAD" && [403, 405, 501].includes(response.status)) continue
      return null
    } catch {
      if (method === "HEAD") continue
      return null
    } finally {
      clearTimeout(timer)
    }
  }
  return null
}

/** Keeps only links that currently resolve to a readable https page. */
export async function verifyResources(candidates: TopicResource[], fetcher: Fetcher = fetch, timeoutMs = 3500): Promise<TopicResource[]> {
  const checked = await Promise.all(
    candidates.map(async (candidate) => {
      const final = await reachable(candidate.url, fetcher, timeoutMs)
      if (!final) return null
      let host = candidate.host
      try {
        host = new URL(final).hostname.toLowerCase().replace(/^www\./, "")
      } catch {
        return null
      }
      if (BLOCKED_HOSTS.test(host)) return null
      return { ...candidate, url: final, host }
    }),
  )
  return checked.filter((item): item is TopicResource => item != null).slice(0, 5)
}

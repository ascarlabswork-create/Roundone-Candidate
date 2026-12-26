import {
  normalizePreparePlan,
  normalizePrepareTopicDetail,
  readPreparePerformance,
  readPrepareTopicRequest,
  resourceCandidates,
  topicsRelate,
  verifyResources,
  withoutUnsupportedClaims,
  type PrepareInput,
} from "./preparePlan.ts"

function expect(condition: boolean, message: string) {
  if (!condition) throw new Error(message)
}

const backend: PrepareInput = {
  targetRole: "Backend Engineer",
  experienceLevel: "Junior",
  skills: ["Java", "Spring Boot", "PostgreSQL"],
  interviewType: "Technical",
  resumeText: "",
}
const none = readPreparePerformance(null)

expect(topicsRelate("SQL", "SQL joins"), "Whole-word containment relates")
expect(!topicsRelate("Java", "JavaScript"), "Java is not JavaScript")
expect(withoutUnsupportedClaims("You are an expert in Java. Review JVM memory.") === "Review JVM memory.", "Proficiency claims are removed")
expect(withoutUnsupportedClaims("With your strong experience in SQL, go deeper. Practice joins.") === "Practice joins.", "Your strong experience is removed")

const raw = {
  profile_summary: "This plan targets junior Backend Engineer technical rounds around Java services and data access.",
  alignment: { status: "aligned", note: "" },
  topics: [
    {
      topic: "Spring Boot",
      source: "skill",
      priority: "medium",
      why: "Spring Boot is the framework most Java backend interviews probe for service design.",
      overview: "Dependency injection, REST controllers and data access with Spring.",
      subtopics: [
        { name: "Dependency injection", objective: "Explain how Spring wires beans and scopes.", minutes: 33, kind: "learn" },
        { name: "Basics", objective: "Learn the basics of everything.", minutes: 20, kind: "learn" },
        { name: "REST controllers", objective: "Implement a validated REST endpoint with error handling.", minutes: 240, kind: "practice" },
      ],
    },
    {
      topic: "Java",
      source: "skill",
      priority: "high",
      why: "Java fundamentals underpin every coding question in this round.",
      subtopics: [{ name: "Collections and generics", objective: "Compare HashMap and TreeMap trade-offs.", minutes: 40, kind: "learn" }],
    },
    { topic: "No subtopics", source: "role", priority: "high", why: "This topic has no subtopics and must be dropped.", subtopics: [] },
    {
      topic: "HTTP and REST design",
      source: "skill",
      priority: "low",
      why: "REST design matters because backend interviews ask how APIs are structured.",
      subtopics: [{ name: "Idempotency", objective: "Explain idempotent methods and retries.", minutes: 25, kind: "learn" }],
    },
    { topic: "Hiring", source: "role", priority: "high", why: "You will get hired if you study this.", subtopics: [{ name: "x y", objective: "Explain everything here.", minutes: 10 }] },
  ],
  focus_areas: [
    { area: "Transaction isolation", why: "Interviewers probe how concurrent writes behave.", sample_question: "What happens with two concurrent updates?" },
    { area: "Bean scopes", why: "Common Spring follow-up.", sample_question: "Not a question" },
  ],
  practice_recommendations: [
    { topic: "Spring Boot", question_count: 8, difficulty: "intermediate", reason: "Most of the round is framework questions." },
    { topic: "Kubernetes", question_count: 5, difficulty: "advanced", reason: "Not in the plan." },
  ],
}

const plan = normalizePreparePlan(raw, backend, none)!
expect(plan != null, "Valid plan parses")
expect(plan.topics.length === 3, `Topics without subtopics or with banned reasons are dropped (${plan.topics.map((t) => t.topic)})`)
expect(plan.topics[0].topic === "Java", "High priority sorts first")
const spring = plan.topics.find((t) => t.topic === "Spring Boot")!
expect(spring.subtopics.length === 2, "Vague 'Basics' subtopic is dropped")
expect(spring.subtopics[0].minutes === 35 && spring.subtopics[1].minutes === 120, "Minutes are rounded and clamped")
expect(spring.estimated_minutes === 155, "Topic estimate is the sum of subtopics")
expect(plan.topics.find((t) => t.topic === "HTTP and REST design")!.source === "role", "Claimed skill source without a matching skill becomes role")
expect(plan.uncovered_skills.join() === "PostgreSQL", "Skills with no topic are reported")
expect(plan.focus_areas.length === 2 && plan.focus_areas[1].sample_question === "", "Non-question sample is cleared")
expect(plan.practice_recommendations.length === 1 && plan.practice_recommendations[0].question_count === 8, "Recommendations outside the plan are dropped")
expect(plan.priority_topics.length === 3 && plan.interview_focus_areas.length === 2, "Legacy fields are filled")

const noFocus = normalizePreparePlan({ ...raw, focus_areas: [], practice_recommendations: [] }, backend, none)!
expect(noFocus.focus_areas.length > 0, "Empty focus areas fall back to plan subtopics")
expect(noFocus.focus_areas.some((area) => area.area === "REST controllers"), "Fallback prefers practice subtopics")
expect(noFocus.practice_recommendations.length > 0 && noFocus.practice_recommendations[0].difficulty === "beginner", "Fallback recommendations use the level difficulty")

expect(normalizePreparePlan({ ...raw, topics: [] }, backend, none) === null, "No usable topics rejects the plan")
expect(normalizePreparePlan({ ...raw, profile_summary: "You are an expert." }, backend, none) === null, "Summary made only of claims is rejected")

const performance = readPreparePerformance({
  sessions: 3,
  topics: [
    { topic: "Spring Boot", averageScore: 4.5, attempts: 6 },
    { topic: "Java", averageScore: 8.6, attempts: 4 },
    { topic: "Bad", averageScore: 42, attempts: 1 },
  ],
  toReview: ["Transaction isolation"],
  strengths: ["Clear structure"],
})
expect(performance.topics.length === 2, "Out-of-range scores are dropped")
const ranked = normalizePreparePlan(raw, backend, performance)!
const rankedSpring = ranked.topics.find((t) => t.topic === "Spring Boot")!
expect(rankedSpring.priority === "high" && rankedSpring.performance_note.includes("4.5/10"), "Low practice score raises priority with an honest note")
expect(ranked.topics.find((t) => t.topic === "Java")!.performance_note.includes("refresher"), "High score gets a refresher note")
expect(ranked.focus_areas[0].source === "performance" && ranked.focus_areas[0].area === "Transaction isolation", "Flagged gaps lead focus areas")
expect(ranked.practice_recommendations[0].difficulty === "beginner", "Very low score lowers practice difficulty")

const nurse: PrepareInput = { targetRole: "ICU Nurse", experienceLevel: "Mid-level", skills: ["Python"], interviewType: "Behavioral", resumeText: "" }
const unrelated = normalizePreparePlan(
  {
    profile_summary: "This plan covers the clinical and behavioral areas ICU nurse interviews focus on.",
    alignment: { status: "aligned" },
    topics: [
      {
        topic: "Patient deterioration response",
        source: "role",
        priority: "high",
        why: "Patient deterioration response is central to ICU nurse interviews.",
        subtopics: [{ name: "Early warning scores", objective: "Explain how NEWS2 escalation works.", minutes: 30, kind: "learn" }],
      },
    ],
  },
  nurse,
  none,
)!
expect(unrelated.alignment.status === "unrelated", "Plan with no skill topics is marked unrelated even if the model said aligned")
expect(unrelated.alignment.note.includes("Python") && unrelated.uncovered_skills.join() === "Python", "Unrelated note names the skill")

// Learn Topic
expect(readPrepareTopicRequest({ topic: { topic: "Java" } }) === null, "Topic request needs subtopics")
const request = readPrepareTopicRequest({
  input: { targetRole: "Backend Engineer", experienceLevel: "Junior", interviewType: "Technical", skills: ["Java"] },
  topic: { topic: "Spring Boot", subtopics: ["Dependency injection", "REST controllers"] },
})!
expect(request.subtopics.length === 2, "Topic request reads subtopics")
const detail = normalizePrepareTopicDetail(
  {
    overview: "Spring Boot builds production services on Spring.",
    subtopics: [
      { name: "rest controllers", explanation: "A REST controller maps HTTP requests to handler methods and returns serialized responses with status codes.", example: "@GetMapping(\"/users/{id}\")\nUser get(@PathVariable long id)", pitfalls: ["Returning entities directly"], check_question: "How do you validate a request body?" },
      { name: "Dependency injection", explanation: "Too short." },
      { name: "Unrequested", explanation: "This subtopic was never requested so it should be ignored entirely by the parser." },
    ],
    key_takeaways: ["Constructor injection is preferred"],
  },
  request,
)!
expect(detail.subtopics.length === 1 && detail.subtopics[0].name === "REST controllers", "Only requested, substantive subtopics are kept with canonical names")
expect(detail.subtopics[0].example.includes("\n"), "Examples keep line breaks")

const candidates = resourceCandidates([
  { title: "Spring Boot reference", url: "https://docs.spring.io/spring-boot/index.html#top", kind: "official_docs" },
  { title: "Duplicate", url: "https://docs.spring.io/spring-boot/index.html", kind: "official_docs" },
  { title: "Insecure", url: "http://example.org/x" },
  { title: "Shortener", url: "https://bit.ly/abc" },
  { title: "IP", url: "https://10.0.0.1/doc" },
  { title: "Gone", url: "https://docs.example-vendor.dev/missing" },
  { title: "Wrong type", url: "https://cdn.vendor.dev/file.zip" },
])
expect(candidates.length === 3, `Only https, non-shortener, non-IP, de-duplicated links are candidates (${candidates.length})`)
expect(!candidates[0].url.includes("#"), "Fragments are stripped")

function fakeResponse(status: number, type: string, url: string) {
  const response = new Response(status === 204 ? null : "ok", { status, headers: { "content-type": type } })
  Object.defineProperty(response, "url", { value: url })
  return response
}
const calls: string[] = []
const verified = await verifyResources(candidates, async (url, init) => {
  calls.push(`${init.method} ${url}`)
  if (url.includes("docs.spring.io")) {
    return init.method === "HEAD" ? fakeResponse(405, "text/plain", url) : fakeResponse(206, "text/html; charset=utf-8", url)
  }
  if (url.includes("missing")) return fakeResponse(404, "text/html", url)
  return fakeResponse(200, "application/zip", url)
})
expect(verified.length === 1 && verified[0].host === "docs.spring.io", "Only reachable readable pages survive")
expect(calls.includes("GET https://docs.spring.io/spring-boot/index.html"), "HEAD-rejecting sites are retried with GET")
const timedOut = await verifyResources(candidates.slice(0, 1), () => Promise.reject(new Error("network")))
expect(timedOut.length === 0, "Network failures drop the link")

console.log("preparePlan checks passed")

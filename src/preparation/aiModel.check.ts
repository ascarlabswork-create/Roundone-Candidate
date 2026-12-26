import {
  canGeneratePreparation,
  parsePreparationResult,
  parsePreparationTopicDetail,
  preparationBlocker,
  preparationInputHash,
  preparationPlanHash,
  topicsRelate,
  type PreparationInput,
} from './aiModel.ts'
import { drillHref, findInterviewersHref, mockInterviewHref, skillForTopic } from './links.ts'
import { buildPracticePerformance, weakAreasForPlan } from './performance.ts'
import { buildSchedule, daysUntil, formatMinutes, planTasks, toYmd } from './schedule.ts'

function expect(condition: boolean, message: string) {
  if (!condition) throw new Error(message)
}

const input: PreparationInput = {
  targetRole: 'Backend Engineer',
  experienceLevel: 'SDE 2',
  skills: ['Java', 'Spring Boot'],
  interviewType: 'Technical',
  resumeText: '',
}

expect(canGeneratePreparation(input) === true, 'Role and skills can generate')
expect(canGeneratePreparation({ ...input, targetRole: '', skills: [], resumeText: 'short' }) === false, 'Thin input blocked')
expect(preparationBlocker({ ...input, resumeText: 'Five years of Java' }, false) === 'needs_consent', 'Consent still required with background')
expect(preparationBlocker(input, false) === null, 'Empty background needs no consent')
expect(preparationInputHash(input) === preparationInputHash({ ...input, resumeText: '  ' }), 'Whitespace background does not change hash')
expect(preparationPlanHash({ ...input, resumeText: 'secret background' }) === preparationPlanHash(input), 'Plan hash ignores background text')
expect(topicsRelate('SQL', 'SQL query tuning') && !topicsRelate('Java', 'JavaScript'), 'Topic matching is whole-word')

const apiPlan = {
  profile_summary: 'This plan prepares a mid-level backend engineer for technical rounds on Java services.',
  alignment: { status: 'aligned', note: '' },
  topics: [
    {
      topic: 'Spring Boot',
      source: 'skill',
      priority: 'high',
      why: 'Spring Boot is central to Java backend technical rounds.',
      overview: 'Building REST services with Spring.',
      performance_note: '',
      subtopics: [
        { name: 'Dependency injection', objective: 'Explain bean scopes.', minutes: 30, kind: 'learn' },
        { name: 'REST controllers', objective: 'Implement a validated endpoint.', minutes: 45, kind: 'practice' },
      ],
    },
    {
      topic: 'Java collections',
      source: 'skill',
      priority: 'medium',
      why: 'Collection trade-offs come up in most Java interviews.',
      subtopics: [{ name: 'HashMap internals', objective: 'Describe resizing.', minutes: 30, kind: 'learn' }],
    },
  ],
  uncovered_skills: [],
  focus_areas: [{ area: 'Bean lifecycle', why: 'Common follow-up.', sample_question: 'What is a bean scope?', topic: 'Spring Boot', source: 'plan' }],
  practice_recommendations: [{ topic: 'Spring Boot', question_count: 5, difficulty: 'intermediate', reason: 'Core of the round.' }],
}

const plan = parsePreparationResult(apiPlan)
expect(plan != null && plan.topics.length === 2, 'Plan parses')
expect(plan!.topics[0].estimatedMinutes === 75, 'Topic minutes are the subtopic sum')
expect(parsePreparationResult({ ...apiPlan, topics: [] }) === null, 'Plan without topics is rejected')
expect(
  parsePreparationResult({
    ...apiPlan,
    topics: [{ ...apiPlan.topics[0], why: 'You are an expert and this will get you hired.' }],
  }) === null,
  'Topic reasons with claims are dropped, leaving no valid topic',
)

const legacy = parsePreparationResult({
  profile_summary: 'Based on your Backend Engineer profile, focus on API fundamentals.',
  priority_topics: [{ topic: 'Java', reason: 'Listed skill.', priority: 'high' }],
})
expect(legacy === null, 'Old response shape without roadmap topics is not accepted as a plan')

const detail = parsePreparationTopicDetail(
  {
    overview: 'Spring Boot basics.',
    subtopics: [{ name: 'Dependency injection', explanation: 'Spring creates objects and injects their dependencies through constructors or fields at startup.', example: '@Autowired', pitfalls: ['Field injection'], check_question: 'Why prefer constructors?' }],
    key_takeaways: ['Use constructor injection'],
    resources: [
      { title: 'Spring docs', url: 'https://docs.spring.io/spring-framework/reference/', kind: 'official_docs' },
      { title: 'Insecure', url: 'http://example.com', kind: 'article' },
    ],
  },
  'Spring Boot',
)
expect(detail != null && detail.resources.length === 1 && detail.resources[0].host === 'docs.spring.io', 'Only https resources are kept')

// Links
const spring = plan!.topics[0]
expect(skillForTopic(spring, input.skills) === 'Spring Boot', 'Topic maps to the candidate skill')
const practice = drillHref(spring, input.skills, 'intermediate')
expect(practice.startsWith('/candidate/practice/drill?skill=Spring+Boot') || practice.includes('skill=Spring%20Boot') || practice.includes('skill=Spring+Boot'), `Practice link carries skill: ${practice}`)
expect(practice.includes('difficulty=intermediate'), 'Practice link carries difficulty')
const collections = plan!.topics[1]
const collectionsPractice = drillHref(collections, input.skills, 'beginner')
expect(collectionsPractice.includes('topic=Java+collections') || collectionsPractice.includes('topic=Java%20collections'), `Sub-topic of a skill carries the topic: ${collectionsPractice}`)
const mock = mockInterviewHref(input, ['Spring Boot'], 'intermediate')
expect(mock.includes('/candidate/practice/mock?') && mock.includes('fresh=1') && mock.includes('skills=Spring'), `Mock link: ${mock}`)
expect(findInterviewersHref(['Java', 'Spring Boot']).includes('skills='), 'Find interviewers link carries skills')

// Performance
const perf = buildPracticePerformance(
  [{ topics: ['Spring Boot'], averageScore: 4.5, questionsAnswered: 4 }, { topics: ['Java'], averageScore: 8, questionsAnswered: 3 }],
  { strengths: ['Clear'], topicsToReview: ['Dependency injection', 'HashMap internals'] },
)
const weak = weakAreasForPlan(plan!.topics, perf)
expect(weak.length === 2, `Weak areas cover low scores and flagged gaps (${weak.map((w) => w.topic)})`)
expect(weak[0].topic === 'Spring Boot' && weak[0].score === 4.5, 'Lowest score first')
expect(weakAreasForPlan(['Python'], perf).length === 0, 'Performance outside the plan is ignored')
expect(weak[1].topic === 'Java collections', 'A flagged subtopic maps to its plan topic')

// Schedule
const tasks = planTasks(plan!.topics)
expect(tasks.length === 4 && tasks[3].kind === 'interview', 'One task per subtopic plus a closing AI Interview')
const today = new Date(2026, 11, 26)
const open = buildSchedule(tasks, new Set(), { minutesPerDay: 60, interviewDate: '' }, today)
expect(open.days.length > 1 && open.days[0].date === toYmd(today), 'Schedule spreads tasks across days at the daily budget')
expect(open.days.every((day) => day.minutes <= 60 || day.tasks.length === 1), 'Days respect the daily budget unless one task is longer')
const short = buildSchedule(tasks, new Set(), { minutesPerDay: 60, interviewDate: '2026-12-28' }, today)
expect(short.availableDays === 2 && short.days.length <= 2, 'Interview date limits the days')
expect(short.overflow.length > 0, 'Tasks that do not fit are reported')
expect(short.days.at(-1)?.tasks.at(-1)?.kind === 'interview', 'The closing AI Interview is kept')
const done = buildSchedule(tasks, new Set(tasks.map((t) => t.id)), { minutesPerDay: 60, interviewDate: '' }, today)
expect(done.days.length === 0 && done.remainingMinutes === 0, 'Completed tasks leave the schedule')
expect(daysUntil('2026-12-26', today) === 0 && buildSchedule(tasks, new Set(), { minutesPerDay: 60, interviewDate: '2026-12-20' }, today).deadlinePassed, 'Past interview dates are detected')
expect(formatMinutes(90) === '1 h 30 min', 'Minutes format')

console.log('preparation checks passed')

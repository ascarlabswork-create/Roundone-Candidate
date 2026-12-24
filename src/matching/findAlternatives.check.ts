import {
  alternativeDates,
  classifyFindOutcome,
  practiceLinks,
  rankRelatedSkills,
  type AvailabilityCheck,
} from './findAlternatives.ts'

const failures: string[] = []
function expect(condition: boolean, message: string) {
  if (!condition) failures.push(message)
}

const slot = (iso: string) => ({ startsAtUtc: iso, endsAtUtc: new Date(new Date(iso).getTime() + 3_600_000).toISOString() })
const check = (id: string, readiness: AvailabilityCheck['readiness'], slots: string[] = [], failed = false): AvailabilityCheck => ({
  interviewerId: id,
  readiness,
  slots: slots.map(slot),
  failed,
})

// Outcomes stay distinct: no skill match, matches without slots, calendar errors, bookable.
expect(classifyFindOutcome([]).kind === 'no_skill_match', 'No skill-matched interviewers is "no_skill_match"')
const noSlots = classifyFindOutcome([check('a', 'no_availability'), check('b', 'outside_range', ['2027-01-08T05:00:00Z'])])
expect(noSlots.kind === 'no_open_slots', 'Matches with no bookable slot is "no_open_slots"')
expect(noSlots.kind === 'no_open_slots' && noSlots.matchedCount === 2 && noSlots.outsideRangeCount === 1, 'Counts matches and out-of-range ones')
const allFailed = classifyFindOutcome([check('a', 'no_availability', [], true), check('b', 'no_availability', [], true)])
expect(allFailed.kind === 'calendar_error', 'Every calendar failing is "calendar_error", not "no availability"')
const someFailed = classifyFindOutcome([check('a', 'no_availability', [], true), check('b', 'no_availability')])
expect(someFailed.kind === 'no_open_slots' && someFailed.uncheckedCount === 1, 'Partial calendar failure is reported alongside no slots')
const bookable = classifyFindOutcome([check('a', 'ready', ['2027-01-05T05:00:00Z']), check('b', 'no_availability', [], true)])
expect(bookable.kind === 'bookable' && bookable.uncheckedCount === 1, 'Any open slot is bookable; failed calendars are still counted')

// Alternative dates come only from matched interviewers whose slots fall outside the chosen range.
{
  const dates = alternativeDates(
    [
      check('a', 'outside_range', ['2027-01-09T05:00:00Z', '2027-01-08T05:00:00Z', '2027-01-08T09:00:00Z']),
      check('b', 'outside_range', ['2027-01-08T06:00:00Z']),
      check('c', 'no_availability'),
      check('d', 'outside_range', ['2027-01-07T05:00:00Z'], true),
    ],
    'Asia/Kolkata',
  )
  expect(dates.length === 2, `Two distinct open dates (got ${JSON.stringify(dates)})`)
  expect(dates[0]?.date === '2027-01-08' && dates[0].interviewerCount === 2, 'Earliest date first, counted per interviewer')
  expect(!dates.some((item) => item.date === '2027-01-07'), 'Failed calendars never produce dates')
  expect(alternativeDates([check('a', 'ready', ['2027-01-08T05:00:00Z'])], 'UTC').length === 0, 'Bookable results need no alternative dates')
}

// Related skills: dynamic signals, never the candidate's own skills or their aliases.
{
  const vocabulary = ['Java', 'Spring Boot', 'Kotlin', 'JavaScript', 'Accounts Payable', 'SAP FICO', 'SAP MM', 'Kubernetes', 'K8s']
  const java = rankRelatedSkills({
    selected: ['Java'],
    aiSkills: [
      { skill: 'Spring Boot', reason: 'Java framework' },
      { skill: 'Java', reason: 'echo' },
    ],
    matchedInterviewers: [
      { matchedSkills: ['Java'], skills: ['Java', 'Kotlin', 'Spring Boot'] },
      { matchedSkills: ['Java'], skills: ['Java', 'Kotlin'] },
    ],
    vocabulary,
  })
  const names = java.map((item) => item.skill)
  expect(!names.includes('Java'), 'Selected skill is never suggested back')
  expect(names[0] === 'Spring Boot' || names[0] === 'Kotlin', `Strong signals rank first (got ${names.join(', ')})`)
  expect(names.includes('Kotlin'), 'Skills paired by matching interviewers are suggested')
  expect(!names.includes('JavaScript'), 'Java does not pull in JavaScript by spelling')

  const alias = rankRelatedSkills({ selected: ['Database'], aiSkills: [{ skill: 'DB', reason: 'alias' }], matchedInterviewers: [], vocabulary: ['DB'] })
  expect(!alias.some((item) => item.skill === 'DB'), 'An alias of a selected skill is not a "related" skill')

  const sap = rankRelatedSkills({ selected: ['SAP FICO'], aiSkills: [], matchedInterviewers: [], vocabulary })
  expect(sap.some((item) => item.skill === 'SAP MM'), 'Shared distinctive term relates SAP modules without a table')

  const finance = rankRelatedSkills({
    selected: ['Accounts Receivable'],
    aiSkills: [{ skill: 'Accounts Payable', reason: 'Same finance operations team' }],
    matchedInterviewers: [],
    vocabulary,
  })
  expect(finance[0]?.skill === 'Accounts Payable' && finance[0].source === 'ai', 'Non-tech domains use the same signals')

  const generic = rankRelatedSkills({
    selected: ['Project Management'],
    aiSkills: [],
    matchedInterviewers: [],
    vocabulary: ['Product Management', 'Data Management'],
  })
  expect(generic.length === 0, 'Sharing only a broad word ("management") is not related')
}

// Practice links carry the candidate's own skills, not suggestions.
{
  const links = practiceLinks(['Rust', 'WebAssembly'])
  expect(links.aiPractice === '/candidate/practice/drill?skill=Rust', `Drill link uses the first skill (${links.aiPractice})`)
  expect(links.aiInterview.includes('skills=Rust%2CWebAssembly') && links.aiInterview.includes('fresh=1'), 'AI Interview link carries all skills')
  expect(practiceLinks([]).aiPractice === '/candidate/practice', 'No skills opens the practice hub')
}

if (failures.length > 0) throw new Error(`findAlternatives checks failed:\n- ${failures.join('\n- ')}`)
console.log('findAlternatives checks passed')

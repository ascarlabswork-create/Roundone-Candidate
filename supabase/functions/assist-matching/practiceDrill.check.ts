import {
  languageId,
  normalizeCodeReview,
  normalizeDrill,
  readCodeReviewRequest,
  readDrillRequest,
  drillSystemPrompt,
} from './practiceDrill.ts'

function expect(condition: boolean, message: string) {
  if (!condition) throw new Error(message)
}

const criteria = [
  { label: 'Correct approach', keywords: ['loop', 'read table'] },
  { label: 'Edge cases', keywords: ['empty', 'initial'] },
]

expect(languageId('C++') === 'cpp' && languageId('C#') === 'csharp', 'Symbol languages get stable ids')
expect(languageId('ABAP') === 'abap' && languageId('Objective-C') === 'objective-c', 'Any language label gets an id')

expect(readDrillRequest({}) === null, 'A drill needs a skill, topic, or interview type')
const abapRequest = readDrillRequest({ skill: 'ABAP', topic: 'Internal tables', difficulty: 'advanced', question_count: 9 })!
expect(abapRequest.questionCount === 4, 'Question count is clamped')
expect(abapRequest.difficulty === 'advanced', 'Requested difficulty is kept')
expect(readDrillRequest({ skill: 'ABAP', difficulty: 'expert' })!.difficulty === 'intermediate', 'Unknown difficulty falls back to intermediate')
expect(/Never default to JavaScript/.test(drillSystemPrompt(abapRequest)), 'Prompt forbids defaulting to JavaScript')

// Niche language: only its own language, no fabricated tests for a non-JSON method.
const abap = normalizeDrill(
  {
    category: 'Coding',
    summary: 'ABAP internal table drill.',
    checklist: ['Use field symbols', 'Check sy-subrc'],
    languages: [{ id: 'abap', label: 'ABAP' }, { id: 'javascript', label: 'JavaScript' }],
    questions: [
      {
        title: 'Aggregate sales by customer',
        prompt: 'Given an internal table of sales lines, build a summary table with total amount per customer using modern ABAP syntax.',
        kind: 'coding',
        difficulty: 'advanced',
        function_name: 'aggregate_sales',
        starters: { ABAP: 'METHOD aggregate_sales.\n  " your code\nENDMETHOD.' },
        tests: [],
        evaluation_criteria: criteria,
        follow_up: 'How would you do this with a SELECT and GROUP BY instead?',
        model_outline: 'Loop with field symbols and COLLECT, or use a GROUP BY loop.',
      },
      { title: 'Bad', prompt: 'short', kind: 'coding', evaluation_criteria: criteria },
    ],
  },
  abapRequest,
)!
expect(abap.questions.length === 1, 'Invalid questions are dropped')
expect(abap.languages.length === 1 && abap.languages[0].id === 'abap', 'Unused languages (JavaScript) are removed')
expect(abap.questions[0].kind === 'coding' && abap.questions[0].languages[0] === 'abap', 'ABAP coding question keeps ABAP')
expect(abap.questions[0].starters.abap.includes('ENDMETHOD.'), 'Starter keeps its line breaks and body')
expect(abap.questions[0].tests.length === 0, 'No tests are invented')

// Non-technical skill: a "coding" question without starters becomes conceptual, sections survive.
const negotiation = normalizeDrill(
  {
    category: 'Scenarios',
    languages: [],
    questions: [
      {
        title: 'Counter a lowball offer',
        prompt: 'A key supplier proposes a 12% price increase two weeks before renewal. Walk through how you would prepare for and run the negotiation.',
        kind: 'coding',
        sections: [
          { key: 'prep', label: 'Preparation', placeholder: 'BATNA, data…' },
          { label: 'Opening position', placeholder: '' },
        ],
        evaluation_criteria: [
          { label: 'Knows their BATNA', keywords: ['batna', 'alternative'] },
          { label: 'Anchors with data', keywords: ['benchmark', 'market'] },
        ],
      },
    ],
  },
  readDrillRequest({ skill: 'Negotiation' })!,
)!
expect(negotiation.questions[0].kind === 'conceptual', 'Coding without starters is downgraded')
expect(negotiation.questions[0].sections.map((section) => section.key).join(',') === 'prep,opening_position', 'Sections get safe keys')
expect(negotiation.languages.length === 0, 'Non-coding drills expose no languages')

// Executable language: tests survive only with a valid identifier and JSON-safe data.
const python = normalizeDrill(
  {
    languages: ['Python', 'Go'],
    questions: [
      {
        title: 'Merge user sessions',
        prompt: 'Write a function that merges overlapping session windows given as [start, end] pairs and returns them sorted.',
        kind: 'coding',
        function_name: 'merge_sessions',
        starters: { Python: 'def merge_sessions(windows):\n    pass', Go: 'func mergeSessions(w [][]int) [][]int {\n  return nil\n}' },
        tests: [
          { label: 'overlap', args: [[[1, 3], [2, 5]]], expected: [[1, 5]] },
          { label: 'missing expected', args: [[1]] },
          { label: 'not an array', args: 'x', expected: 1 },
        ],
        evaluation_criteria: criteria,
      },
      {
        title: 'Generators',
        prompt: 'Explain when a generator is a better choice than building a list, and the memory trade-offs involved.',
        kind: 'conceptual',
        function_name: 'ignored',
        starters: { Python: 'x' },
        evaluation_criteria: criteria,
      },
    ],
  },
  readDrillRequest({ skill: 'Python', difficulty: 'beginner' })!,
)!
expect(python.questions[0].tests.length === 1, 'Malformed tests are dropped')
expect(python.questions[0].languages.join(',') === 'python,go', 'Language order is preserved')
expect(python.questions[1].starters && Object.keys(python.questions[1].starters).length === 0, 'Conceptual questions carry no starters')
expect(python.questions.every((question) => question.difficulty === 'beginner'), 'Missing difficulty inherits the request')

const badName = normalizeDrill(
  {
    languages: ['Python'],
    questions: [
      {
        title: 'Inject',
        prompt: 'Write a function that returns the number of active users in the provided list of user records.',
        kind: 'coding',
        function_name: 'x); import os; (',
        starters: { Python: 'def f():\n  pass' },
        tests: [{ label: 'a', args: [[]], expected: 0 }],
        evaluation_criteria: criteria,
      },
    ],
  },
  readDrillRequest({ skill: 'Python' })!,
)!
expect(badName.questions[0].function_name === '' && badName.questions[0].tests.length === 0, 'Unsafe function names disable tests')

expect(normalizeDrill({ questions: [] }, abapRequest) === null, 'Empty model output is rejected')
expect(normalizeDrill('nope', abapRequest) === null, 'Non-object model output is rejected')

expect(readCodeReviewRequest({ question: { prompt: 'Write a method that aggregates sales lines.' }, language: 'ABAP', code: '' }) === null, 'Empty code is not reviewed')
const review = normalizeCodeReview({
  verdict: 'PARTIALLY_CORRECT',
  score: 14,
  summary: 'Aggregation works but ignores empty input tables.',
  issues: ['No check for initial table'],
})!
expect(review.verdict === 'partially_correct' && review.score === 10, 'Review verdict normalised and score clamped')
expect(normalizeCodeReview({ verdict: 'x', score: 3, summary: 'short' }) === null, 'Too-short summaries are rejected')
expect(normalizeCodeReview({ verdict: 'weird', score: 2, summary: 'Stub only, nothing implemented yet.' })!.verdict === 'incomplete', 'Unknown verdict falls back to incomplete')

console.log('practice drill normalizer checks passed')

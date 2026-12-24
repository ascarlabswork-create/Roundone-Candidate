import { browserRuntime, languageId } from './codingLanguages.ts'
import { parseCodeReview, parseGeneratedDrill } from './drillSpec.ts'
import { buildSkillDrillCards, drillPath, rankInterviewTypes } from './personalizeDrills.ts'

function expect(condition: boolean, message: string) {
  if (!condition) throw new Error(message)
}

const criteria = [
  { label: 'Correct approach', keywords: ['loop'] },
  { label: 'Edge cases', keywords: ['empty'] },
]

// Any skill gets a card — technical, non-technical, and newly added — without a hint list.
const cards = buildSkillDrillCards(['ABAP', 'Negotiation', 'Excel', 'abap ', 'Kubernetes', 'Quantum Annealing', ''])
expect(cards.map((card) => card.skill).join('|') === 'ABAP|Negotiation|Excel|Kubernetes|Quantum Annealing', 'Every distinct skill becomes a card')
expect(cards.filter((card) => card.recommended).length === 3, 'First three skills are recommended')
expect(drillPath({ skill: 'C#' }) === '/candidate/practice/drill?skill=C%23', 'Drill path encodes the skill')
expect(rankInterviewTypes('Product')[0] === 'Product', 'Preferred interview type comes first')
expect(
  drillPath({ skill: 'ABAP', topic: 'ABAP Objects', difficulty: 'advanced', open: true }) ===
    '/candidate/practice/drill?skill=ABAP&topic=ABAP+Objects&difficulty=advanced&open=1',
  'Drill path can point at one specific saved drill',
)

// Language registry: no fixed list; only JS/Python execute.
expect(languageId('C++') === 'cpp' && languageId('Objective-C') === 'objective-c', 'Any label maps to an id')
expect(browserRuntime('python') === 'python' && browserRuntime('js') === 'javascript', 'JS and Python execute')
expect(browserRuntime('abap') === null && browserRuntime('typescript') === null && browserRuntime('cpp') === null, 'Other languages do not pretend to execute')

expect(parseGeneratedDrill({ error: 'timeout' }) === null, 'Errors do not produce a drill')
expect(parseGeneratedDrill({ drill: { skill: 'ABAP', questions: [] } }) === null, 'Empty drills are rejected, not padded')

const abap = parseGeneratedDrill({
  drill: {
    skill: 'ABAP',
    topic: 'Internal tables',
    category: 'Coding',
    difficulty: 'advanced',
    duration_min: 15,
    summary: 'ABAP drill',
    checklist: ['Check sy-subrc'],
    languages: [{ id: 'abap', label: 'ABAP' }],
    questions: [
      {
        id: 'q1',
        title: 'Aggregate sales',
        prompt: 'Aggregate sales lines per customer.',
        kind: 'coding',
        difficulty: 'advanced',
        languages: ['abap', 'javascript'],
        function_name: 'aggregate_sales',
        starters: { abap: 'METHOD aggregate_sales.\nENDMETHOD.', javascript: 'function x() {}' },
        tests: [],
        sections: [],
        evaluation_criteria: criteria,
        follow_up: '',
        model_outline: '',
      },
      {
        id: 'q2',
        title: 'Hashed vs sorted tables',
        prompt: 'When would you use a hashed table over a sorted table?',
        kind: 'conceptual',
        difficulty: 'advanced',
        languages: [],
        function_name: '',
        starters: {},
        tests: [],
        sections: [{ key: 'answer', label: 'Answer', placeholder: '' }],
        evaluation_criteria: criteria,
      },
    ],
  },
})!
expect(abap.questions[0].languages.join(',') === 'abap', 'Starters for languages outside the drill are ignored')
expect(abap.languages.length === 1 && abap.languages[0].label === 'ABAP', 'Drill languages come from the AI, not a default')
expect(abap.questions[1].kind === 'conceptual' && abap.questions[1].starters && Object.keys(abap.questions[1].starters).length === 0, 'Conceptual question has no editor')

const sales = parseGeneratedDrill({
  drill: {
    skill: 'Negotiation',
    category: 'Scenarios',
    difficulty: 'intermediate',
    languages: [],
    questions: [
      {
        id: 'q1',
        title: 'Supplier price increase',
        prompt: 'A supplier wants +12%. Plan the negotiation.',
        kind: 'scenario',
        sections: [
          { key: 'prep', label: 'Preparation', placeholder: '' },
          { key: 'opening', label: 'Opening', placeholder: '' },
        ],
        evaluation_criteria: criteria,
      },
      { id: 'q2', title: 'Fake coding', prompt: 'Write code', kind: 'coding', evaluation_criteria: criteria },
    ],
  },
})!
expect(sales.questions[0].kind === 'scenario' && sales.questions[0].sections.length === 2, 'Scenario keeps AI sections')
expect(sales.questions[1].kind === 'conceptual', 'Coding without starters is downgraded to a written answer')
expect(sales.languages.length === 0, 'Non-technical drills show no language picker')

const python = parseGeneratedDrill({
  drill: {
    skill: 'Python',
    languages: [{ id: 'python', label: 'Python' }],
    questions: [
      {
        title: 'Merge windows',
        prompt: 'Merge overlapping windows.',
        kind: 'coding',
        languages: ['python'],
        function_name: 'merge_windows',
        starters: { python: 'def merge_windows(w):\n    pass' },
        tests: [{ id: 't1', label: 'overlap', args: [[[1, 3], [2, 4]]], expected: [[1, 4]] }],
        evaluation_criteria: criteria,
      },
    ],
  },
})!
expect(python.questions[0].tests.length === 1 && python.questions[0].functionName === 'merge_windows', 'Testable Python keeps tests')
expect(python.questions[0].id === 'q1', 'Missing ids are filled in')

expect(parseCodeReview({ review: { verdict: 'likely_correct', score: 11, summary: 'ok' } }) === null, 'Out-of-range review scores are rejected')
const review = parseCodeReview({ review: { verdict: 'incorrect', score: 3, summary: 'Misses the empty-table case.', edge_cases: ['Empty table'] } })!
expect(review.verdict === 'incorrect' && review.edgeCases[0] === 'Empty table', 'Review fields are mapped')

console.log('drill spec checks passed')

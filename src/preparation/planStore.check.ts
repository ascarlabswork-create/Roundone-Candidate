const memory = new Map<string, string>()
const localStorage = {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => {
    memory.set(key, value)
  },
}
;(globalThis as { localStorage?: unknown; window?: unknown }).localStorage = localStorage
;(globalThis as { window?: unknown }).window = { localStorage }

const { listPlans, openPlan, readActivePlan, savePlan, deletePlan } = await import('./planStore.ts')
const { parsePreparationResult } = await import('./aiModel.ts')

function expect(condition: boolean, message: string) {
  if (!condition) throw new Error(message)
}

const result = parsePreparationResult({
  profile_summary: 'This plan prepares a backend engineer for technical interviews on Java services.',
  alignment: { status: 'aligned', note: '' },
  topics: [
    {
      topic: 'Java',
      source: 'skill',
      priority: 'high',
      why: 'Java fundamentals appear throughout this technical round.',
      subtopics: [{ name: 'Collections', objective: 'Compare list implementations.', minutes: 30, kind: 'learn' }],
    },
  ],
  focus_areas: [{ area: 'Collections', why: 'Frequent.', sample_question: 'When do you use a Set?', topic: 'Java', source: 'plan' }],
  practice_recommendations: [{ topic: 'Java', question_count: 5, difficulty: 'intermediate', reason: 'Core skill.' }],
})!

function plan(userPlanId: string, role: string) {
  const now = new Date().toISOString()
  return {
    version: 2 as const,
    planId: userPlanId,
    input: { targetRole: role, experienceLevel: 'Junior', skills: ['Java'], interviewType: 'Technical', resumeText: 'should not persist' },
    result,
    generatedAt: now,
    lastOpenedAt: now,
    completed: ['java::collections'],
    settings: { minutesPerDay: 90, interviewDate: '2026-12-30' },
    details: {},
  }
}

savePlan('user-a', plan('p1', 'Backend Engineer'))
savePlan('user-b', plan('p2', 'ICU Nurse'))
expect(readActivePlan('user-a')?.input.targetRole === 'Backend Engineer', 'Each candidate reads their own plan')
expect(readActivePlan('user-b')?.input.targetRole === 'ICU Nurse', 'Plans do not leak across candidates')
expect(readActivePlan('user-a')?.input.resumeText === '', 'Background text is not stored')
expect(readActivePlan('user-a')?.completed.includes('java::collections') === true, 'Progress is stored with the plan')
expect(readActivePlan('user-a')?.settings.minutesPerDay === 90, 'Study settings are stored with the plan')

savePlan('user-a', plan('p3', 'Data Engineer'))
expect(listPlans('user-a').length === 2, 'A candidate can keep more than one plan')
expect(readActivePlan('user-a')?.planId === 'p3', 'The latest save becomes active')
expect(openPlan('user-a', 'p1')?.planId === 'p1', 'An earlier plan can be resumed')
deletePlan('user-a', 'p1')
expect(listPlans('user-a').every((item) => item.planId !== 'p1'), 'A plan can be removed')
expect(readActivePlan('user-b')?.planId === 'p2', 'Removing one candidate plan leaves the other candidate untouched')

console.log('planStore checks passed')

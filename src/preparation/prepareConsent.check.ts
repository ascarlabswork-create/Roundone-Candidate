import {
  backgroundConsentRequired,
  preparationBlocker,
  preparationRequestInput,
  type PreparationInput,
} from './aiModel.ts'
import { prepareConsentError } from '../../supabase/functions/assist-matching/prepareConsent.ts'

function expect(condition: boolean, message: string) {
  if (!condition) throw new Error(message)
}

const BACKGROUND = 'Five years building Spring Boot services and React dashboards for fintech teams.'

function input(overrides: Partial<PreparationInput>): PreparationInput {
  return {
    targetRole: '',
    experienceLevel: 'Mid-level',
    skills: [],
    interviewType: 'Technical',
    resumeText: '',
    ...overrides,
  }
}

const withSkills = input({ skills: ['Java', 'Spring Boot'] })
const withRole = input({ targetRole: 'Backend Engineer' })
const nothing = input({})

const cases: Array<{ name: string; value: PreparationInput; consent: boolean; blocker: ReturnType<typeof preparationBlocker>; sendsBackground: boolean }> = [
  { name: 'skills, empty background, no consent', value: withSkills, consent: false, blocker: null, sendsBackground: false },
  { name: 'skills, empty background, consent', value: withSkills, consent: true, blocker: null, sendsBackground: false },
  { name: 'role only, empty background, no consent', value: withRole, consent: false, blocker: null, sendsBackground: false },
  { name: 'skills, whitespace background, no consent', value: { ...withSkills, resumeText: '  \n ' }, consent: false, blocker: null, sendsBackground: false },
  { name: 'skills, filled background, no consent', value: { ...withSkills, resumeText: BACKGROUND }, consent: false, blocker: 'needs_consent', sendsBackground: false },
  { name: 'skills, filled background, consent', value: { ...withSkills, resumeText: BACKGROUND }, consent: true, blocker: null, sendsBackground: true },
  { name: 'background only, no consent', value: { ...nothing, resumeText: BACKGROUND }, consent: false, blocker: 'needs_consent', sendsBackground: false },
  { name: 'background only, consent', value: { ...nothing, resumeText: BACKGROUND }, consent: true, blocker: null, sendsBackground: true },
  { name: 'short background only, consent', value: { ...nothing, resumeText: 'Java dev' }, consent: true, blocker: 'needs_input', sendsBackground: true },
  { name: 'nothing, no consent', value: nothing, consent: false, blocker: 'needs_input', sendsBackground: false },
  { name: 'nothing, consent', value: nothing, consent: true, blocker: 'needs_input', sendsBackground: false },
]

for (const testCase of cases) {
  const blocker = preparationBlocker(testCase.value, testCase.consent)
  expect(blocker === testCase.blocker, `${testCase.name}: expected ${testCase.blocker}, got ${blocker}`)

  const payload = preparationRequestInput(testCase.value, testCase.consent)
  expect((payload.resumeText.length > 0) === testCase.sendsBackground, `${testCase.name}: background sent only with consent`)
  expect(payload.backgroundConsent === testCase.sendsBackground, `${testCase.name}: consent flag matches what is sent`)
  expect(payload.skills.join() === testCase.value.skills.join(), `${testCase.name}: skills always sent`)
  expect(payload.targetRole === testCase.value.targetRole.trim(), `${testCase.name}: role always sent`)

  // Whatever the client is allowed to send, the server must accept the consent part.
  if (blocker !== 'needs_consent') {
    expect(prepareConsentError(payload.resumeText, payload.backgroundConsent) === null, `${testCase.name}: server accepts client payload`)
  }
  // The client rule and the server rule agree on the raw input.
  const clientNeedsConsent = blocker === 'needs_consent'
  const serverRejects = prepareConsentError(testCase.value.resumeText, testCase.consent) === 'consent_required'
  expect(clientNeedsConsent === serverRejects, `${testCase.name}: client and server agree`)
}

expect(!backgroundConsentRequired(withSkills), 'Empty background does not require consent')
expect(backgroundConsentRequired({ ...withSkills, resumeText: 'x' }), 'Any background text requires consent')

console.log('prepareConsent client checks passed')

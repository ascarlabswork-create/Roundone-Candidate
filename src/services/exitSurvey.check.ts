import {
  EXIT_SURVEY_QUESTIONS,
  exitSurveyEmail,
  isAllowedSurveyOrigin,
  sanitizeExitSurveyAnswers,
} from '../../supabase/functions/exit-survey/survey.ts'

function expect(condition: boolean, message: string) {
  if (!condition) throw new Error(message)
}

const valid = {
  source: 'google',
  reasons: ['price', 'slots', 'price', 'made_up'],
  features: ['live_mock', 'job_match'],
  rating: 7,
  liked: '  The AI practice  ',
  improve: '',
  return: 'maybe',
  extra: 'ignored',
}
const cleaned = sanitizeExitSurveyAnswers('candidate', valid)
expect(cleaned !== null, 'complete candidate answers are accepted')
expect(JSON.stringify(cleaned?.reasons) === JSON.stringify(['price', 'slots']), 'unknown and duplicate options are dropped')
expect(cleaned?.liked === 'The AI practice', 'text is trimmed')
expect(!('improve' in (cleaned ?? {})) && !('extra' in (cleaned ?? {})), 'empty text and unknown keys are dropped')

expect(sanitizeExitSurveyAnswers('candidate', { ...valid, rating: 11 }) === null, 'rating outside 1-10 fails a required question')
expect(sanitizeExitSurveyAnswers('candidate', { ...valid, reasons: [] }) === null, 'required reasons are enforced')
expect(
  (sanitizeExitSurveyAnswers('candidate', { ...valid, reasons: ['price', 'slots', 'tech', 'privacy'] })?.reasons as string[])
    .length === 3,
  'multi-select is capped at its max',
)
expect(sanitizeExitSurveyAnswers('interviewer', { ...valid, reasons: ['few_bookings'] }) !== null, 'interviewer reasons validate')
expect(sanitizeExitSurveyAnswers('interviewer', valid) === null, 'candidate-only reasons do not satisfy the interviewer survey')
expect(sanitizeExitSurveyAnswers('candidate', 'nope') === null, 'non-object answers are rejected')

for (const app of ['candidate', 'interviewer'] as const) {
  const ids = EXIT_SURVEY_QUESTIONS[app].map((question) => question.id)
  expect(new Set(ids).size === ids.length, `${app} question ids are unique`)
}

expect(isAllowedSurveyOrigin('https://jobround.ai'), 'production candidate origin allowed')
expect(isAllowedSurveyOrigin('https://experts.jobround.ai'), 'production interviewer origin allowed')
expect(isAllowedSurveyOrigin('http://localhost:5173'), 'local dev allowed')
expect(!isAllowedSurveyOrigin('https://jobround.ai.evil.com'), 'look-alike host rejected')
expect(!isAllowedSurveyOrigin('http://jobround.ai'), 'plain http production rejected')
expect(!isAllowedSurveyOrigin('https://jobround.ai/path'), 'origin with a path rejected')

const email = exitSurveyEmail('interviewer', 'https://experts.jobround.ai/interviewer/exit-survey?token=a&b="x"', 'https://experts.jobround.ai')
expect(email.subject === 'Your jobround.ai interviewer account has been deleted', 'interviewer subject')
expect(email.html.includes('token=a&#38;b=&#34;x&#34;'), 'survey URL is HTML-escaped')

console.log('exitSurvey.check passed')

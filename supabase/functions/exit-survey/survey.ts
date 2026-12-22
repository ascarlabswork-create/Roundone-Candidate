export type ExitSurveyApp = 'candidate' | 'interviewer'

export type ExitSurveyOption = { id: string; label: string }

export type ExitSurveyQuestion =
  | { id: string; kind: 'single'; title: string; hint?: string; required: boolean; options: ExitSurveyOption[] }
  | { id: string; kind: 'multi'; title: string; hint?: string; required: boolean; max: number; options: ExitSurveyOption[] }
  | { id: string; kind: 'rating'; title: string; hint?: string; required: boolean; low: string; high: string }
  | { id: string; kind: 'text'; title: string; hint?: string; required: boolean; placeholder: string }

export type ExitSurveyAnswers = Record<string, string | string[] | number>

const TEXT_MAX = 2000

const RATING_QUESTION: ExitSurveyQuestion = {
  id: 'rating',
  kind: 'rating',
  title: 'Overall, how would you rate jobround.ai?',
  required: true,
  low: 'Poor',
  high: 'Excellent',
}

const RETURN_QUESTION: ExitSurveyQuestion = {
  id: 'return',
  kind: 'single',
  title: 'Would you use jobround.ai again in the future?',
  required: true,
  options: [
    { id: 'yes', label: 'Yes, probably' },
    { id: 'maybe', label: 'Maybe, if things change' },
    { id: 'no', label: 'No' },
  ],
}

export const EXIT_SURVEY_QUESTIONS: Record<ExitSurveyApp, ExitSurveyQuestion[]> = {
  candidate: [
    {
      id: 'source',
      kind: 'single',
      title: 'How did you first hear about jobround.ai?',
      required: true,
      options: [
        { id: 'google', label: 'Google search' },
        { id: 'linkedin', label: 'LinkedIn' },
        { id: 'instagram_youtube', label: 'Instagram or YouTube' },
        { id: 'friend', label: 'A friend or colleague' },
        { id: 'college', label: 'College or placement cell' },
        { id: 'other', label: 'Somewhere else' },
      ],
    },
    {
      id: 'reasons',
      kind: 'multi',
      title: 'What made you delete your account?',
      hint: 'Pick up to 3.',
      required: true,
      max: 3,
      options: [
        { id: 'got_job', label: 'I got the job or finished preparing' },
        { id: 'price', label: 'Mock interviews cost too much' },
        { id: 'no_interviewer', label: 'No interviewer matched my role or skills' },
        { id: 'slots', label: 'Interview slots didn’t fit my schedule' },
        { id: 'session_quality', label: 'Live mock interviews weren’t what I expected' },
        { id: 'ai_quality', label: 'AI practice or feedback wasn’t helpful' },
        { id: 'tech', label: 'Video, audio or other technical problems' },
        { id: 'hard_to_use', label: 'The site was hard to use' },
        { id: 'privacy', label: 'Privacy or data concerns' },
        { id: 'exploring', label: 'I was only exploring' },
        { id: 'other', label: 'Something else' },
      ],
    },
    {
      id: 'features',
      kind: 'multi',
      title: 'Which features did you try?',
      hint: 'Select all that apply.',
      required: false,
      max: 7,
      options: [
        { id: 'live_mock', label: 'Live mock interviews' },
        { id: 'ai_practice', label: 'AI practice interviews' },
        { id: 'job_match', label: 'Job Match' },
        { id: 'ats_check', label: 'ATS resume check' },
        { id: 'resume_studio', label: 'Resume Studio' },
        { id: 'progress', label: 'Progress and feedback' },
        { id: 'none', label: 'None — I left before trying' },
      ],
    },
    RATING_QUESTION,
    {
      id: 'liked',
      kind: 'text',
      title: 'What worked well for you?',
      required: false,
      placeholder: 'Anything you found useful…',
    },
    {
      id: 'improve',
      kind: 'text',
      title: 'What should we fix or add first?',
      hint: 'Especially anything that stopped you from continuing.',
      required: false,
      placeholder: 'Be as blunt as you like…',
    },
    RETURN_QUESTION,
  ],
  interviewer: [
    {
      id: 'source',
      kind: 'single',
      title: 'How did you first hear about jobround.ai?',
      required: true,
      options: [
        { id: 'google', label: 'Google search' },
        { id: 'linkedin', label: 'LinkedIn' },
        { id: 'instagram_youtube', label: 'Instagram or YouTube' },
        { id: 'colleague', label: 'A colleague or another interviewer' },
        { id: 'team', label: 'The jobround.ai team reached out' },
        { id: 'other', label: 'Somewhere else' },
      ],
    },
    {
      id: 'reasons',
      kind: 'multi',
      title: 'What made you delete your interviewer account?',
      hint: 'Pick up to 3.',
      required: true,
      max: 3,
      options: [
        { id: 'few_bookings', label: 'Not enough bookings' },
        { id: 'earnings', label: 'Earnings or pricing didn’t work for me' },
        { id: 'payouts', label: 'Payouts were slow or unclear' },
        { id: 'verification', label: 'Verification took too long' },
        { id: 'scheduling', label: 'Managing availability was hard' },
        { id: 'candidates', label: 'Candidates were unprepared or didn’t show up' },
        { id: 'tech', label: 'Video, audio or other technical problems' },
        { id: 'time', label: 'I don’t have time to interview right now' },
        { id: 'privacy', label: 'Privacy or data concerns' },
        { id: 'other', label: 'Something else' },
      ],
    },
    {
      id: 'features',
      kind: 'multi',
      title: 'Which parts did you use?',
      hint: 'Select all that apply.',
      required: false,
      max: 7,
      options: [
        { id: 'bookings', label: 'Booking requests' },
        { id: 'calendar', label: 'Calendar and availability' },
        { id: 'services', label: 'Services and pricing' },
        { id: 'interview_room', label: 'Interview room' },
        { id: 'feedback', label: 'Candidate feedback and reviews' },
        { id: 'earnings', label: 'Earnings' },
        { id: 'none', label: 'None — I left before my first interview' },
      ],
    },
    RATING_QUESTION,
    {
      id: 'liked',
      kind: 'text',
      title: 'What worked well for you as an interviewer?',
      required: false,
      placeholder: 'Anything you found useful…',
    },
    {
      id: 'improve',
      kind: 'text',
      title: 'What should we fix or add first?',
      hint: 'Especially anything that stopped you from continuing.',
      required: false,
      placeholder: 'Be as blunt as you like…',
    },
    RETURN_QUESTION,
  ],
}

/** Keeps only known questions and options; null when a required answer is missing. */
export function sanitizeExitSurveyAnswers(app: ExitSurveyApp, raw: unknown): ExitSurveyAnswers | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const input = raw as Record<string, unknown>
  const answers: ExitSurveyAnswers = {}
  for (const question of EXIT_SURVEY_QUESTIONS[app]) {
    const value = input[question.id]
    if (question.kind === 'single') {
      if (typeof value === 'string' && question.options.some((option) => option.id === value)) answers[question.id] = value
    } else if (question.kind === 'multi') {
      if (Array.isArray(value)) {
        const picked = [...new Set(value)].filter(
          (item): item is string => typeof item === 'string' && question.options.some((option) => option.id === item),
        )
        if (picked.length > 0) answers[question.id] = picked.slice(0, question.max)
      }
    } else if (question.kind === 'rating') {
      if (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 10) answers[question.id] = value
    } else if (typeof value === 'string' && value.trim()) {
      answers[question.id] = value.trim().slice(0, TEXT_MAX)
    }
    if (question.required && answers[question.id] === undefined) return null
  }
  return answers
}

const ALLOWED_HOSTS = new Set(['jobround.ai', 'www.jobround.ai', 'experts.jobround.ai', 'www.experts.jobround.ai'])

export function isAllowedSurveyOrigin(origin: string) {
  try {
    const url = new URL(origin)
    if (url.origin !== origin) return false
    if (url.protocol === 'https:' && ALLOWED_HOSTS.has(url.hostname)) return true
    return url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1')
  } catch {
    return false
  }
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`)
}

export function exitSurveyEmail(app: ExitSurveyApp, surveyUrl: string, origin: string) {
  const accountLabel = app === 'interviewer' ? 'interviewer account' : 'account'
  const url = escapeHtml(surveyUrl)
  const site = escapeHtml(origin)
  const siteLabel = escapeHtml(origin.replace(/^https?:\/\//, ''))
  const subject = `Your jobround.ai ${accountLabel} has been deleted`
  const html = `<!DOCTYPE html><html><body style="margin:0;background:#f1f5f9;font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#0f172a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;padding:36px 32px">
<tr><td>
<p style="margin:0 0 20px;font-size:14px;font-weight:700;letter-spacing:0.04em;color:#4f46e5">jobround.ai</p>
<h1 style="margin:0 0 20px;font-size:26px;line-height:1.25">Your ${accountLabel} has been deleted</h1>
<p style="margin:0 0 14px;font-size:16px;line-height:1.6">Hi there,</p>
<p style="margin:0 0 14px;font-size:16px;line-height:1.6">This confirms that your jobround.ai ${accountLabel} was deleted. Your profile and personal details have been removed. Some booking and payment records are kept only where the law requires it.</p>
<p style="margin:0 0 24px;font-size:16px;line-height:1.6">Could you spare two minutes to tell us why you left? Your answers are anonymous and go straight to the team building jobround.ai.</p>
<p style="margin:0 0 28px"><a href="${url}" style="display:inline-block;padding:14px 26px;background:#0f172a;color:#ffffff;text-decoration:none;border-radius:12px;font-weight:600;font-size:16px">Take the 2-minute survey</a></p>
<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#334155">Changed your mind? You’re welcome back anytime at <a href="${site}" style="color:#4f46e5">${siteLabel}</a>.</p>
<p style="margin:24px 0 0;padding-top:18px;border-top:1px solid #e2e8f0;font-size:13px;line-height:1.6;color:#64748b">Didn’t delete your account? Contact <a href="mailto:support@jobround.ai" style="color:#64748b">support@jobround.ai</a> right away.<br>This survey link works for 30 days.</p>
</td></tr></table>
</td></tr></table>
</body></html>`
  return { subject, html }
}

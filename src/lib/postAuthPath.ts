/** Default landing after sign-in when no deep link was requested. */
export const CANDIDATE_HOME_PATH = '/'

/** First-time role/skills setup — only when Home decides intent is missing. */
export const CANDIDATE_WELCOME_PATH = '/candidate/welcome'

/**
 * Booking and other deep links stay as-is.
 * Bare home (`/`) stays on `/` so ready users never flash `/candidate/welcome`.
 * HomePage sends incomplete accounts to welcome when needed.
 */
export function postAuthPath(value: string | null) {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) {
    return CANDIDATE_HOME_PATH
  }
  if (value === '/candidate' || value === '/candidate/') {
    return CANDIDATE_HOME_PATH
  }
  return value
}

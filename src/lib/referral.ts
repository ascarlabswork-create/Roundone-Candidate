const STORAGE_KEY = 'jobround.candidate.referral_code'

const UUID_RE =
  /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i

export function normalizeReferralCode(value: string | null | undefined) {
  const raw = value?.trim().toLowerCase() ?? ''
  if (!UUID_RE.test(raw)) return ''
  const hex = raw.replace(/-/g, '')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export function rememberReferralCode(value: string | null | undefined) {
  const code = normalizeReferralCode(value)
  if (!code || typeof sessionStorage === 'undefined') return
  sessionStorage.setItem(STORAGE_KEY, code)
}

export function readRememberedReferralCode() {
  if (typeof sessionStorage === 'undefined') return ''
  return normalizeReferralCode(sessionStorage.getItem(STORAGE_KEY))
}

export function candidateReferralDisplay(userId: string) {
  return userId.replace(/-/g, '').slice(0, 8).toUpperCase()
}

export function candidateInviteUrl(userId: string) {
  const origin = typeof window === 'undefined' ? 'https://jobround.ai' : window.location.origin
  const params = new URLSearchParams({ ref: userId })
  return `${origin}/candidate/register?${params}`
}

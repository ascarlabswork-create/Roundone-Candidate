/**
 * Background text is optional. Sharing it needs explicit consent; role, level, round and skills do not.
 * Mirrors src/preparation/aiModel.ts preparationBlocker.
 */
export function prepareConsentError(resumeText: string, consent: unknown): "consent_required" | null {
  return resumeText.trim().length > 0 && consent !== true ? "consent_required" : null
}

export function readPrepareConsent(body: Record<string, unknown>, inputRow: Record<string, unknown>): boolean {
  const value = inputRow.backgroundConsent ?? inputRow.background_consent ?? body.background_consent
  return value === true
}

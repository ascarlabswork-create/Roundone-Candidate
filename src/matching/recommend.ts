import type { MatchingPreferences } from '../types.ts'
import { listPublicServicesFor } from '../services/interviewerPublic.ts'
import { resolveMatchingCandidateSkills } from './candidateSkills.ts'
import { applyPublicServices, type MatchingCatalogPerson } from './catalog.ts'
import type { MatchResult } from '../types.ts'
import type { BookingReadiness } from './bookingReadiness.ts'
import { describeBookingReadiness } from './liveAvailability.ts'
import { dedupeSkills } from './skills.ts'
import {
  matchInterviewersBySkills,
  skillMatchRowToCatalogPerson,
  skillMatchRowToMatchResult,
} from '../services/skillMatch.ts'

/** Top skill-compatible matches shown on Find → Matches. */
export const MATCHING_RESULT_LIMIT = 5

export type RecommendedMatch = {
  interviewer: MatchingCatalogPerson
  match: MatchResult
  /** Final candidate skill set used for this recommendation. */
  candidateSkills: string[]
  /** Separate from the skill score. Missing service or slots does not remove the match. */
  booking: BookingReadiness
}

/**
 * Resolve skills for the match RPC without blocking on profile/resume when the
 * Find form already provided an explicit skill list.
 */
async function skillsForRecommendation(sessionSkills: string[]): Promise<string[]> {
  const typed = dedupeSkills(sessionSkills)
  if (typed.length > 0) return typed
  return resolveMatchingCandidateSkills(sessionSkills)
}

/**
 * Skill-only recommendations via secure match_interviewers_by_skills RPC.
 * Returns as soon as skill matches + services are ready. Booking readiness is
 * filled in as `checking` — call `enrichRecommendedBooking` to finish it.
 */
export async function recommendMatchedInterviewers(
  prefs: MatchingPreferences,
  _displayTimezone?: string | null,
): Promise<RecommendedMatch[]> {
  const candidateSkills = await skillsForRecommendation(prefs.skills)
  if (candidateSkills.length === 0) return []

  let rows
  try {
    rows = await matchInterviewersBySkills(candidateSkills)
  } catch (error) {
    console.error('skill match RPC failed', error)
    throw new Error('Unable to load interviewers. Please try again.')
  }

  const limited = rows.slice(0, MATCHING_RESULT_LIMIT)
  let services: Awaited<ReturnType<typeof listPublicServicesFor>> = []
  try {
    services = await listPublicServicesFor(limited.map((row) => row.interviewerProfileId))
  } catch (error) {
    console.error('match service lookup failed', error)
  }

  return limited.map((row) => {
    const interviewer = applyPublicServices(
      skillMatchRowToCatalogPerson(row),
      services.filter((service) => service.interviewerProfileId === row.interviewerProfileId),
    )
    return {
      interviewer,
      match: skillMatchRowToMatchResult(row),
      candidateSkills,
      booking: 'checking' as const,
    }
  })
}

/** Fill booking readiness after skill matches are already on screen. */
export async function enrichRecommendedBooking(
  recommended: RecommendedMatch[],
  prefs: MatchingPreferences,
  displayTimezone?: string | null,
): Promise<RecommendedMatch[]> {
  if (recommended.length === 0) return recommended

  const booking = await Promise.all(
    recommended.map(async (item) => {
      try {
        return await describeBookingReadiness(item.interviewer, prefs, displayTimezone)
      } catch (error) {
        console.error('booking readiness failed', item.interviewer.id, error)
        return 'no_availability' as BookingReadiness
      }
    }),
  )

  return recommended.map((item, index) => ({
    ...item,
    booking: booking[index] ?? 'no_availability',
  }))
}

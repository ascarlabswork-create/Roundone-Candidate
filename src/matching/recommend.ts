import type { MatchingPreferences } from '../types.ts'
import { getPublicInterviewersByIds, listPublicServicesFor } from '../services/interviewerPublic.ts'
import { resolveMatchingCandidateSkills } from './candidateSkills.ts'
import { applyPublicServices, type MatchingCatalogPerson } from './catalog.ts'
import type { MatchResult } from '../types.ts'
import type { BookingReadiness } from './bookingReadiness.ts'
import { describeBookingReadiness } from './liveAvailability.ts'
import { getOwnInterviewerProfileId } from '../services/ownInterviewer.ts'
import { dedupeSkills } from './skills.ts'
import {
  matchInterviewersBySkills,
  skillMatchRowToCatalogPerson,
  skillMatchRowToMatchResult,
} from '../services/skillMatch.ts'

/** Top skill-compatible matches shown on Find → Matches. */
export const MATCHING_RESULT_LIMIT = 5

/** How many skill-ranked rows to availability-check before filling the result list. */
const MATCHING_AVAILABILITY_SCAN_LIMIT = 30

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
 * Skill-ranked recommendations via match_interviewers_by_skills.
 * Returns quickly with `booking: 'checking'`. Call `enrichRecommendedBooking`
 * to keep only interviewers who currently have a bookable open slot.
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

  // Dual-persona safety net: never recommend the signed-in user's own interviewer profile.
  const ownInterviewerId = await getOwnInterviewerProfileId().catch(() => null)
  if (ownInterviewerId) {
    rows = rows.filter((row) => row.interviewerProfileId !== ownInterviewerId)
  }

  // Book uses interviewer_public_directory. Skill RPC can still return unlisted
  // profiles with slots — hide those so Home/Find never offer a dead Book link.
  rows = rows.filter((row) => row.isListed)
  const directory = await getPublicInterviewersByIds(rows.map((row) => row.interviewerProfileId))
  rows = rows.filter((row) => directory.has(row.interviewerProfileId))

  const scan = rows.slice(0, MATCHING_AVAILABILITY_SCAN_LIMIT)
  if (scan.length === 0) return []

  let services: Awaited<ReturnType<typeof listPublicServicesFor>> = []
  try {
    services = await listPublicServicesFor(scan.map((row) => row.interviewerProfileId))
  } catch (error) {
    console.error('match service lookup failed', error)
  }

  return scan.map((row) => {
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

/**
 * Fill booking readiness after skill matches are on screen, then keep only
 * bookable interviewers so Find → Matches never offers an empty calendar.
 */
export async function enrichRecommendedBooking(
  recommended: RecommendedMatch[],
  prefs: MatchingPreferences,
  displayTimezone?: string | null,
): Promise<RecommendedMatch[]> {
  if (recommended.length === 0) return recommended

  const directory = await getPublicInterviewersByIds(recommended.map((item) => item.interviewer.id))

  const booking = await Promise.all(
    recommended.map(async (item) => {
      if (!directory.has(item.interviewer.id)) return 'no_availability' as BookingReadiness
      try {
        return await describeBookingReadiness(item.interviewer, prefs, displayTimezone)
      } catch (error) {
        console.error('booking readiness failed', item.interviewer.id, error)
        return 'no_availability' as BookingReadiness
      }
    }),
  )

  return recommended
    .map((item, index) => ({
      ...item,
      booking: booking[index] ?? 'no_availability',
    }))
    .filter((item) => item.booking === 'ready')
    .slice(0, MATCHING_RESULT_LIMIT)
}

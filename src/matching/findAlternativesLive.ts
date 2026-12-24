import { supabase } from '../lib/supabase.ts'
import { listPublicMatchingVocabulary, listPublicServicesFor } from '../services/interviewerPublic.ts'
import { matchInterviewersBySkills, skillMatchRowToCatalogPerson } from '../services/skillMatch.ts'
import type { MatchingPreferences } from '../types.ts'
import { MATCHING_AI_FUNCTION } from './aiModel.ts'
import { applyPublicServices, type MatchingCatalogPerson } from './catalog.ts'
import {
  classifyFindOutcome,
  rankRelatedSkills,
  type AvailabilityCheck,
  type FindOutcome,
  type RelatedSkillCandidate,
} from './findAlternatives.ts'
import { inspectAvailabilityFor } from './liveAvailability.ts'
import { MATCHING_RESULT_LIMIT, type RecommendedMatch } from './recommend.ts'
import { skillsMatch } from './skillCanonical.ts'

const RELATED_AI_TIMEOUT_MS = 9_000
const RELATED_SCAN_LIMIT = 12
const RELATED_INTERVIEWER_LIMIT = 3

export type FindResults = {
  bookable: RecommendedMatch[]
  checks: AvailabilityCheck[]
  outcome: FindOutcome
}

/** Calendar-check every skill match; only interviewers with an open slot are offered for booking. */
export async function resolveFindResults(
  recommended: RecommendedMatch[],
  prefs: MatchingPreferences,
  displayTimezone?: string | null,
): Promise<FindResults> {
  const checks = await inspectAvailabilityFor(
    recommended.map((item) => item.interviewer),
    prefs,
    displayTimezone,
  )
  const bookable = recommended
    .map((item, index) => ({ ...item, booking: checks[index]?.readiness ?? 'no_availability' }))
    .filter((item) => item.booking === 'ready')
    .slice(0, MATCHING_RESULT_LIMIT)
  return { bookable, checks, outcome: classifyFindOutcome(checks) }
}

export type RelatedSuggestion = RelatedSkillCandidate & { bookableCount: number }

export type RelatedInterviewer = {
  interviewer: MatchingCatalogPerson
  /** Suggested skills this interviewer covers — never the candidate's own selection. */
  relatedSkills: string[]
}

export type FindAlternatives = {
  suggestions: RelatedSuggestion[]
  interviewers: RelatedInterviewer[]
  /** The related search itself failed (not "nothing related"). */
  failed: boolean
}

async function requestRelatedSkills(skills: string[], vocabulary: string[]) {
  try {
    const call = supabase.functions.invoke(MATCHING_AI_FUNCTION, {
      body: { mode: 'related_skills', skills: skills.slice(0, 12), vocabulary: vocabulary.slice(0, 250) },
    })
    const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), RELATED_AI_TIMEOUT_MS))
    const result = await Promise.race([call, timeout])
    if (!result || result.error) return []
    const list = (result.data as { skills?: unknown } | null)?.skills
    if (!Array.isArray(list)) return []
    return list.flatMap((item) => {
      const row = item && typeof item === 'object' ? (item as Record<string, unknown>) : {}
      const skill = typeof row.skill === 'string' ? row.skill.trim() : ''
      const reason = typeof row.reason === 'string' ? row.reason.trim().slice(0, 100) : ''
      return skill ? [{ skill, reason }] : []
    })
  } catch {
    return []
  }
}

/**
 * Alternatives when nobody matching the selected skills can be booked: related skills that
 * have a bookable interviewer right now, and those interviewers. Selected skills are never changed.
 */
export type MatchedInterviewerSkills = { interviewerId: string; skills: string[]; matchedSkills: string[] }

export function matchedSkillsOf(matches: RecommendedMatch[]): MatchedInterviewerSkills[] {
  return matches.map((item) => ({
    interviewerId: item.interviewer.id,
    skills: item.interviewer.skills,
    matchedSkills: item.match.skillMatch?.matchedSkills ?? [],
  }))
}

export async function loadFindAlternatives(input: {
  selected: string[]
  matched: MatchedInterviewerSkills[]
  prefs: MatchingPreferences
  displayTimezone?: string | null
}): Promise<FindAlternatives> {
  const empty: FindAlternatives = { suggestions: [], interviewers: [], failed: false }
  if (input.selected.length === 0) return empty
  try {
    const vocabulary = (await listPublicMatchingVocabulary()).skills
    const aiSkills = vocabulary.length > 0 ? await requestRelatedSkills(input.selected, vocabulary) : []
    const candidates = rankRelatedSkills({
      selected: input.selected,
      aiSkills,
      matchedInterviewers: input.matched,
      vocabulary,
    })
    if (candidates.length === 0) return empty

    const alreadyMatched = new Set(input.matched.map((item) => item.interviewerId))
    const rows = (await matchInterviewersBySkills(candidates.map((item) => item.skill)))
      .filter((row) => !alreadyMatched.has(row.interviewerProfileId))
      .slice(0, RELATED_SCAN_LIMIT)
    if (rows.length === 0) return empty

    let services: Awaited<ReturnType<typeof listPublicServicesFor>> = []
    try {
      services = await listPublicServicesFor(rows.map((row) => row.interviewerProfileId))
    } catch (error) {
      console.error('related service lookup failed', error)
    }
    const people = rows.map((row) =>
      applyPublicServices(
        skillMatchRowToCatalogPerson(row),
        services.filter((service) => service.interviewerProfileId === row.interviewerProfileId),
      ),
    )
    const checks = await inspectAvailabilityFor(people, input.prefs, input.displayTimezone)

    const bookable: RelatedInterviewer[] = []
    rows.forEach((row, index) => {
      if (checks[index]?.readiness !== 'ready') return
      const relatedSkills = candidates
        .filter((candidate) => row.matchedSkills.some((skill) => skillsMatch(skill, candidate.skill)))
        .map((candidate) => candidate.skill)
      // The RPC may also match on a selected skill alias; only related coverage counts here.
      if (relatedSkills.length === 0) return
      bookable.push({ interviewer: people[index], relatedSkills })
    })

    const suggestions = candidates
      .map((candidate) => ({
        ...candidate,
        bookableCount: bookable.filter((item) => item.relatedSkills.includes(candidate.skill)).length,
      }))
      .filter((candidate) => candidate.bookableCount > 0)
      .slice(0, 6)

    return { suggestions, interviewers: bookable.slice(0, RELATED_INTERVIEWER_LIMIT), failed: false }
  } catch (error) {
    console.error('find alternatives failed', error)
    return { ...empty, failed: true }
  }
}

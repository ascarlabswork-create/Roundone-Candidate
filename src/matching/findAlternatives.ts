import { civilDateForSlot, type UtcBookableSlot } from '../services/bookableSlots.ts'
import type { BookingReadiness } from './bookingReadiness.ts'
import { skillLookupKey, skillsMatch } from './skillCanonical.ts'

/** Live calendar result for one skill-matched interviewer. `failed` means the calendar could not be read. */
export type AvailabilityCheck = {
  interviewerId: string
  readiness: BookingReadiness
  slots: UtcBookableSlot[]
  failed: boolean
}

/**
 * Why Find → Matches shows what it shows. Search errors (the skill match itself failing)
 * are reported before any of these exist.
 */
export type FindOutcome =
  | { kind: 'bookable'; uncheckedCount: number }
  | { kind: 'no_skill_match' }
  | { kind: 'no_open_slots'; matchedCount: number; outsideRangeCount: number; uncheckedCount: number }
  | { kind: 'calendar_error'; matchedCount: number }

export function classifyFindOutcome(checks: AvailabilityCheck[]): FindOutcome {
  if (checks.length === 0) return { kind: 'no_skill_match' }
  const uncheckedCount = checks.filter((check) => check.failed).length
  if (checks.some((check) => check.readiness === 'ready')) return { kind: 'bookable', uncheckedCount }
  if (uncheckedCount === checks.length) return { kind: 'calendar_error', matchedCount: checks.length }
  return {
    kind: 'no_open_slots',
    matchedCount: checks.length,
    outsideRangeCount: checks.filter((check) => check.readiness === 'outside_range').length,
    uncheckedCount,
  }
}

export type AlternativeDate = { date: string; interviewerCount: number }

/** Open dates of skill-matched interviewers whose only slots fall outside the candidate's preferred range. */
export function alternativeDates(checks: AvailabilityCheck[], timeZone: string, limit = 5): AlternativeDate[] {
  const byDate = new Map<string, Set<string>>()
  for (const check of checks) {
    if (check.failed || check.readiness !== 'outside_range') continue
    for (const slot of check.slots) {
      const date = civilDateForSlot(slot, timeZone)
      const people = byDate.get(date) ?? new Set<string>()
      people.add(check.interviewerId)
      byDate.set(date, people)
    }
  }
  return [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(0, limit)
    .map(([date, people]) => ({ date, interviewerCount: people.size }))
}

export type RelatedSkillSource = 'ai' | 'paired' | 'shared_term'

export type RelatedSkillCandidate = { skill: string; reason: string; source: RelatedSkillSource }

/** Words too broad to make two skills related on their own ("Project Management" vs "Product Management"). */
const BROAD_TERMS = new Set([
  'and', 'of', 'the', 'for', 'in', 'with', 'to', 'management', 'development', 'engineering', 'design', 'analysis',
  'testing', 'services', 'service', 'systems', 'system', 'skills', 'basics', 'fundamentals', 'advanced', 'data',
  'business', 'process', 'operations', 'support', 'planning', 'strategy', 'technical', 'tools', 'framework',
])

function terms(skill: string) {
  return skill
    .toLowerCase()
    .split(/[^a-z0-9+#.]+/)
    .map((term) => term.replace(/^\.+|\.+$/g, ''))
    .filter((term) => term.length >= 2 && !BROAD_TERMS.has(term))
}

/**
 * Alternative skills to search, from three live signals — no hard-coded skill tables:
 * the AI pick from platform vocabulary, skills interviewers pair with the candidate's skills,
 * and platform skills sharing a distinctive term. Selected skills (and their aliases) never come back.
 */
export function rankRelatedSkills(input: {
  selected: string[]
  aiSkills: { skill: string; reason: string }[]
  matchedInterviewers: { matchedSkills: string[]; skills: string[] }[]
  vocabulary: string[]
  limit?: number
}): RelatedSkillCandidate[] {
  const isSelected = (skill: string) => input.selected.some((item) => skillsMatch(item, skill))
  const scored = new Map<string, RelatedSkillCandidate & { score: number }>()
  const offer = (skill: string, score: number, reason: string, source: RelatedSkillSource) => {
    const value = skill.trim()
    if (value.length < 2 || isSelected(value)) return
    const key = skillLookupKey(value)
    const existing = scored.get(key)
    if (existing) {
      existing.score += score
      return
    }
    scored.set(key, { skill: value, reason, source, score })
  }

  input.aiSkills.forEach((item, index) => offer(item.skill, 40 - index * 2, item.reason, 'ai'))

  const paired = new Map<string, { skill: string; count: number; anchor: string }>()
  for (const person of input.matchedInterviewers) {
    const anchor = person.matchedSkills[0] ?? input.selected[0] ?? ''
    for (const skill of person.skills) {
      const key = skillLookupKey(skill)
      const entry = paired.get(key) ?? { skill, count: 0, anchor }
      entry.count += 1
      paired.set(key, entry)
    }
  }
  for (const entry of paired.values()) {
    offer(entry.skill, 10 * entry.count, `Interviewers who know ${entry.anchor} also teach it`, 'paired')
  }

  const selectedTerms = new Map<string, string>()
  for (const skill of input.selected) for (const term of terms(skill)) selectedTerms.set(term, skill)
  for (const skill of input.vocabulary) {
    const shared = terms(skill).find((term) => selectedTerms.has(term))
    if (shared) offer(skill, 5, `Close to ${selectedTerms.get(shared)}`, 'shared_term')
  }

  return [...scored.values()]
    .sort((a, b) => b.score - a.score || a.skill.localeCompare(b.skill))
    .slice(0, input.limit ?? 8)
    .map(({ skill, reason, source }) => ({ skill, reason, source }))
}

/** Practice links that keep the candidate's own skills (never the suggestions). */
export function practiceLinks(skills: string[]) {
  const picked = skills.map((skill) => skill.trim()).filter(Boolean).slice(0, 6)
  const interview = new URLSearchParams({ fresh: '1' })
  if (picked.length > 0) interview.set('skills', picked.join(','))
  const drill = new URLSearchParams()
  if (picked[0]) drill.set('skill', picked[0].slice(0, 60))
  return {
    aiPractice: picked[0] ? `/candidate/practice/drill?${drill.toString()}` : '/candidate/practice',
    aiInterview: `/candidate/practice/mock?${interview.toString()}`,
  }
}

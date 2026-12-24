import { INTERVIEW_TYPES, type InterviewType } from '../data/catalogs.ts'

export type SkillDrillCard = {
  key: string
  skill: string
  recommended: boolean
}

function skillKey(skill: string) {
  return skill.trim().toLowerCase().replace(/\s+/g, ' ')
}

/** One drill card per profile skill — technical, non-technical, or newly added alike. */
export function buildSkillDrillCards(skills: string[], limit = 8): SkillDrillCard[] {
  const cards: SkillDrillCard[] = []
  const seen = new Set<string>()
  for (const raw of skills) {
    const skill = raw.trim()
    const key = skillKey(skill)
    if (!key || seen.has(key)) continue
    seen.add(key)
    cards.push({ key, skill, recommended: cards.length < 3 })
    if (cards.length >= limit) break
  }
  return cards
}

/** Interview types for candidates without skills, with their preferred type first. */
export function rankInterviewTypes(preferred: string | null | undefined): InterviewType[] {
  const needle = (preferred ?? '').trim().toLowerCase()
  const match = INTERVIEW_TYPES.find((type) => type.toLowerCase() === needle)
  return match ? [match, ...INTERVIEW_TYPES.filter((type) => type !== match)] : [...INTERVIEW_TYPES]
}

export function drillPath(input: {
  skill?: string
  interviewType?: string
  topic?: string
  difficulty?: string
  open?: boolean
}) {
  const params = new URLSearchParams()
  if (input.skill?.trim()) params.set('skill', input.skill.trim().slice(0, 60))
  if (input.interviewType?.trim()) params.set('type', input.interviewType.trim().slice(0, 60))
  if (input.topic?.trim()) params.set('topic', input.topic.trim().slice(0, 120))
  if (input.difficulty?.trim()) params.set('difficulty', input.difficulty.trim())
  if (input.open) params.set('open', '1')
  return `/candidate/practice/drill?${params.toString()}`
}

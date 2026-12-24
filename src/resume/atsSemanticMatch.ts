import { RESUME_AI_FUNCTION } from './aiModel.ts'
import type { JdMatchResult } from './atsCheck.ts'
import { groundedEvidence, type SemanticSkillVerdict } from './skillEquivalence.ts'

const MODE = 'ats_skill_match'
const TIMEOUT_MS = 16_000
const MAX_SKILLS = 20
const cache = new Map<string, SemanticSkillVerdict[]>()

function hash(value: string) {
  let h = 2166136261
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0).toString(36)
}

/** JD skills the rules could not prove; only these go to the AI pass. */
export function unresolvedSkills(jdMatch: JdMatchResult | null) {
  if (!jdMatch) return []
  return jdMatch.matches.filter((item) => item.kind === 'missing' || item.kind === 'related').slice(0, MAX_SKILLS)
}

export function readSemanticVerdicts(data: unknown, resumeText: string): SemanticSkillVerdict[] {
  const row = data && typeof data === 'object' ? (data as Record<string, unknown>) : {}
  const list = Array.isArray(row.verdicts) ? row.verdicts : []
  const verdicts: SemanticSkillVerdict[] = []
  for (const item of list) {
    const entry = item && typeof item === 'object' ? (item as Record<string, unknown>) : {}
    const skill = typeof entry.skill === 'string' ? entry.skill.trim() : ''
    const kind = entry.kind === 'equivalent' || entry.kind === 'related' || entry.kind === 'not_skill' ? entry.kind : null
    const evidence = typeof entry.evidence === 'string' ? entry.evidence.trim() : ''
    if (!skill || !kind) continue
    if (kind !== 'not_skill' && !groundedEvidence(resumeText, evidence)) continue
    verdicts.push({ skill, kind, evidence, reason: typeof entry.reason === 'string' ? entry.reason.trim().slice(0, 140) : '' })
  }
  return verdicts
}

/** AI check for synonyms, sub-modules, and domain terms the rules missed. Never throws; [] when unavailable. */
export async function requestSemanticVerdicts(input: {
  resumeText: string
  jobDescription: string
  jdMatch: JdMatchResult | null
}): Promise<SemanticSkillVerdict[]> {
  const pending = unresolvedSkills(input.jdMatch)
  if (pending.length === 0 || input.resumeText.trim().length < 80) return []
  const skills = pending.map((item) => ({ skill: item.skill, current: item.kind, evidence: item.evidence ?? '' }))
  const key = hash(`${input.resumeText}\u0000${skills.map((item) => `${item.skill}:${item.current}`).join('|')}`)
  const cached = cache.get(key)
  if (cached) return cached
  try {
    const { supabase } = await import('../lib/supabase.ts')
    const call = supabase.functions.invoke(RESUME_AI_FUNCTION, {
      body: {
        mode: MODE,
        resume_text: input.resumeText.slice(0, 12_000),
        job_context: input.jobDescription.slice(0, 1500),
        skills,
      },
    })
    const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), TIMEOUT_MS))
    const result = await Promise.race([call, timeout])
    if (!result || result.error) return []
    const verdicts = readSemanticVerdicts(result.data, input.resumeText)
    cache.set(key, verdicts)
    return verdicts
  } catch {
    return []
  }
}

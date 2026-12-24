import { mentionsPhrase } from '../../supabase/functions/analyze-job/extract.ts'
import { SKILL_PHRASES } from '../../supabase/functions/analyze-job/skillPhrases.ts'
import { isNonSkillPhrase, responsibilityVerbs } from '../../supabase/functions/analyze-job/skillNoise.ts'
import { skillDisplayName } from '../matching/skillCanonical.ts'
import { looksLikeTechnicalFreeformSkill, RESUME_TECHNICAL_SKILL_PHRASES } from '../resume/technicalSkills.ts'

const KNOWN_JOB_SKILLS = new Set(
  [...RESUME_TECHNICAL_SKILL_PHRASES, ...SKILL_PHRASES.map((phrase) => skillDisplayName(phrase) || phrase)].map((skill) =>
    skill.trim().toLowerCase(),
  ),
)

const EDUCATION_SKILL =
  /\b(b\.?\s*com|m\.?\s*com|mba|bba|b\.?\s*tech|m\.?\s*tech|b\.?\s*e\b|m\.?\s*e\b|bachelor|master of|masters?|degree|diploma|phd|post[- ]?graduat)/i

const FRAGMENT_PREFIX = /^(or|and|and\/or|or\/and)\b/i

const NON_SKILL_PHRASES = new Set(
  [
    'team',
    'or team',
    'clients',
    'management',
    'accenture management',
    'or accenture management',
    'business process delivery',
    'process delivery',
    'qualifications',
    'requirements',
    'required skills',
    'must have skills',
  ].map((item) => item.toLowerCase()),
)

function cleanedSkill(value: string) {
  return value.trim().replace(/\s+/g, ' ').replace(/[.,;:]+$/g, '')
}

export function isJunkJobSkill(skill: string) {
  const value = cleanedSkill(skill)
  if (!value || value.length < 2) return true
  const key = value.toLowerCase()
  if (FRAGMENT_PREFIX.test(value)) return true
  if (EDUCATION_SKILL.test(value)) return true
  if (NON_SKILL_PHRASES.has(key)) return true
  if (/\baccenture\b/i.test(value)) return true
  if (/\b(clients?|management|team)\b/i.test(value) && !KNOWN_JOB_SKILLS.has(key)) return true
  if (/\b(business process delivery|process delivery)\b/i.test(value)) return true
  if (value.split(' ').length > 5) return true
  if (/[?!]/.test(value)) return true
  return false
}

export function isGroundedJobSkill(skill: string, jobText: string) {
  const value = cleanedSkill(skill)
  if (!value) return false
  return mentionsPhrase(jobText, value) || mentionsPhrase(jobText, value.replace(/\s+/g, ''))
}

export function isInterviewJobSkill(skill: string, jobText: string, verbs: Set<string> = responsibilityVerbs(jobText)) {
  const value = cleanedSkill(skill)
  if (!value || isJunkJobSkill(value)) return false
  if (!isGroundedJobSkill(value, jobText)) return false
  const key = value.toLowerCase()
  if (KNOWN_JOB_SKILLS.has(key) || KNOWN_JOB_SKILLS.has(skillDisplayName(value).toLowerCase())) return true
  if (isNonSkillPhrase(value, verbs)) return false
  return looksLikeTechnicalFreeformSkill(value)
}

export function filterInterviewJobSkills(skills: readonly string[], jobText: string) {
  const seen = new Set<string>()
  const out: string[] = []
  const verbs = responsibilityVerbs(jobText)
  for (const raw of skills) {
    const value = cleanedSkill(raw)
    if (!isInterviewJobSkill(value, jobText, verbs)) continue
    const key = (skillDisplayName(value) || value).toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(skillDisplayName(value) || value)
  }
  return out
}

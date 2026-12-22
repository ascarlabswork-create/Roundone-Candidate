import { extractExplicitSkills } from '../../supabase/functions/analyze-job/extract.ts'
import { dedupeSkills } from '../matching/skills.ts'
import { extractTechnicalSkillsFromText } from '../resume/technicalSkills.ts'
import { filterInterviewJobSkills } from './jobSkillFilter.ts'

const MAX_JOB_SKILLS = 20

/** JD-only phrases — may be added to EXTRA_TECHNICAL_SKILLS over time; kept here for job posting vocabulary. */
const JOB_SKILL_PHRASES = [
  'SAP UI5 Development',
  'SAP UI5',
  'SAP Fiori',
  'UI5 Development',
  'ABAP',
  'Fiori',
] as const

const GENERIC_ROLE_SKILLS = new Set([
  'software engineering',
  'software engineer',
  'custom software engineer',
  'engineering',
  'development',
])

function groundedPhrase(text: string, phrase: string) {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')
  return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i').test(text)
}

function skillsFromJobPhrases(text: string) {
  const found: string[] = []
  for (const phrase of JOB_SKILL_PHRASES) {
    if (!groundedPhrase(text, phrase)) continue
    if (found.some((item) => item.toLowerCase() === phrase.toLowerCase())) continue
    found.push(phrase)
  }
  return found
}

const EMPTY_SKILL_VALUE = /^(?:na|n\/a|none|nil|not applicable|-)$/i

const SKILL_HEADING =
  /\b((?:must[- ]have|required|good[- ]to[- ]have|nice[- ]to[- ]have|preferred)\s+skills?)\s*:?\s*/gi

const SKILL_SECTION_STOP =
  /\b(?:must[- ]have\s+skills?|required\s+skills?|good[- ]to[- ]have\s+skills?|nice[- ]to[- ]have\s+skills?|preferred\s+skills?|minimum\b|educational qualifications?|summary\s*:|roles?\s*(?:&|and)\s*responsibilities|responsibilities\s*:|qualifications?\s*:)/i

function listedSkillName(value: string) {
  const cleaned = value.replace(/^[-*•]\s*/, '').replace(/\s+/g, ' ').trim().replace(/[.:]+$/g, '')
  const parenthetical = cleaned.match(/^(.*?)\s*\(([^)]+)\)\s*$/)
  if (!parenthetical) return cleaned
  const inner = parenthetical[2].trim()
  if (inner.length >= 2 && inner.length <= 40 && inner.split(/\s+/).length <= 4) return inner
  return parenthetical[1].trim()
}

function splitLabeledSkillList(value: string) {
  return value
    .split(/\n|,|;|\||•/)
    .map((item) => listedSkillName(item))
    .filter((item) => item.length >= 2 && item.length <= 48 && item.split(/\s+/).length <= 6)
    .filter((item) => !EMPTY_SKILL_VALUE.test(item))
}

/** Read Must have / Required / Good to have skill lists, including single-paragraph JDs. */
function extractLabeledSkillSections(text: string) {
  const normalized = text.replace(/\r\n/g, '\n')
  const headings = [...normalized.matchAll(SKILL_HEADING)]
  const found: string[] = []
  for (let index = 0; index < headings.length; index += 1) {
    const heading = headings[index]
    const start = (heading.index ?? 0) + heading[0].length
    const nextHeading = headings[index + 1]?.index ?? normalized.length
    const rest = normalized.slice(start, nextHeading)
    const stop = rest.search(SKILL_SECTION_STOP)
    const block = (stop >= 0 ? rest.slice(0, stop) : rest).trim()
    if (!block) continue
    found.push(...splitLabeledSkillList(block))
  }
  return found
}

function pruneGenericRoleSkills(skills: string[], jobTitle: string) {
  const title = jobTitle.trim().toLowerCase()
  const specific = skills.filter((skill) => {
    const key = skill.trim().toLowerCase()
    if (GENERIC_ROLE_SKILLS.has(key)) return false
    if (title && key === title) return false
    if (title.includes('software') && (key === 'software engineering' || key === 'software engineer')) return false
    return true
  })
  return specific.length > 0 ? specific : skills
}

/** Keep interview skills that are actually named in the JD. Drop degrees, fragments, and saved junk. */
export function skillsFromJobDescription(description: string, jobTitle = '', seed: string[] = []) {
  const text = [jobTitle, description].filter(Boolean).join('\n\n').trim()
  if (!text) return []
  const explicit = extractExplicitSkills(text, [...JOB_SKILL_PHRASES])
  const catalog = extractTechnicalSkillsFromText(text, MAX_JOB_SKILLS)
  const phrases = skillsFromJobPhrases(text)
  const labeled = extractLabeledSkillSections(description)
  const merged = filterInterviewJobSkills(
    dedupeSkills([...seed, ...explicit, ...catalog, ...phrases, ...labeled]),
    text,
  ).slice(0, MAX_JOB_SKILLS)
  return pruneGenericRoleSkills(merged, jobTitle)
}

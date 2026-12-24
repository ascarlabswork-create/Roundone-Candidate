import { extractExplicitSkills } from '../../supabase/functions/analyze-job/extract.ts'
import { isNonSkillPhrase, responsibilityVerbs, stripSkillQualifiers } from '../../supabase/functions/analyze-job/skillNoise.ts'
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
  /\b((?:must[- ](?:to[- ])?have|required|mandatory|good[- ]to[- ]have|nice[- ]to[- ]have|preferred|primary|secondary|key|core|technical|professional\s*(?:&|and)\s*technical)\s+skills?)\s*:?\s*/gi

const SKILL_SECTION_STOP =
  /\b(?:must[- ](?:to[- ])?have\s+skills?|required\s+skills?|mandatory\s+skills?|good[- ]to[- ]have\s+skills?|nice[- ]to[- ]have\s+skills?|preferred\s+skills?|minimum\b|educational qualifications?|summary\s*:|roles?\s*(?:&|and)\s*responsibilities|(?:key\s+|job\s+)?responsibilities\b|duties\b|what\s+you(?:'|’)?ll\s+do|qualifications?\s*:|project\s+role\b)/i

function listedSkillName(value: string) {
  const cleaned = stripSkillQualifiers(value.replace(/^[-*•]\s*/, '').replace(/\s+/g, ' ').trim().replace(/[.:]+$/g, ''))
  const parenthetical = cleaned.match(/^(.*?)\s*\(([^)]+)\)\s*$/)
  if (!parenthetical) return cleaned
  const inner = parenthetical[2].trim()
  if (inner.length >= 2 && inner.length <= 40 && inner.split(/\s+/).length <= 4) return inner
  return parenthetical[1].trim()
}

function splitLabeledSkillList(value: string) {
  return value
    .split(/\n|,|;|\||•|\s\/\s|\s-\s|\.\s+/)
    .map((item) => listedSkillName(item))
    .filter((item) => item.length >= 2 && item.length <= 48 && item.split(/\s+/).length <= 6)
    .filter((item) => !EMPTY_SKILL_VALUE.test(item))
}

/** "SAP Gateway / OData" names two skills; "A/B Testing", "CI/CD", "PL/SQL" name one. */
function splitCompositeSkills(skills: string[]) {
  return skills.flatMap((skill) => (/\s\/\s/.test(skill) ? skill.split(/\s\/\s/).map((part) => part.trim()) : [skill]))
}

/** Drop pieces of a larger extracted name: "B Testing" from "A/B Testing", "Objects" from "ABAP Objects". */
function dropFragments(skills: string[]) {
  return skills.filter((skill) => {
    const key = skill.toLowerCase()
    return !skills.some((other) => {
      const big = other.toLowerCase()
      return big !== key && (big.endsWith(`/${key}`) || big.startsWith(`${key}/`))
    })
  })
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
  const verbs = responsibilityVerbs(text)
  const candidates = dropFragments(splitCompositeSkills(dedupeSkills([...seed, ...explicit, ...catalog, ...phrases, ...labeled])))
  const merged = filterInterviewJobSkills(
    candidates.filter((skill) => !isNonSkillPhrase(skill, verbs)),
    text,
  ).slice(0, MAX_JOB_SKILLS)
  return pruneGenericRoleSkills(merged, jobTitle)
}

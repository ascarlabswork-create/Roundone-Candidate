import { mentionsPhrase } from '../../supabase/functions/analyze-job/extract.ts'
import { SKILLS } from '../data/catalogs.ts'
import { skillDisplayName } from '../matching/skillCanonical.ts'
import { EXTRA_TECHNICAL_SKILLS } from '../resume/technicalSkills.ts'
import { isJunkJobSkill } from './jobSkillFilter.ts'

const MAX_SUGGESTIONS = 8

/** Interview skills that a line can name without using a technical catalog word. */
const LINE_SKILL_CUES: Array<{ skill: string; pattern: RegExp }> = [
  { skill: 'Communication', pattern: /\bcommunicat(?:e|es|ed|ing|ion|ions)\b/i },
  { skill: 'Presentation', pattern: /\bpresent(?:s|ed|ing|ation|ations)\b/i },
  { skill: 'Stakeholder Management', pattern: /\bstakeholders?\b/i },
  { skill: 'Reconciliation', pattern: /\breconcil(?:e|es|ed|ing|iation|iations)\b/i },
  { skill: 'Accounting', pattern: /\baccounting\b/i },
  { skill: 'Financial Reporting', pattern: /\bfinancial report(?:ing|s)?\b/i },
  { skill: 'Bookkeeping', pattern: /\bbookkeep(?:ing|er|ers)?\b/i },
  { skill: 'Data Analysis', pattern: /\bdata analys(?:is|es|t|ts)\b/i },
  { skill: 'Customer Service', pattern: /\bcustomer service\b/i },
]

const KNOWN_LINE_SKILLS = [...new Set([...SKILLS, ...EXTRA_TECHNICAL_SKILLS])].sort(
  (left, right) => right.length - left.length,
)

const SKILL_CUE =
  /(?:experience (?:with|in)|proficien(?:t|cy) (?:in|with)|knowledge of|skilled (?:in|with)|familiar with|using|hands[- ]on(?: with)?)\s+([^.;\n]+)/i

function jobLines(description: string, jobTitle: string) {
  return [jobTitle, description]
    .filter(Boolean)
    .join('\n')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .flatMap((line) => line.split(/(?<=[.!?])\s+/))
    .map((line) => line.replace(/^[\s•\-*◦\d.)]+/, '').trim())
    .filter((line) => line.length >= 3)
}

function displaySkill(value: string) {
  return skillDisplayName(value) || value.trim().replace(/\s+/g, ' ')
}

function addSuggestion(found: string[], seen: Set<string>, skill: string, line: string, jobTitle: string) {
  const value = displaySkill(skill)
  if (!value || isJunkJobSkill(value)) return
  if (jobTitle && value.toLowerCase() === jobTitle.trim().toLowerCase()) return
  if (!mentionsPhrase(line, value) && !LINE_SKILL_CUES.some((cue) => cue.skill === value && cue.pattern.test(line))) {
    return
  }
  const key = value.toLowerCase()
  if (seen.has(key)) return
  seen.add(key)
  found.push(value)
}

function skillsFromCue(line: string) {
  const match = SKILL_CUE.exec(line)
  if (!match) return []
  return match[1]
    .split(/,|\/|\band\b|•|;|\|/i)
    .map((item) => item.replace(/^(?:the|a|an)\s+/i, '').trim())
    .filter((item) => item.length >= 2 && item.length <= 40 && item.split(/\s+/).length <= 4)
}

/**
 * When a job description names no required skills, read it line by line and
 * suggest only skills those lines actually support.
 */
export function suggestSkillsFromJobLines(description: string, jobTitle = '') {
  const lines = jobLines(description, jobTitle)
  if (lines.length === 0) return []
  const found: string[] = []
  const seen = new Set<string>()

  for (const line of lines) {
    for (const skill of KNOWN_LINE_SKILLS) {
      if (mentionsPhrase(line, skill)) addSuggestion(found, seen, skill, line, jobTitle)
      if (found.length >= MAX_SUGGESTIONS) return found
    }
    for (const cue of LINE_SKILL_CUES) {
      if (cue.pattern.test(line)) addSuggestion(found, seen, cue.skill, line, jobTitle)
      if (found.length >= MAX_SUGGESTIONS) return found
    }
    const labeled = line.match(/\b(?:must[- ]have|required|good[- ]to[- ]have|nice[- ]to[- ]have|preferred)\s+skills?\s*:?\s*(.+)$/i)
    if (labeled) {
      for (const part of labeled[1].split(/,|;|\||•/)) {
        const named = part.replace(/\s+/g, ' ').trim()
        if (/^(?:na|n\/a|none|nil)$/i.test(named)) continue
        const parenthetical = named.match(/\(([^)]+)\)/)
        const skill = parenthetical?.[1]?.trim() || named
        if (skill && mentionsPhrase(line, skill)) addSuggestion(found, seen, skill, line, jobTitle)
        if (found.length >= MAX_SUGGESTIONS) return found
      }
    }
    for (const skill of skillsFromCue(line)) {
      const known = KNOWN_LINE_SKILLS.find((item) => item.toLowerCase() === skill.toLowerCase())
      if (known) addSuggestion(found, seen, known, line, jobTitle)
      if (found.length >= MAX_SUGGESTIONS) return found
    }
  }

  return found
}

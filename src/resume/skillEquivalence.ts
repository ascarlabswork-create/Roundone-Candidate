import { canonicalizeSkill } from '../matching/skillCanonical.ts'

/**
 * Exact → literal JD wording is on the resume.
 * Equivalent → same skill in other words: a more specific variant (ABAP Objects for SAP ABAP),
 *   an abbreviation / expansion, an approved alias, or an inflection (Microservice / Microservices).
 * Related → overlaps but does not prove the JD skill (ABAP for ABAP on HANA, AWS for AWS Lambda).
 * Missing → no grounded evidence on the resume.
 */
export type SkillMatchKind = 'exact' | 'equivalent' | 'related' | 'missing'

export type SkillMatch = {
  skill: string
  kind: SkillMatchKind
  /** Verbatim resume wording that supports the verdict. */
  evidence: string | null
  reason: string
  source: 'rules' | 'ai'
  /** Other JD wordings merged into this requirement. */
  aliases?: string[]
}

export const SKILL_MATCH_CREDIT: Record<SkillMatchKind, number> = {
  exact: 1,
  equivalent: 1,
  related: 0.5,
  missing: 0,
}

const STOPWORDS = new Set(['and', 'or', 'of', 'on', 'in', 'with', 'for', 'the', 'a', 'an', 'to', 'using', 'via', 'based', '&'])

/** Vendor words dropped from the front of a JD skill: "SAP ABAP" is proven by ABAP work. */
const VENDOR_PREFIXES = new Set(['sap', 'microsoft', 'ms', 'apache', 'oracle', 'adobe', 'ibm', 'atlassian', 'salesforce'])

/** Wording around a skill that is not the skill itself: "Java Programming", "SAP UI5 Development". */
const QUALIFIERS = new Set([
  'development', 'developer', 'developers', 'programming', 'framework', 'frameworks', 'language', 'languages',
  'skill', 'skills', 'experience', 'concepts', 'concept', 'fundamentals', 'basics', 'tool', 'tools', 'tooling',
  'platform', 'technology', 'technologies', 'knowledge', 'expertise', 'proficiency', 'hands', 'strong',
  'advanced', 'good', 'working', 'understanding', 'familiarity', 'exposure', 'stack',
])

/** Too broad to prove a specific skill on their own. */
const GENERIC = new Set([
  'data', 'management', 'cloud', 'testing', 'test', 'design', 'development', 'analysis', 'analytics', 'engineering',
  'system', 'systems', 'service', 'services', 'web', 'software', 'business', 'application', 'applications', 'app', 'apps',
  'solution', 'solutions', 'process', 'processes', 'support', 'operations', 'integration', 'architecture', 'reporting',
  'modeling', 'modelling', 'automation', 'project', 'projects', 'product', 'products', 'digital', 'technical',
  'enterprise', 'server', 'api', 'apis', 'learning', 'machine', 'science', 'intelligence', 'processing', 'computer',
  'computing', 'mobile', 'end', 'front', 'back', 'full', 'level', 'office', 'model', 'models', 'quality', 'performance',
  'power', 'security', 'network', 'networking', 'infrastructure', 'database', 'databases', 'objects', 'object',
  'oriented', 'functional', 'advanced', 'core', 'basic', 'agile', 'team', 'customer', 'sales', 'marketing', 'finance',
  'financial', 'account', 'accounting', 'research', 'content', 'communication', 'planning', 'strategy', 'google',
  'amazon', 'microsoft', 'sap', 'oracle', 'ibm', 'apache', 'adobe', 'open', 'source', 'tools', 'tool', 'online',
  ...QUALIFIERS,
])

type Token = {
  surface: string
  key: string
  stem: string
  capitalized: boolean
  /** Sits in a comma / bullet separated list, where lowercase tool names are normal. */
  listed: boolean
  index: number
  start: number
  end: number
}

/** Descriptive modifiers that do not change which skill is meant: "Object-Oriented ABAP" = "ABAP Objects". */
const OPTIONAL_MODIFIERS = new Set([
  'oriented', 'based', 'driven', 'centric', 'focused', 'enabled', 'powered', 'specific', 'related', 'level', 'style',
])

function tokenKey(surface: string) {
  const lower = surface.toLowerCase()
  if (lower === '.net') return '.net'
  const key = lower.replace(/\.(?=js$)/, '').replace(/[^a-z0-9+#]/g, '')
  return key.length > 4 && key.endsWith('js') ? key.slice(0, -2) : key
}

function stem(key: string) {
  if (key.length <= 3 || /[+#.\d]/.test(key)) return key
  let word = key
  if (word.endsWith('ies') && word.length > 4) word = `${word.slice(0, -3)}y`
  else if (word.endsWith('ing') && word.length > 5) word = word.slice(0, -3)
  else if (word.endsWith('ed') && word.length > 4) word = word.slice(0, -2)
  else if (/(?:ss|sh|ch|x)es$/.test(word)) word = word.slice(0, -2)
  else if (word.endsWith('s') && !/(?:ss|us|is)$/.test(word)) word = word.slice(0, -1)
  word = word.replace(/is(e|ation)$/, 'iz$1')
  if (/([b-df-hj-np-tv-z])\1$/.test(word) && word.length > 4) word = word.slice(0, -1)
  return word
}

const TOKEN_PATTERN = /\.net\b|[A-Za-z0-9](?:[A-Za-z0-9]|[.\-'](?=[A-Za-z0-9]))*[+#]*/gi

function tokenize(text: string): Token[] {
  const tokens: Token[] = []
  const lines = new Map<number, boolean>()
  const listLine = (offset: number) => {
    const start = text.lastIndexOf('\n', offset) + 1
    let listed = lines.get(start)
    if (listed === undefined) {
      const end = text.indexOf('\n', offset)
      listed = (text.slice(start, end < 0 ? text.length : end).match(/[,;|•]/g) ?? []).length >= 2
      lines.set(start, listed)
    }
    return listed
  }
  for (const match of text.matchAll(TOKEN_PATTERN)) {
    const offset = match.index ?? 0
    const listed = listLine(offset)
    let cursor = offset
    for (const part of match[0].split('-')) {
      const start = cursor
      cursor += part.length + 1
      const key = tokenKey(part)
      if (!key) continue
      tokens.push({
        surface: part,
        key,
        stem: stem(key),
        capitalized: /^[A-Z0-9.]/.test(part) || /[A-Z]/.test(part.slice(1)),
        listed,
        index: tokens.length,
        start,
        end: start + part.length,
      })
    }
  }
  return tokens
}

function significant(tokens: Token[]) {
  return tokens.filter((token) => !STOPWORDS.has(token.key))
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Literal mention with word-ish boundaries (keeps C, C++, C#, .NET distinct). */
export function mentionsSkill(text: string, skill: string) {
  const escaped = escapeRegex(skill.trim()).replace(/\s+/g, '\\s+')
  if (!escaped) return false
  return new RegExp(`(^|[^a-z0-9+#./])${escaped}(?=[^a-z0-9+#./]|\\.(?:\\s|$)|$)`, 'i').test(text)
}

/** Short capitalized one-word skills double as English words (Excel, Spring, Swift, React). */
function caseSensitiveSkill(token: Token) {
  return token.capitalized && token.key.length <= 7
}

/** Short or symbol-free tokens like "C", "Go", "R" are only trusted as literal mentions. */
function distinctive(token: Token) {
  if (GENERIC.has(token.key) || GENERIC.has(token.stem)) return false
  return token.key.length >= 3 || /[+#]/.test(token.key)
}

type Alias = { short: string; long: string }

function initialsOf(words: string[]) {
  return words.map((word) => word[0] ?? '').join('').toUpperCase()
}

/** "Natural Language Processing (NLP)" style definitions written in the resume or JD itself. */
export function definedAbbreviations(...texts: string[]): Alias[] {
  const aliases: Alias[] = []
  const pattern = /((?:[A-Za-z][\w&/.+#-]*\s+){0,5}[A-Za-z][\w&/.+#-]*)\s*\(\s*([A-Za-z][A-Za-z0-9&/.+#-]{1,11})\s*\)/g
  for (const text of texts) {
    for (const match of text.matchAll(pattern)) {
      const short = match[2]
      if (!/[A-Z]/.test(short) || short.length < 2) continue
      const words = match[1].split(/\s+/).filter(Boolean)
      const letters = short.replace(/[^A-Za-z]/g, '').toUpperCase()
      // Take the shortest trailing run of words whose initials spell the abbreviation.
      for (let size = 1; size <= words.length; size += 1) {
        const run = words.slice(words.length - size)
        const meaningful = run.filter((word) => !STOPWORDS.has(word.toLowerCase()))
        if (initialsOf(meaningful) === letters || initialsOf(run) === letters) {
          aliases.push({ short, long: run.join(' ') })
          break
        }
      }
    }
  }
  return aliases
}

type ResumeIndex = {
  text: string
  tokens: Token[]
  skills: string[]
  aliases: Alias[]
}

export function buildResumeIndex(resumeText: string, resumeSkills: string[] = [], jobDescription = ''): ResumeIndex {
  return {
    text: resumeText,
    tokens: tokenize(resumeText),
    skills: resumeSkills,
    aliases: definedAbbreviations(resumeText, jobDescription),
  }
}

/** Only spaces or a hyphen between two tokens — commas, periods, bullets, and line breaks end a phrase. */
function adjoining(text: string, left: Token, right: Token) {
  return /^[ \t-]{1,2}$/.test(text.slice(left.end, right.start))
}

function nameLike(token: Token) {
  return token.capitalized && !STOPWORDS.has(token.key) && !/^\d+$/.test(token.key) && !QUALIFIERS.has(token.key)
}

/**
 * Expand a match to the product-like phrase around it, verbatim from the resume:
 * "ABAP" → "ABAP Objects" / "ABAP on HANA", "Gateway" → "SAP Gateway". Never crosses punctuation,
 * and never pulls in years, sentence-opening verbs, or section headings.
 */
function evidencePhrase(index: ResumeIndex, start: number, end: number) {
  const { tokens, text } = index
  let left = start
  let right = end
  if (left > 0 && adjoining(text, tokens[left - 1], tokens[left]) && /^[A-Z][A-Z0-9]{1,5}$/.test(tokens[left - 1].surface)) left -= 1
  let added = 0
  while (right < tokens.length - 1 && added < 2) {
    const next = tokens[right + 1]
    if (!adjoining(text, tokens[right], next)) break
    if (nameLike(next)) {
      right += 1
      added += 1
      continue
    }
    const after = tokens[right + 2]
    if (STOPWORDS.has(next.key) && after && adjoining(text, next, after) && nameLike(after) && /^[A-Z]/.test(after.surface)) {
      right += 2
      added += 2
      continue
    }
    break
  }
  return text.slice(tokens[left].start, tokens[right].end)
}

function caseCompatible(jobToken: Token, resumeToken: Token) {
  // A capitalized JD term ("Excel", "Spring") must be a proper noun on the resume too ("excel at" does not count).
  return !caseSensitiveSkill(jobToken) || resumeToken.capitalized || resumeToken.listed
}

/** Trailing activity words: "Google Ads Management" is proven by Google Ads work. */
const ACTIVITY_WORDS = new Set([
  'management', 'administration', 'analysis', 'reporting', 'implementation', 'configuration', 'support',
  'operations', 'maintenance', 'optimization', 'optimisation', 'customization', 'customisation', 'consulting',
])

/**
 * Find all `needles` within a tight window; returns the window bounds or null.
 * Case only matters for one-word skills — multi-word co-occurrence is already specific.
 */
function findTogether(tokens: Token[], needles: Token[], slack: number) {
  if (needles.length === 0) return null
  const strict = needles.length === 1
  const first = needles[0]
  for (const anchor of tokens) {
    if (anchor.stem !== first.stem || (strict && !caseCompatible(first, anchor))) continue
    let lo = anchor.index
    let hi = anchor.index
    let ok = true
    for (const needle of needles.slice(1)) {
      const from = Math.max(0, anchor.index - needles.length - slack)
      const to = Math.min(tokens.length - 1, anchor.index + needles.length + slack)
      let hit: Token | null = null
      for (let i = from; i <= to; i += 1) {
        if (tokens[i].stem === needle.stem) {
          hit = tokens[i]
          break
        }
      }
      if (!hit) {
        ok = false
        break
      }
      lo = Math.min(lo, hit.index)
      hi = Math.max(hi, hit.index)
    }
    if (ok) return { lo, hi }
  }
  return null
}

function coreTokens(skillTokens: Token[]) {
  const words = significant(skillTokens)
  let start = 0
  while (start < words.length - 1 && VENDOR_PREFIXES.has(words[start].key)) start += 1
  const core = words.slice(start).filter((token) => !QUALIFIERS.has(token.key))
  const focused = core.filter((token) => !ACTIVITY_WORDS.has(token.key) && !OPTIONAL_MODIFIERS.has(token.key))
  if (focused.some(distinctive)) return focused
  return core.length > 0 ? core : words
}

function sequenceAt(tokens: Token[], at: number, parts: { surface?: string; stem?: string }[]) {
  if (at < 0 || at + parts.length > tokens.length) return false
  return parts.every((part, offset) => {
    const token = tokens[at + offset]
    return part.surface ? token.surface === part.surface : token.stem === part.stem
  })
}

/**
 * Initialisms of multi-word modifiers, in both directions:
 * "Object-Oriented ABAP" ↔ "OO ABAP" / "OOABAP", "Test-Driven Development" ↔ "TDD".
 * Always anchored on the rest of the skill name, so a bare "OO" or "TD" never matches on its own.
 */
function initialismMatch(skill: string, index: ResumeIndex): SkillMatch | null {
  const words = significant(tokenize(skill))
  if (words.length < 2) return null
  const { tokens } = index
  // JD spells it out, resume abbreviates.
  for (let i = 0; i < words.length; i += 1) {
    for (let j = i + 1; j < words.length; j += 1) {
      const run = words.slice(i, j + 1)
      if (run.some((token) => !/^[A-Za-z][a-z]+$/.test(token.surface))) continue
      const initials = initialsOf(run.map((token) => token.surface))
      const before = words.slice(0, i).map((token) => ({ stem: token.stem }))
      const after = words.slice(j + 1).map((token) => ({ stem: token.stem }))
      if (before.length + after.length === 0) continue
      const parts = [...before, { surface: initials }, ...after]
      for (let at = 0; at < tokens.length; at += 1) {
        if (sequenceAt(tokens, at, parts)) {
          const evidence = index.text.slice(tokens[at].start, tokens[at + parts.length - 1].end)
          return match(skill, 'equivalent', evidence, `“${evidence}” abbreviates ${skill}`)
        }
      }
      if (before.length === 0 && after.length === 1) {
        const joined = `${initials}${words[j + 1].surface}`.toUpperCase()
        const hit = tokens.find((token) => token.surface.toUpperCase() === joined && token.surface.startsWith(initials))
        if (hit) return match(skill, 'equivalent', hit.surface, `“${hit.surface}” abbreviates ${skill}`)
      }
    }
  }
  // JD abbreviates ("OO ABAP"), resume spells it out ("Object-Oriented ABAP").
  for (let i = 0; i < words.length; i += 1) {
    const short = words[i].surface
    if (!/^[A-Z]{2,4}$/.test(short)) continue
    const before = words.slice(0, i).map((token) => ({ stem: token.stem }))
    const after = words.slice(i + 1).map((token) => ({ stem: token.stem }))
    if (before.length + after.length === 0) continue
    for (let at = 0; at + short.length <= tokens.length; at += 1) {
      const run = tokens.slice(at, at + short.length)
      if (!run.every((token) => /^[A-Za-z]{2,}$/.test(token.surface))) continue
      if (initialsOf(run.map((token) => token.surface)) !== short) continue
      if (sequenceAt(tokens, at - before.length, before) && sequenceAt(tokens, at + short.length, after)) {
        const first = tokens[at - before.length]
        const last = tokens[at + short.length + after.length - 1]
        const evidence = index.text.slice(first.start, last.end)
        return match(skill, 'equivalent', evidence, `“${evidence}” is ${skill} spelled out`)
      }
    }
  }
  return null
}

function match(skill: string, kind: SkillMatchKind, evidence: string | null, reason: string): SkillMatch {
  return { skill, kind, evidence, reason, source: 'rules' }
}

function abbreviationMatch(skill: string, index: ResumeIndex): SkillMatch | null {
  const trimmed = skill.trim()
  for (const alias of index.aliases) {
    const pairs: [string, string][] = [
      [alias.short, alias.long],
      [alias.long, alias.short],
    ]
    for (const [from, to] of pairs) {
      if (from.toLowerCase() === trimmed.toLowerCase() && mentionsSkill(index.text, to)) {
        return match(skill, 'equivalent', to, `“${to}” is the same as ${skill}`)
      }
    }
  }
  // Spelling out a JD acronym is only trusted when defined in brackets above;
  // guessing from initials alone would read "Senior Quality Lead" as SQL.
  const skillTokens = significant(tokenize(trimmed))
  // JD phrase ("Natural Language Processing") abbreviated on the resume ("NLP").
  if (skillTokens.length >= 3) {
    const acronym = initialsOf(skillTokens.map((token) => token.surface))
    if (acronym.length >= 3 && index.tokens.some((token) => token.surface === acronym)) {
      return match(skill, 'equivalent', acronym, `“${acronym}” abbreviates ${skill}`)
    }
  }
  return null
}

/** Rule-based verdict for one JD skill. Universal: no per-technology tables beyond generic wording. */
export function classifySkill(skill: string, index: ResumeIndex): SkillMatch {
  const label = skill.trim()
  if (!label) return match(skill, 'missing', null, 'Empty skill')
  const labelTokens = tokenize(label)
  if (labelTokens.length === 1 && caseSensitiveSkill(labelTokens[0])) {
    const only = labelTokens[0]
    const hit = index.tokens.find((token) => token.key === only.key && caseCompatible(only, token))
    if (hit && mentionsSkill(index.text, label)) return match(skill, 'exact', hit.surface, 'Exact wording found')
  } else if (mentionsSkill(index.text, label)) {
    return match(skill, 'exact', label, 'Exact wording found')
  }

  const canonical = canonicalizeSkill(label)
  const aliasHit = index.skills.find((item) => {
    const other = canonicalizeSkill(item)
    return canonical && other && other.key === canonical.key && mentionsSkill(index.text, item)
  })
  if (aliasHit) return match(skill, 'equivalent', aliasHit, `“${aliasHit}” is the same skill`)

  const abbreviation = abbreviationMatch(label, index) ?? initialismMatch(label, index)
  if (abbreviation) return abbreviation

  const skillTokens = tokenize(label)
  const words = significant(skillTokens)
  if (words.length === 0) return match(skill, 'missing', null, 'Not found on the resume')

  // Same words in another form: "Microservice" / "Microservices", "Node.js" / "NodeJS", "Data Modelling" / "Data Modeling".
  const sameForm = findTogether(index.tokens, words, 0)
  if (sameForm && sameForm.hi - sameForm.lo + 1 === words.length && (words.length >= 2 || distinctive(words[0]))) {
    const evidence = index.text.slice(index.tokens[sameForm.lo].start, index.tokens[sameForm.hi].end)
    return match(skill, 'equivalent', evidence, `“${evidence}” is the same term`)
  }

  const core = coreTokens(skillTokens)
  const usable = core.some(distinctive)
  if (usable) {
    // Every core word present together: a variant or specialization ("ABAP Objects", "PL/SQL", "Spring Boot").
    const together = findTogether(index.tokens, core, 2)
    if (together) {
      const evidence = evidencePhrase(index, together.lo, together.hi)
      return match(skill, 'equivalent', evidence, `“${evidence}” covers ${label}`)
    }
    // The leading core word (the platform or base skill) is present, but the specific part is not.
    const head = core.find(distinctive)
    if (core.length >= 2 && head) {
      const hit = index.tokens.find((token) => token.stem === head.stem && caseCompatible(head, token))
      if (hit) {
        const evidence = evidencePhrase(index, hit.index, hit.index)
        const lacking = core.slice(1).filter((token) => !index.tokens.some((item) => item.stem === token.stem)).map((token) => token.surface)
        return match(
          skill,
          'related',
          evidence,
          `“${evidence}” is related${lacking.length ? `, but ${lacking.join(' ')} is not shown` : ''}`,
        )
      }
    }
  }

  // The resume names a narrower form of a broader JD skill that our tokens could not align (e.g. "React" for "React Native").
  const broader = index.skills.find((item) => {
    const itemCore = coreTokens(tokenize(item))
    return (
      itemCore.length > 0 &&
      itemCore.length < core.length &&
      itemCore.every((token) => core.some((part) => part.stem === token.stem)) &&
      itemCore.some(distinctive) &&
      mentionsSkill(index.text, item)
    )
  })
  if (broader) return match(skill, 'related', broader, `“${broader}” is related, but not ${label} specifically`)

  return match(skill, 'missing', null, 'Not found on the resume')
}

export function classifySkills(jobSkills: string[], index: ResumeIndex): SkillMatch[] {
  return jobSkills.map((skill) => classifySkill(skill, index))
}

export type SkillGroup = { primary: string; aliases: string[] }

function proves(a: string, b: string) {
  const verdict = classifySkill(a, buildResumeIndex(b)).kind
  return verdict === 'exact' || verdict === 'equivalent'
}

/**
 * One requirement per skill: JD wordings that prove each other ("SAP ABAP" / "ABAP",
 * "ABAP Objects" / "Object-Oriented ABAP" / "OO ABAP") are merged. A more specific requirement
 * ("ABAP on HANA") stays separate because "ABAP" does not prove it.
 */
export function groupEquivalentSkills(skills: string[]): SkillGroup[] {
  const groups: string[][] = []
  for (const skill of skills) {
    const label = skill.trim()
    if (!label) continue
    const group = groups.find((members) => members.some((member) => proves(member, label) && proves(label, member)))
    if (group) {
      if (!group.some((member) => member.toLowerCase() === label.toLowerCase())) group.push(label)
    } else {
      groups.push([label])
    }
  }
  return groups.map((members) => {
    const size = (value: string) => significant(tokenize(value)).length
    const primary = members.reduce((best, item) => (size(item) > size(best) ? item : best), members[0])
    return { primary, aliases: members.filter((item) => item !== primary) }
  })
}

/** Best verdict across a requirement's wordings, reported under the primary label. */
export function classifySkillGroups(groups: SkillGroup[], index: ResumeIndex): SkillMatch[] {
  return groups.map((group) => {
    const verdicts = [group.primary, ...group.aliases].map((label) => classifySkill(label, index))
    const best = verdicts.reduce((top, item) => (RANK[item.kind] > RANK[top.kind] ? item : top), verdicts[0])
    const viaAlias = best.skill !== group.primary && best.kind === 'exact'
    return {
      ...best,
      skill: group.primary,
      kind: viaAlias ? 'equivalent' : best.kind,
      reason: viaAlias ? `“${best.evidence ?? best.skill}” is the same skill as ${group.primary}` : best.reason,
      aliases: group.aliases.length > 0 ? group.aliases : undefined,
    }
  })
}

/** Verdicts from the AI pass. They can only upgrade rule verdicts and must quote the resume. */
export type SemanticSkillVerdict = {
  skill: string
  /** not_skill: a heading, responsibility, or filler the extractor let through — dropped from scoring. */
  kind: 'equivalent' | 'related' | 'missing' | 'not_skill'
  evidence: string
  reason: string
}

const RANK: Record<SkillMatchKind, number> = { missing: 0, related: 1, equivalent: 2, exact: 3 }

function squash(value: string) {
  return value.toLowerCase().replace(/[\s\u00a0]+/g, ' ').trim()
}

export function groundedEvidence(resumeText: string, evidence: string) {
  const quote = squash(evidence)
  if (quote.length < 2 || quote.length > 120) return false
  if (!tokenize(evidence).some((token) => token.key.length >= 2)) return false
  return squash(resumeText).includes(quote)
}

export function mergeSemanticVerdicts(rules: SkillMatch[], verdicts: SemanticSkillVerdict[], resumeText: string): SkillMatch[] {
  if (verdicts.length === 0) return rules
  const byKey = new Map(verdicts.map((verdict) => [squash(verdict.skill), verdict]))
  const kept: SkillMatch[] = []
  for (const item of rules) {
    const verdict = byKey.get(squash(item.skill))
    if (!verdict || verdict.kind === 'missing') {
      kept.push(item)
      continue
    }
    // Only unproven terms can be dismissed as non-skills; a matched term is never removed.
    if (verdict.kind === 'not_skill') {
      if (item.kind !== 'missing' && item.kind !== 'related') kept.push(item)
      continue
    }
    if (RANK[verdict.kind] <= RANK[item.kind] || !groundedEvidence(resumeText, verdict.evidence)) {
      kept.push(item)
      continue
    }
    kept.push({
      skill: item.skill,
      kind: verdict.kind,
      evidence: verdict.evidence.trim(),
      reason: verdict.reason.trim() || `“${verdict.evidence.trim()}” ${verdict.kind === 'equivalent' ? 'covers' : 'relates to'} ${item.skill}`,
      source: 'ai',
      aliases: item.aliases,
    })
  }
  return kept
}

export function coverageScore(matches: SkillMatch[]) {
  if (matches.length === 0) return 0
  const credit = matches.reduce((sum, item) => sum + SKILL_MATCH_CREDIT[item.kind], 0)
  return Math.round((credit / matches.length) * 100)
}

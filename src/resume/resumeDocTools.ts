import { dedupeSkills } from '../matching/skills.ts'
import {
  cleanBullets,
  contactParts,
  newDocId,
  type DocSkillGroup,
  type ResumeDoc,
  type ResumeSectionKey,
} from './resumeDoc.ts'
import { groupSkills, normalizeResumeDate } from './resumeDocParse.ts'

// ---------------------------------------------------------------------------
// Bullet polish — strong action verbs, no "Responsible for…"
// ---------------------------------------------------------------------------

const GERUND_TO_PAST: Record<string, string> = {
  administering: 'Administered',
  analysing: 'Analyzed',
  analyzing: 'Analyzed',
  automating: 'Automated',
  building: 'Built',
  collaborating: 'Collaborated',
  conducting: 'Conducted',
  configuring: 'Configured',
  coordinating: 'Coordinated',
  creating: 'Created',
  debugging: 'Debugged',
  defining: 'Defined',
  delivering: 'Delivered',
  deploying: 'Deployed',
  designing: 'Designed',
  developing: 'Developed',
  documenting: 'Documented',
  ensuring: 'Ensured',
  establishing: 'Established',
  executing: 'Executed',
  gathering: 'Gathered',
  generating: 'Generated',
  handling: 'Managed',
  implementing: 'Implemented',
  improving: 'Improved',
  increasing: 'Increased',
  installing: 'Installed',
  integrating: 'Integrated',
  leading: 'Led',
  maintaining: 'Maintained',
  making: 'Made',
  managing: 'Managed',
  mentoring: 'Mentored',
  migrating: 'Migrated',
  monitoring: 'Monitored',
  optimising: 'Optimized',
  optimizing: 'Optimized',
  performing: 'Performed',
  planning: 'Planned',
  preparing: 'Prepared',
  providing: 'Provided',
  reducing: 'Reduced',
  resolving: 'Resolved',
  reviewing: 'Reviewed',
  running: 'Ran',
  scheduling: 'Scheduled',
  setting: 'Set',
  supporting: 'Supported',
  testing: 'Tested',
  tracking: 'Tracked',
  training: 'Trained',
  troubleshooting: 'Troubleshot',
  upgrading: 'Upgraded',
  using: 'Used',
  working: 'Worked',
  writing: 'Wrote',
}

const WEAK_OPENERS: Array<[RegExp, string]> = [
  [/^(?:i\s+)?(?:was\s+)?(?:responsible for|in charge of|tasked with|duties included|accountable for)\s+/i, 'Owned'],
  [/^(?:i\s+)?(?:have\s+)?(?:worked on|working on|involved in|participated in|part of)\s+/i, 'Contributed to'],
  [/^(?:i\s+)?(?:helped|assisted)(?:\s+(?:to|with|in))?\s+/i, 'Supported'],
  [/^(?:i\s+)?handled\s+/i, 'Managed'],
]

export const WEAK_OPENER_RE =
  /^(?:i\s+)?(?:was\s+)?(?:responsible for|in charge of|tasked with|duties included|worked on|working on|involved in|participated in|helped|assisted|handled)\b/i

export function polishBullet(raw: string) {
  let text = raw
    .replace(/^\s*(?:[-*•▪▸►◦●○■➢➤✓✔→]|\d{1,2}[.)])\s*/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.;,\s]+$/, '')
  if (!text) return ''

  for (const [pattern, fallback] of WEAK_OPENERS) {
    const match = pattern.exec(text)
    if (!match) continue
    const rest = text.slice(match[0].length)
    const firstWord = rest.split(/\s+/)[0]?.toLowerCase() ?? ''
    const past = GERUND_TO_PAST[firstWord]
    text = past ? `${past}${rest.slice(firstWord.length)}` : `${fallback} ${rest}`
    break
  }

  const leading = text.split(/\s+/)[0]?.toLowerCase() ?? ''
  if (GERUND_TO_PAST[leading]) text = `${GERUND_TO_PAST[leading]}${text.slice(leading.length)}`
  text = text.replace(/^i\s+/i, '')
  if (/^[a-z]/.test(text)) text = text[0]!.toUpperCase() + text.slice(1)
  return text.slice(0, 320)
}

// ---------------------------------------------------------------------------
// Cleanup that never changes meaning
// ---------------------------------------------------------------------------

function trimAll(value: string) {
  return value.replace(/\s+/g, ' ').trim()
}

function dedupeGroups(groups: DocSkillGroup[]) {
  const seen = new Set<string>()
  const out: DocSkillGroup[] = []
  for (const group of groups) {
    const items = dedupeSkills(group.items.map(trimAll).filter(Boolean)).filter((item) => {
      const key = item.toLowerCase()
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    if (items.length) out.push({ ...group, label: trimAll(group.label), items })
  }
  return out
}

/** Structural cleanup: trims, normalizes dates, dedupes skills. Wording is untouched. */
export function cleanResumeDoc(doc: ResumeDoc): ResumeDoc {
  return {
    ...doc,
    name: trimAll(doc.name),
    headline: trimAll(doc.headline),
    email: trimAll(doc.email),
    phone: trimAll(doc.phone),
    location: trimAll(doc.location),
    links: doc.links.map(trimAll).filter(Boolean),
    summary: trimAll(doc.summary),
    skills: dedupeGroups(doc.skills),
    experience: doc.experience.map((entry) => ({
      ...entry,
      title: trimAll(entry.title),
      company: trimAll(entry.company),
      location: trimAll(entry.location),
      start: normalizeResumeDate(entry.start),
      end: normalizeResumeDate(entry.end),
      bullets: cleanBullets(entry.bullets.map(trimAll)),
    })),
    projects: doc.projects.map((entry) => ({
      ...entry,
      name: trimAll(entry.name),
      tech: trimAll(entry.tech),
      start: normalizeResumeDate(entry.start),
      end: normalizeResumeDate(entry.end),
      bullets: cleanBullets(entry.bullets.map(trimAll)),
    })),
    education: doc.education.map((entry) => ({
      ...entry,
      degree: trimAll(entry.degree),
      school: trimAll(entry.school),
      location: trimAll(entry.location),
      start: normalizeResumeDate(entry.start),
      end: normalizeResumeDate(entry.end),
      details: trimAll(entry.details),
    })),
    certifications: doc.certifications
      .map((entry) => ({ ...entry, name: trimAll(entry.name), issuer: trimAll(entry.issuer), date: trimAll(entry.date) }))
      .filter((entry) => entry.name),
    extras: doc.extras
      .map((extra) => ({ ...extra, title: trimAll(extra.title), items: cleanBullets(extra.items.map(trimAll)) }))
      .filter((extra) => extra.title && extra.items.length),
  }
}

/** Cleanup + action-verb bullet polish. */
export function polishResumeDoc(doc: ResumeDoc): ResumeDoc {
  const clean = cleanResumeDoc(doc)
  return {
    ...clean,
    experience: clean.experience.map((entry) => ({ ...entry, bullets: entry.bullets.map(polishBullet).filter(Boolean) })),
    projects: clean.projects.map((entry) => ({ ...entry, bullets: entry.bullets.map(polishBullet).filter(Boolean) })),
  }
}

// ---------------------------------------------------------------------------
// JD tailoring — reorder and emphasize; never invent experience
// ---------------------------------------------------------------------------

export type TailorOptions = {
  jobDescription: string
  matchedSkills: string[]
  missingSkills: string[]
}

function jdTokens(jobDescription: string) {
  const stop = new Set(['the', 'and', 'with', 'for', 'you', 'our', 'are', 'will', 'have', 'from', 'that', 'this', 'your', 'experience', 'years', 'work', 'team', 'role', 'skills'])
  return [
    ...new Set(
      jobDescription
        .toLowerCase()
        .split(/[^a-z0-9+#./-]+/)
        .filter((token) => token.length >= 3 && !stop.has(token)),
    ),
  ].slice(0, 80)
}

export function bulletRelevance(bullet: string, tokens: string[], matched: string[]) {
  const lower = bullet.toLowerCase()
  let score = 0
  for (const skill of matched) if (skill && lower.includes(skill.toLowerCase())) score += 4
  for (const token of tokens) if (lower.includes(token)) score += 1
  if (/\d|%|\$|₹/.test(bullet)) score += 2
  return score
}

function stableSort<T>(items: T[], score: (item: T) => number) {
  return items
    .map((item, index) => ({ item, index, value: score(item) }))
    .sort((a, b) => b.value - a.value || a.index - b.index)
    .map(({ item }) => item)
}

function yearsOfExperience(doc: ResumeDoc) {
  const fromSummary = /(\d+(?:\.\d+)?\+?)\s*(?:years?|yrs?)/i.exec(doc.summary)?.[1]
  if (fromSummary) return `${fromSummary} years`
  const years = doc.experience
    .flatMap((entry) => [entry.start, entry.end])
    .map((value) => (/present/i.test(value) ? new Date().getFullYear() : Number(/(?:19|20)\d{2}/.exec(value)?.[0] ?? NaN)))
    .filter((value) => Number.isFinite(value))
  if (years.length < 2) return ''
  const span = Math.max(...years) - Math.min(...years)
  return span >= 1 ? `${span}+ years` : ''
}

/** Summary built only from facts already on the resume. */
export function draftSummary(doc: ResumeDoc, matched: string[] = []) {
  const years = yearsOfExperience(doc)
  const role = doc.headline || doc.experience[0]?.title || 'Professional'
  const strengths = (matched.length ? matched : doc.skills.flatMap((group) => group.items)).slice(0, 4)
  const impact = doc.experience[0]?.bullets.find((bullet) => /\d|%/.test(bullet)) ?? doc.experience[0]?.bullets[0]
  return [
    `${role}${years ? ` with ${years} of experience` : ''}${strengths.length ? ` across ${strengths.join(', ')}` : ''}.`,
    impact ? `Recent impact: ${impact.replace(/\.$/, '').replace(/^./, (c) => c.toLowerCase())}.` : '',
  ]
    .filter(Boolean)
    .join(' ')
}

export function tailorSkills(groups: DocSkillGroup[], matched: string[]) {
  const matchedLower = matched.map((skill) => skill.toLowerCase())
  const isMatched = (item: string) =>
    matchedLower.some((skill) => item.toLowerCase() === skill || item.toLowerCase().includes(skill))
  const next = groups.map((group) => ({ ...group, items: stableSort(group.items, (item) => (isMatched(item) ? 1 : 0)) }))
  const present = new Set(next.flatMap((group) => group.items.map((item) => item.toLowerCase())))
  const extra = matched.filter((skill) => skill && !present.has(skill.toLowerCase()) && ![...present].some((item) => item.includes(skill.toLowerCase())))
  for (const group of groupSkills(extra)) {
    const target = next.find((item) => item.label.toLowerCase() === group.label.toLowerCase())
    if (target) target.items = [...group.items, ...target.items]
    else next.push({ ...group, id: newDocId('s') })
  }
  return stableSort(next, (group) => group.items.filter(isMatched).length)
}

export function tailorResumeDoc(doc: ResumeDoc, options: TailorOptions): ResumeDoc {
  const jd = options.jobDescription.trim()
  const base = cleanResumeDoc(doc)
  const notes: string[] = [...base.coachingNotes.filter((note) => !/^JD asks for|^Summary tip/.test(note))]
  if (jd.length < 40) return { ...base, coachingNotes: notes }

  const tokens = jdTokens(jd)
  const matched = options.matchedSkills.filter(Boolean)
  const next: ResumeDoc = {
    ...base,
    skills: tailorSkills(base.skills, matched),
    experience: base.experience.map((entry) => ({
      ...entry,
      bullets: stableSort(entry.bullets, (bullet) => bulletRelevance(bullet, tokens, matched)),
    })),
    projects: stableSort(base.projects, (project) =>
      bulletRelevance(`${project.name} ${project.tech} ${project.bullets.join(' ')}`, tokens, matched),
    ),
  }

  if (!next.headline && next.experience[0]?.title) next.headline = next.experience[0].title
  if (!next.summary) next.summary = draftSummary(next, matched)

  for (const skill of options.missingSkills.filter(Boolean).slice(0, 6)) {
    notes.push(`JD asks for ${skill} — add it only if you have used it, with a bullet that shows where and the result.`)
  }
  if (matched.length && !matched.slice(0, 3).some((skill) => next.summary.toLowerCase().includes(skill.toLowerCase()))) {
    notes.push(`Summary tip: name your strongest matching tools (${matched.slice(0, 3).join(', ')}) in the first sentence.`)
  }
  return { ...next, coachingNotes: [...new Set(notes)].slice(0, 10) }
}

// ---------------------------------------------------------------------------
// Resume health (ATS + recruiter readability checks)
// ---------------------------------------------------------------------------

export type ResumeIssueSeverity = 'fix' | 'improve' | 'tip'

export type ResumeIssue = {
  id: string
  severity: ResumeIssueSeverity
  section: ResumeSectionKey
  entryId?: string
  message: string
}

const PLACEHOLDER_EMAIL_RE = /^(?:abcd?|abc\d*|test|example|your|yourname|name|email|xyz|sample|demo)[0-9._-]*@|@example\.(?:com|org)$/i
const PLACEHOLDER_TEXT_RE =
  /\[[^\]]{2,40}\]|\b(?:company name|university name|college name|your name|job title|month\s*\/\s*year|lorem ipsum|xxxx+)\b/i

export function isPlaceholderPhone(phone: string) {
  const digits = phone.replace(/\D/g, '')
  if (!digits) return false
  return /^(\d)\1+$/.test(digits.slice(-10)) || /1234567890|0123456789/.test(digits)
}

function hasMetric(text: string) {
  return /\d|%|\$|₹|\b(?:doubled|tripled|halved)\b/i.test(text)
}

export function lintResumeDoc(doc: ResumeDoc): ResumeIssue[] {
  const issues: ResumeIssue[] = []
  const add = (issue: ResumeIssue) => issues.push(issue)

  if (!doc.name.trim() || /^(?:your name|name)$/i.test(doc.name.trim())) {
    add({ id: 'contact-name', severity: 'fix', section: 'contact', message: 'Add your full name at the top.' })
  }
  if (!doc.email.trim()) {
    add({ id: 'contact-email', severity: 'fix', section: 'contact', message: 'Add a professional email address.' })
  } else if (PLACEHOLDER_EMAIL_RE.test(doc.email.trim())) {
    add({ id: 'contact-email-placeholder', severity: 'fix', section: 'contact', message: `“${doc.email}” looks like a template placeholder — use your real email.` })
  }
  if (!doc.phone.trim()) {
    add({ id: 'contact-phone', severity: 'improve', section: 'contact', message: 'Add a phone number recruiters can call.' })
  } else if (isPlaceholderPhone(doc.phone)) {
    add({ id: 'contact-phone-placeholder', severity: 'fix', section: 'contact', message: `“${doc.phone}” looks like a placeholder number.` })
  }
  if (!doc.location.trim()) {
    add({ id: 'contact-location', severity: 'tip', section: 'contact', message: 'Add your city (e.g. “Pune, India” or “Remote”) — many ATS filter by location.' })
  }
  if (!doc.links.some((link) => /linkedin/i.test(link))) {
    add({ id: 'contact-linkedin', severity: 'tip', section: 'contact', message: 'Add your LinkedIn URL.' })
  }

  const summary = doc.summary.trim()
  if (!summary) {
    add({ id: 'summary-missing', severity: 'improve', section: 'summary', message: 'Add a 2–4 line professional summary: role, years, top tools, one result.' })
  } else {
    if (summary.length < 140) add({ id: 'summary-short', severity: 'tip', section: 'summary', message: 'Summary is short — add years of experience, core tools, and one measurable result.' })
    if (summary.length > 650) add({ id: 'summary-long', severity: 'improve', section: 'summary', message: 'Summary is long — keep it to 3–4 lines.' })
    if (/^(?:i|my)\b|\bI am\b/i.test(summary)) add({ id: 'summary-first-person', severity: 'tip', section: 'summary', message: 'Drop first-person words (“I”, “my”) in the summary.' })
  }

  const skillCount = doc.skills.reduce((total, group) => total + group.items.length, 0)
  if (skillCount === 0) {
    add({ id: 'skills-missing', severity: 'fix', section: 'skills', message: 'Add a skills section — ATS keyword matching relies on it.' })
  } else {
    if (doc.skills.length === 1 && skillCount > 12) add({ id: 'skills-group', severity: 'tip', section: 'skills', message: 'Group skills by category (Cloud, CI/CD, Languages…) so they scan faster.' })
    if (skillCount > 40) add({ id: 'skills-too-many', severity: 'tip', section: 'skills', message: 'Over 40 skills — keep the ones you can discuss confidently in an interview.' })
  }

  if (doc.experience.length === 0) {
    add({
      id: 'exp-missing',
      severity: doc.projects.length ? 'improve' : 'fix',
      section: 'experience',
      message: doc.projects.length ? 'No work experience — add internships or freelance work if you have any.' : 'Add your work experience (or internships / projects).',
    })
  }
  doc.experience.forEach((entry, index) => {
    const label = entry.title || entry.company || `Role ${index + 1}`
    if (!entry.title.trim()) add({ id: `exp-title-${entry.id}`, severity: 'fix', section: 'experience', entryId: entry.id, message: `${label}: add your job title.` })
    if (!entry.company.trim()) add({ id: `exp-company-${entry.id}`, severity: 'fix', section: 'experience', entryId: entry.id, message: `${label}: add the company name.` })
    if (!entry.start.trim() && !entry.end.trim()) {
      add({ id: `exp-dates-${entry.id}`, severity: 'improve', section: 'experience', entryId: entry.id, message: `${label}: add start and end dates (e.g. Jan 2021 – Present).` })
    } else if (!entry.start.trim()) {
      add({ id: `exp-start-${entry.id}`, severity: 'tip', section: 'experience', entryId: entry.id, message: `${label}: add a start date.` })
    }
    const bullets = cleanBullets(entry.bullets)
    if (bullets.length < 2) {
      add({ id: `exp-bullets-${entry.id}`, severity: 'improve', section: 'experience', entryId: entry.id, message: `${label}: add 3–5 bullets (action + tool + result).` })
    }
    const weak = bullets.filter((bullet) => WEAK_OPENER_RE.test(bullet)).length
    if (weak) add({ id: `exp-weak-${entry.id}`, severity: 'improve', section: 'experience', entryId: entry.id, message: `${label}: ${weak} bullet${weak > 1 ? 's start' : ' starts'} with “Responsible for / Worked on” — lead with an action verb.` })
    if (bullets.length >= 2 && !bullets.some(hasMetric)) {
      add({ id: `exp-metrics-${entry.id}`, severity: 'tip', section: 'experience', entryId: entry.id, message: `${label}: add a number (%, time saved, users, cost) to at least one bullet.` })
    }
    if (bullets.some((bullet) => bullet.length > 260)) {
      add({ id: `exp-long-${entry.id}`, severity: 'tip', section: 'experience', entryId: entry.id, message: `${label}: some bullets run over 2 lines — split or tighten them.` })
    }
  })

  if (doc.education.length === 0) {
    add({ id: 'edu-missing', severity: 'improve', section: 'education', message: 'Add your highest degree.' })
  }
  doc.education.forEach((entry, index) => {
    const label = entry.degree || entry.school || `Education ${index + 1}`
    if (!entry.degree.trim()) add({ id: `edu-degree-${entry.id}`, severity: 'fix', section: 'education', entryId: entry.id, message: `${label}: add the degree name.` })
    if (!entry.school.trim()) add({ id: `edu-school-${entry.id}`, severity: 'improve', section: 'education', entryId: entry.id, message: `${label}: add the university / college name.` })
    if (!entry.end.trim()) add({ id: `edu-year-${entry.id}`, severity: 'tip', section: 'education', entryId: entry.id, message: `${label}: add the graduation year.` })
  })

  const values = [
    doc.name,
    doc.headline,
    doc.location,
    doc.summary,
    ...doc.skills.flatMap((group) => [group.label, ...group.items]),
    ...doc.experience.flatMap((entry) => [entry.title, entry.company, entry.location, entry.start, entry.end, ...entry.bullets]),
    ...doc.projects.flatMap((entry) => [entry.name, entry.tech, ...entry.bullets]),
    ...doc.education.flatMap((entry) => [entry.degree, entry.school, entry.location, entry.details]),
    ...doc.certifications.flatMap((entry) => [entry.name, entry.issuer]),
    ...doc.extras.flatMap((extra) => extra.items),
  ]
  if (values.some((value) => PLACEHOLDER_TEXT_RE.test(value))) {
    add({ id: 'placeholder-text', severity: 'fix', section: 'contact', message: 'Template placeholder text (like [University Name] or “Company name”) is still in the resume.' })
  }

  const words = [doc.summary, ...doc.experience.flatMap((entry) => entry.bullets), ...doc.projects.flatMap((entry) => entry.bullets)]
    .join(' ')
    .split(/\s+/)
    .filter(Boolean).length
  if (words > 850) add({ id: 'length', severity: 'tip', section: 'experience', message: 'Resume is likely over 2 pages — trim older roles to 2–3 bullets.' })
  if (contactParts(doc).length === 0) {
    add({ id: 'contact-empty', severity: 'fix', section: 'contact', message: 'Add contact details below your name.' })
  }

  return issues
}

export function resumeHealthScore(issues: ResumeIssue[]) {
  const penalty = issues.reduce(
    (total, issue) => total + (issue.severity === 'fix' ? 10 : issue.severity === 'improve' ? 5 : 2),
    0,
  )
  return Math.max(5, Math.min(100, 100 - penalty))
}

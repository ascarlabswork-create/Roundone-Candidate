/** Structured resume used by Resume Studio — every field is individually editable. */

export type DocSkillGroup = { id: string; label: string; items: string[] }

export type DocExperience = {
  id: string
  title: string
  company: string
  location: string
  start: string
  end: string
  bullets: string[]
}

export type DocProject = {
  id: string
  name: string
  tech: string
  link: string
  start: string
  end: string
  bullets: string[]
}

export type DocEducation = {
  id: string
  degree: string
  school: string
  location: string
  start: string
  end: string
  details: string
}

export type DocCertification = { id: string; name: string; issuer: string; date: string }

export type DocExtraSection = { id: string; title: string; items: string[] }

export type ResumeDoc = {
  version: 1
  name: string
  headline: string
  email: string
  phone: string
  location: string
  links: string[]
  summary: string
  skills: DocSkillGroup[]
  experience: DocExperience[]
  projects: DocProject[]
  education: DocEducation[]
  certifications: DocCertification[]
  extras: DocExtraSection[]
  /** Advice for the candidate — never rendered on the resume itself. */
  coachingNotes: string[]
}

export type ResumeSectionKey =
  | 'contact'
  | 'summary'
  | 'skills'
  | 'experience'
  | 'projects'
  | 'education'
  | 'certifications'
  | 'extras'

export const RESUME_DOC_MARKER = 'JOBROUND_RESUME_DOC_V1'
const ENCODED_MAX = 14_000

let idCounter = 0

export function newDocId(prefix = 'r') {
  idCounter += 1
  return `${prefix}${Date.now().toString(36)}${idCounter.toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

export function emptyResumeDoc(): ResumeDoc {
  return {
    version: 1,
    name: '',
    headline: '',
    email: '',
    phone: '',
    location: '',
    links: [],
    summary: '',
    skills: [],
    experience: [],
    projects: [],
    education: [],
    certifications: [],
    extras: [],
    coachingNotes: [],
  }
}

export function emptyExperience(): DocExperience {
  return { id: newDocId('x'), title: '', company: '', location: '', start: '', end: '', bullets: [''] }
}

export function emptyProject(): DocProject {
  return { id: newDocId('p'), name: '', tech: '', link: '', start: '', end: '', bullets: [''] }
}

export function emptyEducation(): DocEducation {
  return { id: newDocId('e'), degree: '', school: '', location: '', start: '', end: '', details: '' }
}

export function emptyCertification(): DocCertification {
  return { id: newDocId('c'), name: '', issuer: '', date: '' }
}

export function emptySkillGroup(label = ''): DocSkillGroup {
  return { id: newDocId('s'), label, items: [] }
}

export function emptyExtraSection(title = 'Achievements'): DocExtraSection {
  return { id: newDocId('o'), title, items: [''] }
}

// ---------------------------------------------------------------------------
// Coercion (used for storage and AI responses — tolerant of snake/camel case)
// ---------------------------------------------------------------------------

function rec(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function str(value: unknown, max = 300) {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  if (typeof value !== 'string') return ''
  return value.replace(/\s+/g, ' ').trim().slice(0, max)
}

function strList(value: unknown, maxItems: number, maxLen: number) {
  if (typeof value === 'string') {
    return value
      .split(/\n|,(?![^(]*\))/)
      .map((item) => str(item, maxLen))
      .filter(Boolean)
      .slice(0, maxItems)
  }
  if (!Array.isArray(value)) return []
  const out: string[] = []
  for (const item of value) {
    const text = str(item, maxLen)
    if (text) out.push(text)
    if (out.length >= maxItems) break
  }
  return out
}

function pick(row: Record<string, unknown>, ...keys: string[]) {
  for (const key of keys) {
    if (row[key] != null) return row[key]
  }
  return undefined
}

function list(value: unknown) {
  return Array.isArray(value) ? value : []
}

export function coerceResumeDoc(value: unknown): ResumeDoc | null {
  const row = rec(value)
  if (!row) return null
  const doc = emptyResumeDoc()
  doc.name = str(pick(row, 'name', 'full_name', 'fullName'), 80)
  doc.headline = str(pick(row, 'headline', 'title', 'target_title'), 120)
  const contact = { ...row, ...(rec(row.contact) ?? {}) }
  doc.email = str(pick(contact, 'email'), 120)
  doc.phone = str(pick(contact, 'phone', 'mobile'), 40)
  doc.location = str(pick(contact, 'location', 'city', 'address'), 80)
  doc.links = strList(pick(contact, 'links', 'urls', 'profiles'), 5, 160)
  doc.summary = str(pick(row, 'summary', 'professional_summary', 'profile'), 1200)

  for (const item of list(pick(row, 'skills', 'skill_groups', 'skillGroups'))) {
    if (typeof item === 'string') {
      const text = str(item, 60)
      if (!text) continue
      const loose = doc.skills.find((group) => group.label === 'Skills') ?? doc.skills[doc.skills.push(emptySkillGroup('Skills')) - 1]!
      loose.items.push(text)
      continue
    }
    const group = rec(item)
    if (!group) continue
    const items = strList(pick(group, 'items', 'skills', 'values'), 40, 60)
    if (items.length === 0) continue
    doc.skills.push({ id: newDocId('s'), label: str(pick(group, 'label', 'category', 'name'), 50), items })
  }

  for (const item of list(pick(row, 'experience', 'experiences', 'work_experience'))) {
    const entry = rec(item)
    if (!entry) continue
    const next: DocExperience = {
      id: newDocId('x'),
      title: str(pick(entry, 'title', 'role', 'position', 'designation'), 120),
      company: str(pick(entry, 'company', 'organization', 'employer'), 120),
      location: str(pick(entry, 'location', 'city'), 80),
      start: str(pick(entry, 'start', 'start_date', 'startDate', 'from'), 30),
      end: str(pick(entry, 'end', 'end_date', 'endDate', 'to'), 30),
      bullets: strList(pick(entry, 'bullets', 'highlights', 'achievements', 'responsibilities'), 12, 400),
    }
    if (!next.title && !next.company && next.bullets.length === 0) continue
    doc.experience.push(next)
  }

  for (const item of list(pick(row, 'projects'))) {
    const entry = rec(item)
    if (!entry) continue
    const tech = pick(entry, 'tech', 'technologies', 'stack')
    const next: DocProject = {
      id: newDocId('p'),
      name: str(pick(entry, 'name', 'title'), 120),
      tech: Array.isArray(tech) ? strList(tech, 16, 40).join(', ') : str(tech, 240),
      link: str(pick(entry, 'link', 'url'), 160),
      start: str(pick(entry, 'start', 'start_date', 'startDate'), 30),
      end: str(pick(entry, 'end', 'end_date', 'endDate'), 30),
      bullets: strList(pick(entry, 'bullets', 'highlights', 'description'), 8, 400),
    }
    if (!next.name && next.bullets.length === 0) continue
    doc.projects.push(next)
  }

  for (const item of list(pick(row, 'education'))) {
    const entry = rec(item)
    if (!entry) continue
    const next: DocEducation = {
      id: newDocId('e'),
      degree: str(pick(entry, 'degree', 'qualification'), 160),
      school: str(pick(entry, 'school', 'institution', 'university', 'college'), 160),
      location: str(pick(entry, 'location', 'city'), 80),
      start: str(pick(entry, 'start', 'start_date', 'startDate'), 30),
      end: str(pick(entry, 'end', 'end_date', 'endDate', 'year', 'graduation'), 30),
      details: str(pick(entry, 'details', 'gpa', 'score', 'notes'), 300),
    }
    if (!next.degree && !next.school) continue
    doc.education.push(next)
  }

  for (const item of list(pick(row, 'certifications', 'certificates'))) {
    if (typeof item === 'string') {
      const name = str(item, 160)
      if (name) doc.certifications.push({ id: newDocId('c'), name, issuer: '', date: '' })
      continue
    }
    const entry = rec(item)
    if (!entry) continue
    const name = str(pick(entry, 'name', 'title'), 160)
    if (!name) continue
    doc.certifications.push({
      id: newDocId('c'),
      name,
      issuer: str(pick(entry, 'issuer', 'authority', 'organization'), 120),
      date: str(pick(entry, 'date', 'year'), 30),
    })
  }

  for (const item of list(pick(row, 'extras', 'additional', 'other_sections'))) {
    const entry = rec(item)
    if (!entry) continue
    const title = str(pick(entry, 'title', 'name', 'label'), 60)
    const items = strList(pick(entry, 'items', 'bullets', 'lines'), 12, 300)
    if (!title || items.length === 0) continue
    doc.extras.push({ id: newDocId('o'), title, items })
  }

  doc.coachingNotes = strList(pick(row, 'coachingNotes', 'coaching_notes', 'notes'), 10, 280)
  return doc
}

// ---------------------------------------------------------------------------
// Storage encoding — kept in candidate_resumes.draft_text
// ---------------------------------------------------------------------------

function stripIds(doc: ResumeDoc) {
  return {
    ...doc,
    skills: doc.skills.map(({ id: _id, ...rest }) => rest),
    experience: doc.experience.map(({ id: _id, ...rest }) => rest),
    projects: doc.projects.map(({ id: _id, ...rest }) => rest),
    education: doc.education.map(({ id: _id, ...rest }) => rest),
    certifications: doc.certifications.map(({ id: _id, ...rest }) => rest),
    extras: doc.extras.map(({ id: _id, ...rest }) => rest),
  }
}

export function encodeResumeDoc(doc: ResumeDoc): string {
  let encoded = `${RESUME_DOC_MARKER}\n${JSON.stringify(stripIds(doc))}`
  if (encoded.length <= ENCODED_MAX) return encoded
  const trimmed: ResumeDoc = {
    ...doc,
    coachingNotes: [],
    summary: doc.summary.slice(0, 700),
    experience: doc.experience.map((entry) => ({
      ...entry,
      bullets: entry.bullets.slice(0, 8).map((bullet) => bullet.slice(0, 260)),
    })),
    projects: doc.projects.map((entry) => ({
      ...entry,
      bullets: entry.bullets.slice(0, 5).map((bullet) => bullet.slice(0, 220)),
    })),
  }
  encoded = `${RESUME_DOC_MARKER}\n${JSON.stringify(stripIds(trimmed))}`
  return encoded.slice(0, ENCODED_MAX)
}

export function isEncodedResumeDoc(text: string | null | undefined) {
  return Boolean(text && text.startsWith(RESUME_DOC_MARKER))
}

export function decodeResumeDoc(text: string | null | undefined): ResumeDoc | null {
  if (!text || !isEncodedResumeDoc(text)) return null
  try {
    return coerceResumeDoc(JSON.parse(text.slice(RESUME_DOC_MARKER.length).trim()))
  } catch {
    return null
  }
}

// ---------------------------------------------------------------------------
// Display helpers
// ---------------------------------------------------------------------------

export function formatDateRange(start: string, end: string) {
  const a = start.trim()
  const b = end.trim()
  if (a && b) return `${a} – ${b}`
  return a || b
}

export function contactParts(doc: ResumeDoc) {
  return [doc.location, doc.phone, doc.email, ...doc.links.map(displayLink)]
    .map((item) => item.trim())
    .filter(Boolean)
}

export function displayLink(link: string) {
  return link.trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '')
}

export function hasResumeContent(doc: ResumeDoc) {
  return Boolean(
    doc.name.trim() ||
      doc.summary.trim() ||
      doc.experience.length ||
      doc.education.length ||
      doc.skills.some((group) => group.items.length),
  )
}

export function cleanBullets(bullets: string[]) {
  return bullets.map((bullet) => bullet.trim()).filter(Boolean)
}

/** Plain-text ATS export (copy / .txt). */
export function resumeDocToPlainText(doc: ResumeDoc, sectionOrder: ResumeSectionKey[] = DEFAULT_SECTION_ORDER) {
  const out: string[] = []
  out.push(doc.name.trim() || 'Your Name')
  if (doc.headline.trim()) out.push(doc.headline.trim())
  const contact = contactParts(doc)
  if (contact.length) out.push(contact.join(' | '))

  const heading = (title: string) => {
    out.push('')
    out.push(title.toUpperCase())
  }

  for (const key of sectionOrder) {
    if (key === 'summary' && doc.summary.trim()) {
      heading('Professional Summary')
      out.push(doc.summary.trim())
    }
    if (key === 'skills') {
      const groups = doc.skills.filter((group) => group.items.length)
      if (groups.length) {
        heading('Skills')
        for (const group of groups) {
          out.push(group.label.trim() ? `${group.label.trim()}: ${group.items.join(', ')}` : group.items.join(', '))
        }
      }
    }
    if (key === 'experience' && doc.experience.length) {
      heading('Professional Experience')
      for (const entry of doc.experience) {
        const top = [entry.title, entry.company].map((item) => item.trim()).filter(Boolean).join(', ')
        const meta = [entry.location.trim(), formatDateRange(entry.start, entry.end)].filter(Boolean).join(' | ')
        out.push([top, meta].filter(Boolean).join(' | '))
        for (const bullet of cleanBullets(entry.bullets)) out.push(`• ${bullet}`)
        out.push('')
      }
      if (out[out.length - 1] === '') out.pop()
    }
    if (key === 'projects' && doc.projects.length) {
      heading('Projects')
      for (const entry of doc.projects) {
        const top = [entry.name.trim(), entry.tech.trim()].filter(Boolean).join(' | ')
        const meta = [entry.link.trim(), formatDateRange(entry.start, entry.end)].filter(Boolean).join(' | ')
        out.push([top, meta].filter(Boolean).join(' | '))
        for (const bullet of cleanBullets(entry.bullets)) out.push(`• ${bullet}`)
      }
    }
    if (key === 'education' && doc.education.length) {
      heading('Education')
      for (const entry of doc.education) {
        const top = [entry.degree, entry.school, entry.location].map((item) => item.trim()).filter(Boolean).join(', ')
        out.push([top, formatDateRange(entry.start, entry.end)].filter(Boolean).join(' | '))
        if (entry.details.trim()) out.push(entry.details.trim())
      }
    }
    if (key === 'certifications' && doc.certifications.length) {
      heading('Certifications')
      for (const entry of doc.certifications) {
        out.push(`• ${[entry.name, entry.issuer, entry.date].map((item) => item.trim()).filter(Boolean).join(' | ')}`)
      }
    }
    if (key === 'extras') {
      for (const extra of doc.extras) {
        const items = cleanBullets(extra.items)
        if (!extra.title.trim() || items.length === 0) continue
        heading(extra.title)
        for (const item of items) out.push(`• ${item}`)
      }
    }
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

export const DEFAULT_SECTION_ORDER: ResumeSectionKey[] = [
  'summary',
  'skills',
  'experience',
  'projects',
  'education',
  'certifications',
  'extras',
]

function escapeHtml(text: string) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** Word-compatible HTML (.doc) — single column, real text, standard headings. */
export function resumeDocToWordHtml(
  doc: ResumeDoc,
  options: { sectionOrder: ResumeSectionKey[]; fontFamily: string; accent: string },
) {
  const h = escapeHtml
  const body: string[] = []
  body.push(`<p style="text-align:center;font-size:20pt;font-weight:bold;margin:0">${h(doc.name || 'Your Name')}</p>`)
  if (doc.headline.trim()) body.push(`<p style="text-align:center;font-size:11pt;margin:2pt 0 0">${h(doc.headline)}</p>`)
  const contact = contactParts(doc)
  if (contact.length) body.push(`<p style="text-align:center;font-size:10pt;margin:2pt 0 6pt">${h(contact.join(' | '))}</p>`)
  const heading = (title: string) =>
    body.push(
      `<p style="font-size:11pt;font-weight:bold;text-transform:uppercase;color:${options.accent};border-bottom:1px solid #444;margin:10pt 0 4pt;padding-bottom:1pt">${h(title)}</p>`,
    )
  const bullets = (items: string[]) => {
    const clean = cleanBullets(items)
    if (clean.length) body.push(`<ul style="margin:2pt 0 4pt">${clean.map((item) => `<li>${h(item)}</li>`).join('')}</ul>`)
  }

  for (const key of options.sectionOrder) {
    if (key === 'summary' && doc.summary.trim()) {
      heading('Professional Summary')
      body.push(`<p style="margin:0">${h(doc.summary)}</p>`)
    }
    if (key === 'skills') {
      const groups = doc.skills.filter((group) => group.items.length)
      if (groups.length) {
        heading('Skills')
        for (const group of groups) {
          body.push(
            `<p style="margin:0 0 1pt">${group.label.trim() ? `<b>${h(group.label)}:</b> ` : ''}${h(group.items.join(', '))}</p>`,
          )
        }
      }
    }
    if (key === 'experience' && doc.experience.length) {
      heading('Professional Experience')
      for (const entry of doc.experience) {
        body.push(
          `<p style="margin:6pt 0 0"><b>${h(entry.title || 'Role')}</b>${entry.company ? `, ${h(entry.company)}` : ''}</p>`,
        )
        const meta = [entry.location, formatDateRange(entry.start, entry.end)].filter((item) => item.trim())
        if (meta.length) body.push(`<p style="margin:0;font-style:italic">${h(meta.join(' | '))}</p>`)
        bullets(entry.bullets)
      }
    }
    if (key === 'projects' && doc.projects.length) {
      heading('Projects')
      for (const entry of doc.projects) {
        body.push(
          `<p style="margin:6pt 0 0"><b>${h(entry.name || 'Project')}</b>${entry.tech ? ` | <i>${h(entry.tech)}</i>` : ''}${
            formatDateRange(entry.start, entry.end) ? ` | ${h(formatDateRange(entry.start, entry.end))}` : ''
          }</p>`,
        )
        bullets(entry.bullets)
      }
    }
    if (key === 'education' && doc.education.length) {
      heading('Education')
      for (const entry of doc.education) {
        body.push(
          `<p style="margin:4pt 0 0"><b>${h(entry.degree)}</b>${entry.school ? `, ${h(entry.school)}` : ''}${
            entry.location ? `, ${h(entry.location)}` : ''
          }${formatDateRange(entry.start, entry.end) ? ` | ${h(formatDateRange(entry.start, entry.end))}` : ''}</p>`,
        )
        if (entry.details.trim()) body.push(`<p style="margin:0">${h(entry.details)}</p>`)
      }
    }
    if (key === 'certifications' && doc.certifications.length) {
      heading('Certifications')
      bullets(doc.certifications.map((entry) => [entry.name, entry.issuer, entry.date].filter((item) => item.trim()).join(' | ')))
    }
    if (key === 'extras') {
      for (const extra of doc.extras) {
        if (!extra.title.trim() || cleanBullets(extra.items).length === 0) continue
        heading(extra.title)
        bullets(extra.items)
      }
    }
  }

  return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>${h(
    doc.name || 'Resume',
  )}</title><style>@page{size:A4;margin:0.6in}body{font-family:${options.fontFamily};font-size:10.5pt;line-height:1.3;color:#111}ul{padding-left:16pt}li{margin:0 0 1pt}</style></head><body>${body.join(
    '',
  )}</body></html>`
}

export const SAMPLE_RESUME_DOC: ResumeDoc = {
  version: 1,
  name: 'Alex Morgan',
  headline: 'Senior DevOps Engineer',
  email: 'alex.morgan@email.com',
  phone: '+1 555 010 2030',
  location: 'Austin, TX',
  links: ['linkedin.com/in/alexmorgan', 'github.com/alexmorgan'],
  summary:
    'DevOps engineer with 6+ years of experience building CI/CD pipelines, Kubernetes platforms, and AWS infrastructure for high-traffic SaaS products. Cut release time from days to minutes and led cloud cost programs saving $400K a year.',
  skills: [
    { id: 's1', label: 'Cloud', items: ['AWS (EC2, EKS, S3, RDS, IAM)', 'Azure'] },
    { id: 's2', label: 'Containers & IaC', items: ['Docker', 'Kubernetes', 'Helm', 'Terraform', 'Ansible'] },
    { id: 's3', label: 'CI/CD', items: ['Jenkins', 'GitHub Actions', 'Argo CD'] },
    { id: 's4', label: 'Monitoring', items: ['Prometheus', 'Grafana', 'ELK'] },
    { id: 's5', label: 'Languages', items: ['Python', 'Bash', 'Go'] },
  ],
  experience: [
    {
      id: 'x1',
      title: 'Senior DevOps Engineer',
      company: 'Northwind Labs',
      location: 'Austin, TX',
      start: 'Mar 2022',
      end: 'Present',
      bullets: [
        'Migrated 40+ services to Amazon EKS with Helm and Argo CD, cutting deploy time from 45 to 6 minutes',
        'Built Terraform modules for 3 AWS accounts, reducing environment setup from 2 weeks to 1 day',
        'Introduced Prometheus and Grafana alerting that lowered P1 incidents by 35%',
      ],
    },
    {
      id: 'x2',
      title: 'DevOps Engineer',
      company: 'Contoso Software',
      location: 'Remote',
      start: 'Jun 2019',
      end: 'Feb 2022',
      bullets: [
        'Automated Jenkins pipelines for 25 microservices, enabling 10+ releases per day',
        'Containerized legacy Java apps with Docker, saving $120K in annual hosting costs',
      ],
    },
  ],
  projects: [
    {
      id: 'p1',
      name: 'Self-healing K8s Platform',
      tech: 'Kubernetes, Go, Prometheus',
      link: '',
      start: '',
      end: '2023',
      bullets: ['Wrote an operator that auto-remediates failed pods, cutting manual on-call actions by 50%'],
    },
  ],
  education: [
    {
      id: 'e1',
      degree: 'B.S. Computer Science',
      school: 'University of Texas',
      location: 'Austin, TX',
      start: '',
      end: '2019',
      details: 'GPA 3.7/4.0',
    },
  ],
  certifications: [
    { id: 'c1', name: 'AWS Certified Solutions Architect – Associate', issuer: 'Amazon Web Services', date: '2023' },
    { id: 'c2', name: 'Certified Kubernetes Administrator (CKA)', issuer: 'CNCF', date: '2022' },
  ],
  extras: [],
  coachingNotes: [],
}

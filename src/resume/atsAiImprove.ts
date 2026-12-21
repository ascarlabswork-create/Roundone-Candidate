import { RESUME_AI_FUNCTION, RESUME_TEXT_MAX } from './aiModel.ts'
import type { AtsTemplateId } from './atsTemplates.ts'
import {
  cleanBullets,
  coerceResumeDoc,
  encodeResumeDoc,
  hasResumeContent,
  type DocExperience,
  type ResumeDoc,
} from './resumeDoc.ts'
import { groupSkills, parseResumeToDoc } from './resumeDocParse.ts'
import {
  bulletRelevance,
  cleanResumeDoc,
  draftSummary,
  polishBullet,
  polishResumeDoc,
  tailorResumeDoc,
  tailorSkills,
} from './resumeDocTools.ts'

export const ATS_AI_DOC_MODE = 'ats_resume_doc'
const LEGACY_IMPROVE_MODE = 'ats_improve'
const DOC_TIMEOUT_MS = 45_000

export type AtsAiTarget = 'all' | 'summary' | 'skills' | 'experience' | 'projects' | 'education'

export type AtsAiImproveInput = {
  resumeText: string
  doc?: ResumeDoc | null
  jobDescription?: string
  templateId: AtsTemplateId
  matchedSkills?: string[]
  missingSkills?: string[]
  suggestions?: string[]
}

export type AtsAiImproveOutcome =
  | { ok: true; doc: ResumeDoc; text: string; source: 'ai' | 'local'; coachingNotes: string[] }
  | { ok: false; reason: 'unavailable' | 'empty' }

export type AtsSectionImproveInput = {
  doc: ResumeDoc
  resumeText: string
  target: Exclude<AtsAiTarget, 'all'>
  entryId?: string
  jobDescription: string
  matchedSkills?: string[]
  missingSkills?: string[]
}

export type AtsSectionImproveOutcome =
  | { ok: true; doc: ResumeDoc; source: 'ai' | 'local' }
  | { ok: false; reason: 'unavailable' | 'empty' }

function withTimeout<T>(promise: Promise<T>, ms: number) {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error) => {
        clearTimeout(timer)
        reject(error)
      },
    )
  })
}

function docForAi(doc: ResumeDoc) {
  return {
    name: doc.name,
    headline: doc.headline,
    summary: doc.summary,
    skills: doc.skills.map((group) => ({ label: group.label, items: group.items })),
    experience: doc.experience.map((entry) => ({
      title: entry.title,
      company: entry.company,
      location: entry.location,
      start: entry.start,
      end: entry.end,
      bullets: cleanBullets(entry.bullets),
    })),
    projects: doc.projects.map((entry) => ({
      name: entry.name,
      tech: entry.tech,
      start: entry.start,
      end: entry.end,
      bullets: cleanBullets(entry.bullets),
    })),
    education: doc.education.map((entry) => ({
      degree: entry.degree,
      school: entry.school,
      location: entry.location,
      start: entry.start,
      end: entry.end,
      details: entry.details,
    })),
    certifications: doc.certifications.map((entry) => ({ name: entry.name, issuer: entry.issuer, date: entry.date })),
  }
}

async function invokeAssist(body: Record<string, unknown>) {
  const { supabase } = await import('../lib/supabase.ts')
  const { data, error } = await withTimeout(supabase.functions.invoke(RESUME_AI_FUNCTION, { body }), DOC_TIMEOUT_MS)
  if (error || data == null || typeof data !== 'object') return null
  if ('error' in (data as Record<string, unknown>)) return null
  return data as Record<string, unknown>
}

async function requestRemoteDoc(args: {
  doc: ResumeDoc
  resumeText: string
  jobDescription: string
  matchedSkills: string[]
  missingSkills: string[]
  target: AtsAiTarget
}): Promise<{ doc: ResumeDoc; notes: string[] } | null> {
  try {
    const data = await invokeAssist({
      mode: ATS_AI_DOC_MODE,
      target: args.target,
      resume_text: args.resumeText.trim().slice(0, RESUME_TEXT_MAX),
      resume_doc: docForAi(args.doc),
      job_description: args.jobDescription.trim().slice(0, 12_000),
      matched_skills: args.matchedSkills.slice(0, 16),
      missing_skills: args.missingSkills.slice(0, 16),
    })
    if (!data) return null
    const doc = coerceResumeDoc(data.resume)
    if (!doc) return null
    const notes = Array.isArray(data.coaching_notes)
      ? data.coaching_notes.filter((note): note is string => typeof note === 'string').slice(0, 8)
      : []
    return { doc, notes }
  } catch {
    return null
  }
}

/** Older deployments only return plain text; parse it so the studio still gets structure. */
async function requestLegacyText(input: AtsAiImproveInput): Promise<ResumeDoc | null> {
  try {
    const data = await invokeAssist({
      mode: LEGACY_IMPROVE_MODE,
      resume_text: input.resumeText.trim().slice(0, RESUME_TEXT_MAX),
      job_description: (input.jobDescription ?? '').trim().slice(0, 12_000),
      template_id: input.templateId,
      matched_skills: (input.matchedSkills ?? []).slice(0, 12),
      missing_skills: (input.missingSkills ?? []).slice(0, 12),
      suggestions: (input.suggestions ?? []).slice(0, 8),
    })
    const text = typeof data?.improved_text === 'string' ? data.improved_text : ''
    if (text.trim().length < 80) return null
    const [body, notes] = text.split(/\n\s*COACHING NOTES\s*\n/i)
    const doc = parseResumeToDoc(body ?? text)
    if (!hasResumeContent(doc)) return null
    doc.coachingNotes = (notes ?? '')
      .split('\n')
      .map((line) => line.replace(/^[-*•]\s*/, '').trim())
      .filter(Boolean)
      .slice(0, 8)
    return doc
  } catch {
    return null
  }
}

// ---------------------------------------------------------------------------
// Honesty guards — AI may rewrite wording, never facts
// ---------------------------------------------------------------------------

function keepFact(base: string, next: string) {
  return base.trim() ? base : next
}

function mergeExperience(base: DocExperience[], next: DocExperience[]): DocExperience[] {
  if (base.length === 0) return next
  return base.map((entry, index) => {
    const ai = next[index]
    if (!ai) return entry
    const bullets = cleanBullets(ai.bullets)
    return {
      ...entry,
      title: keepFact(entry.title, ai.title),
      company: keepFact(entry.company, ai.company),
      location: keepFact(entry.location, ai.location),
      start: keepFact(entry.start, ai.start),
      end: keepFact(entry.end, ai.end),
      bullets: bullets.length >= Math.min(2, cleanBullets(entry.bullets).length) ? bullets : entry.bullets,
    }
  })
}

function skillAllowed(item: string, evidence: string) {
  const key = item.toLowerCase().replace(/\s*\(.*\)\s*/g, '').trim()
  if (!key) return false
  return evidence.includes(key)
}

function mergeAiDoc(base: ResumeDoc, ai: ResumeDoc, resumeText: string, target: AtsAiTarget): ResumeDoc {
  const evidence = `${resumeText}\n${JSON.stringify(base.skills)}`.toLowerCase()
  const next: ResumeDoc = { ...base }

  if (target === 'all' || target === 'summary') {
    if (ai.summary.trim().length >= 60) next.summary = ai.summary
    if (target === 'all' && !base.headline.trim() && ai.headline.trim()) next.headline = ai.headline
  }
  if (target === 'all' || target === 'skills') {
    const groups = ai.skills
      .map((group) => ({ ...group, items: group.items.filter((item) => skillAllowed(item, evidence)) }))
      .filter((group) => group.items.length)
    if (groups.length) next.skills = groups
  }
  if (target === 'all' || target === 'experience') {
    next.experience = mergeExperience(base.experience, ai.experience)
  }
  if (target === 'all' || target === 'projects') {
    if (base.projects.length) {
      next.projects = base.projects.map((entry, index) => {
        const project = ai.projects[index]
        if (!project) return entry
        const bullets = cleanBullets(project.bullets)
        return {
          ...entry,
          name: keepFact(entry.name, project.name),
          tech: keepFact(entry.tech, project.tech),
          bullets: bullets.length ? bullets : entry.bullets,
        }
      })
    }
  }
  if (target === 'all' || target === 'education') {
    if (ai.education.length === base.education.length) {
      next.education = base.education.map((entry, index) => {
        const edu = ai.education[index]!
        return {
          ...entry,
          degree: edu.degree || entry.degree,
          school: edu.school || entry.school,
          location: keepFact(entry.location, edu.location),
          start: keepFact(entry.start, edu.start),
          end: keepFact(entry.end, edu.end),
          details: edu.details || entry.details,
        }
      })
    }
  }
  return next
}

// ---------------------------------------------------------------------------
// Full improve
// ---------------------------------------------------------------------------

export function baseDocFor(input: { resumeText: string; doc?: ResumeDoc | null }) {
  if (input.doc && hasResumeContent(input.doc)) return cleanResumeDoc(input.doc)
  return cleanResumeDoc(parseResumeToDoc(input.resumeText))
}

export function improveResumeDocLocally(input: AtsAiImproveInput): ResumeDoc {
  const base = baseDocFor(input)
  return tailorResumeDoc(polishResumeDoc(base), {
    jobDescription: input.jobDescription ?? '',
    matchedSkills: input.matchedSkills ?? [],
    missingSkills: input.missingSkills ?? [],
  })
}

/** Spend-backed improve: structured AI rewrite, falling back to the local polish. */
export async function requestAtsAiImprove(input: AtsAiImproveInput): Promise<AtsAiImproveOutcome> {
  if (input.resumeText.trim().length < 60 && !input.doc) return { ok: false, reason: 'empty' }
  const base = baseDocFor(input)
  const tailorOptions = {
    jobDescription: input.jobDescription ?? '',
    matchedSkills: input.matchedSkills ?? [],
    missingSkills: input.missingSkills ?? [],
  }

  const remote = await requestRemoteDoc({
    doc: base,
    resumeText: input.resumeText,
    jobDescription: tailorOptions.jobDescription,
    matchedSkills: tailorOptions.matchedSkills,
    missingSkills: tailorOptions.missingSkills,
    target: 'all',
  })
  if (remote && hasResumeContent(remote.doc)) {
    const merged = polishResumeDoc(mergeAiDoc(base, remote.doc, input.resumeText, 'all'))
    const tailored = tailorResumeDoc(merged, tailorOptions)
    tailored.coachingNotes = [...new Set([...remote.notes, ...tailored.coachingNotes])].slice(0, 10)
    return { ok: true, doc: tailored, text: encodeResumeDoc(tailored), source: 'ai', coachingNotes: tailored.coachingNotes }
  }

  const legacy = await requestLegacyText(input)
  if (legacy) {
    const merged = polishResumeDoc(mergeAiDoc(base, legacy, input.resumeText, 'all'))
    const tailored = tailorResumeDoc(merged, tailorOptions)
    tailored.coachingNotes = [...new Set([...legacy.coachingNotes, ...tailored.coachingNotes])].slice(0, 10)
    return { ok: true, doc: tailored, text: encodeResumeDoc(tailored), source: 'ai', coachingNotes: tailored.coachingNotes }
  }

  const local = improveResumeDocLocally(input)
  if (!hasResumeContent(local)) return { ok: false, reason: 'unavailable' }
  return { ok: true, doc: local, text: encodeResumeDoc(local), source: 'local', coachingNotes: local.coachingNotes }
}

// ---------------------------------------------------------------------------
// Section improve
// ---------------------------------------------------------------------------

function improveSectionLocally(input: AtsSectionImproveInput): ResumeDoc {
  const doc = cleanResumeDoc(input.doc)
  const matched = input.matchedSkills ?? []
  const tokens = input.jobDescription.toLowerCase().split(/[^a-z0-9+#./-]+/).filter((token) => token.length >= 3)
  const rank = (bullets: string[]) =>
    bullets
      .map(polishBullet)
      .filter(Boolean)
      .map((bullet, index) => ({ bullet, index, score: bulletRelevance(bullet, tokens, matched) }))
      .sort((a, b) => b.score - a.score || a.index - b.index)
      .map(({ bullet }) => bullet)

  switch (input.target) {
    case 'summary': {
      const existing = doc.summary.replace(/^(?:i am|i'm|i have)\s+/i, '').trim()
      if (!existing) return { ...doc, summary: draftSummary(doc, matched) }
      const missingStrengths = matched.filter((skill) => !existing.toLowerCase().includes(skill.toLowerCase())).slice(0, 4)
      const summary = missingStrengths.length
        ? `${existing.replace(/\.?$/, '.')} Core strengths include ${missingStrengths.join(', ')}.`
        : existing
      return { ...doc, summary: summary.charAt(0).toUpperCase() + summary.slice(1) }
    }
    case 'skills': {
      const all = doc.skills.flatMap((group) => group.items)
      const groups = doc.skills.length <= 1 && all.length >= 6 ? groupSkills(all) : doc.skills
      return { ...doc, skills: tailorSkills(groups, matched) }
    }
    case 'experience':
      return {
        ...doc,
        experience: doc.experience.map((entry) =>
          !input.entryId || entry.id === input.entryId ? { ...entry, bullets: rank(entry.bullets) } : entry,
        ),
      }
    case 'projects':
      return {
        ...doc,
        projects: doc.projects.map((entry) =>
          !input.entryId || entry.id === input.entryId ? { ...entry, bullets: rank(entry.bullets) } : entry,
        ),
      }
    case 'education':
      return doc
  }
}

/** Rewrite one section (or one role) toward the JD — remote AI with local fallback. */
export async function requestAtsSectionImprove(input: AtsSectionImproveInput): Promise<AtsSectionImproveOutcome> {
  if (!hasResumeContent(input.doc)) return { ok: false, reason: 'empty' }
  const focus: ResumeDoc =
    input.entryId && (input.target === 'experience' || input.target === 'projects')
      ? {
          ...input.doc,
          experience: input.doc.experience.filter((entry) => entry.id === input.entryId),
          projects: input.doc.projects.filter((entry) => entry.id === input.entryId),
        }
      : input.doc

  const remote = await requestRemoteDoc({
    doc: focus,
    resumeText: input.resumeText,
    jobDescription: input.jobDescription,
    matchedSkills: input.matchedSkills ?? [],
    missingSkills: input.missingSkills ?? [],
    target: input.target,
  })

  if (remote) {
    const merged = mergeAiDoc(focus, remote.doc, input.resumeText, input.target)
    const polished = polishResumeDoc(merged)
    let next: ResumeDoc
    if (input.entryId && input.target === 'experience') {
      const updated = polished.experience[0]
      next = {
        ...input.doc,
        experience: input.doc.experience.map((entry) => (entry.id === input.entryId && updated ? { ...updated, id: entry.id } : entry)),
      }
    } else if (input.entryId && input.target === 'projects') {
      const updated = polished.projects[0]
      next = {
        ...input.doc,
        projects: input.doc.projects.map((entry) => (entry.id === input.entryId && updated ? { ...updated, id: entry.id } : entry)),
      }
    } else {
      next = { ...input.doc, [input.target]: polished[input.target] } as ResumeDoc
    }
    return { ok: true, doc: next, source: 'ai' }
  }

  const local = improveSectionLocally(input)
  return { ok: true, doc: local, source: 'local' }
}

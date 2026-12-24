export type RelatedSkillsRequest = {
  skills: string[]
  vocabulary: string[]
}

export type RelatedSkill = {
  skill: string
  reason: string
}

const MAX_SELECTED = 12
const MAX_VOCABULARY = 250
const MAX_RESULTS = 8

function clip(value: unknown, max: number) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : ""
}

function uniqueList(raw: unknown, max: number, length: number) {
  const list = Array.isArray(raw) ? raw : []
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of list) {
    const value = clip(item, length)
    const key = value.toLowerCase()
    if (value.length < 1 || seen.has(key)) continue
    seen.add(key)
    out.push(value)
    if (out.length >= max) break
  }
  return out
}

export function readRelatedSkillsRequest(body: Record<string, unknown>): RelatedSkillsRequest | null {
  const skills = uniqueList(body.skills, MAX_SELECTED, 60)
  const vocabulary = uniqueList(body.vocabulary, MAX_VOCABULARY, 60)
  if (skills.length === 0 || vocabulary.length === 0) return null
  return { skills, vocabulary }
}

export function relatedSkillsSystemPrompt() {
  return [
    "A candidate searched for mock interviewers by skill and found none who are available. Suggest alternative skills to search for.",
    "Work for any domain: software, data, cloud, SAP/ERP, finance, healthcare, HR, sales, marketing, design, operations.",
    "Pick ONLY from the vocabulary list (skills interviewers on the platform offer). Copy each skill exactly as written there.",
    "A good suggestion practises much of the same interview content: the same ecosystem (Spring Boot for Java), a sibling or superset",
    "skill (Kotlin for Java on Android, PostgreSQL for MySQL), the discipline the skill belongs to (Data Analysis for Pandas),",
    "or a close competitor whose interview overlaps strongly (Azure for AWS).",
    "Never suggest a skill already in the candidate's list or a mere rewording of it. Never suggest generic soft skills.",
    "Return at most 8, best first. Return an empty list when nothing in the vocabulary is genuinely related.",
    "reason: one short sentence (max 90 characters) saying how it relates to the candidate's skills.",
    'Return JSON only: {"skills":[{"skill":"...","reason":"..."}]}',
  ].join("\n")
}

/** Keep only vocabulary skills that are not already selected. */
export function normalizeRelatedSkills(raw: unknown, request: RelatedSkillsRequest): RelatedSkill[] {
  const row = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {}
  const list = Array.isArray(row.skills) ? row.skills : []
  const vocabulary = new Map(request.vocabulary.map((skill) => [skill.toLowerCase(), skill]))
  const selected = new Set(request.skills.map((skill) => skill.toLowerCase()))
  const out: RelatedSkill[] = []
  for (const item of list) {
    const entry = item && typeof item === "object" ? (item as Record<string, unknown>) : {}
    const key = clip(entry.skill, 60).toLowerCase()
    const skill = vocabulary.get(key)
    if (!skill || selected.has(key) || out.some((existing) => existing.skill === skill)) continue
    out.push({ skill, reason: clip(entry.reason, 100) })
    if (out.length >= MAX_RESULTS) break
  }
  return out
}

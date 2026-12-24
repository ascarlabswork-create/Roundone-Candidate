export type SkillMatchRequest = {
  resume_text: string
  job_context: string
  skills: { skill: string; current: "missing" | "related"; evidence: string }[]
}

export type SkillVerdict = {
  skill: string
  kind: "equivalent" | "related" | "missing" | "not_skill"
  evidence: string
  reason: string
}

const MAX_SKILLS = 20
const RESUME_MAX = 12_000

function clip(value: unknown, max: number) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : ""
}

export function readSkillMatchRequest(body: Record<string, unknown>): SkillMatchRequest | null {
  const resume = typeof body.resume_text === "string" ? body.resume_text.slice(0, RESUME_MAX).trim() : ""
  if (resume.length < 80) return null
  const raw = Array.isArray(body.skills) ? body.skills : []
  const seen = new Set<string>()
  const skills: SkillMatchRequest["skills"] = []
  for (const item of raw) {
    const row = item && typeof item === "object" ? (item as Record<string, unknown>) : {}
    const skill = clip(row.skill, 60)
    if (!skill || seen.has(skill.toLowerCase())) continue
    seen.add(skill.toLowerCase())
    skills.push({ skill, current: row.current === "related" ? "related" : "missing", evidence: clip(row.evidence, 80) })
    if (skills.length >= MAX_SKILLS) break
  }
  if (skills.length === 0) return null
  return { resume_text: resume, job_context: clip(body.job_context, 1500), skills }
}

export function skillMatchSystemPrompt() {
  return [
    "You verify whether a resume proves the skills a job description asks for. Work for any industry and any technology.",
    "For each requested skill return one verdict:",
    '- "equivalent": the resume proves this same skill under other wording — a sub-module or specialization (ABAP Objects proves SAP ABAP),',
    "  a synonym, abbreviation or expansion, a renamed or newer version of the same product, or the same discipline in domain terms.",
    '- "related": adjacent experience in the same ecosystem that does not prove the skill itself (ABAP for ABAP RAP, AWS EC2 for AWS Lambda).',
    '- "missing": nothing on the resume supports it.',
    '- "not_skill": the requested term is not a skill at all — a section heading ("Key Responsibilities"), a task or generic action verb',
    '  ("Develop", "Troubleshoot issues"), a degree, years of experience, or vague filler. Use it only when clearly not a skill.',
    "Rules:",
    "- Same skill, different naming is equivalent: OOABAP / Object-Oriented ABAP / ABAP Objects; K8s / Kubernetes; GA4 / Google Analytics 4.",
    "- Competing tools are never equivalent: Tableau is not Power BI, Java is not JavaScript, PyTorch is not Python, Deep Learning is not Machine Learning. At most related.",
    "- Do not infer a skill from a job title, company, or seniority alone.",
    "- evidence MUST be copied verbatim from resume_text (2-80 characters), the shortest phrase that supports the verdict. Use an empty string for missing and not_skill.",
    "- reason: one short sentence (max 120 characters) a candidate can understand.",
    "- When unsure, choose the lower verdict.",
    'Return JSON only: {"verdicts":[{"skill":"...","kind":"equivalent|related|missing|not_skill","evidence":"...","reason":"..."}]}',
  ].join("\n")
}

function squash(value: string) {
  return value.toLowerCase().replace(/\s+/g, " ").trim()
}

/** Whole-word containment: "java" is not found inside "javascript". */
function containsPhrase(haystack: string, quote: string) {
  const word = /[a-z0-9]/
  for (let at = haystack.indexOf(quote); at !== -1; at = haystack.indexOf(quote, at + 1)) {
    const before = haystack[at - 1] ?? " "
    const after = haystack[at + quote.length] ?? " "
    const startOk = !word.test(quote[0]) || !word.test(before)
    const endOk = !word.test(quote[quote.length - 1]) || !word.test(after)
    if (startOk && endOk) return true
  }
  return false
}

/** Keep only verdicts for requested skills whose evidence really appears in the resume. */
export function normalizeSkillVerdicts(raw: unknown, request: SkillMatchRequest): SkillVerdict[] {
  const row = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {}
  const list = Array.isArray(row.verdicts) ? row.verdicts : []
  const requested = new Map(request.skills.map((item) => [item.skill.toLowerCase(), item.skill]))
  const resume = squash(request.resume_text)
  const verdicts: SkillVerdict[] = []
  const seen = new Set<string>()
  for (const item of list) {
    const entry = item && typeof item === "object" ? (item as Record<string, unknown>) : {}
    const skill = requested.get(clip(entry.skill, 60).toLowerCase())
    if (!skill || seen.has(skill)) continue
    const kind =
      entry.kind === "equivalent" || entry.kind === "related" || entry.kind === "not_skill" ? entry.kind : "missing"
    const evidence = clip(entry.evidence, 80)
    const needsEvidence = kind === "equivalent" || kind === "related"
    if (needsEvidence && (evidence.length < 2 || !containsPhrase(resume, squash(evidence)))) continue
    seen.add(skill)
    verdicts.push({ skill, kind, evidence: needsEvidence ? evidence : "", reason: clip(entry.reason, 140) })
  }
  return verdicts
}

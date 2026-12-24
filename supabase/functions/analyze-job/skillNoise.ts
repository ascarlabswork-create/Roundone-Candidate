/**
 * Tells job-description structure (headings, responsibilities, filler) apart from skills.
 * Domain-agnostic: it reads the JD's own sentence structure instead of per-skill lists.
 */

/** Words that name parts of a job posting, not abilities. */
const STRUCTURE_WORDS = new Set([
  "responsibilities", "responsibility", "duties", "duty", "requirements", "requirement", "qualifications",
  "qualification", "skills", "skill", "summary", "overview", "description", "role", "roles", "benefits", "perks",
  "about", "profile", "expectations", "deliverables", "competencies", "criteria", "eligibility", "job", "position",
  "opportunity", "details", "information", "highlights", "preferences", "experience", "education", "mandatory",
  "must", "have", "good", "nice", "to", "key", "primary", "secondary", "core", "technical", "professional",
  "functional", "additional", "preferred", "required", "desired", "minimum", "basic", "what", "you", "will", "do",
  "who", "are", "we", "our", "your", "the", "and", "&", "of", "in", "for", "a", "an", "project", "area", "areas",
])

const HEAD_STRUCTURE_WORDS = new Set([
  "responsibilities", "responsibility", "duties", "requirements", "qualifications", "skills", "summary", "overview",
  "description", "benefits", "perks", "expectations", "deliverables", "competencies", "criteria", "eligibility",
  "details", "highlights",
])

/** Common responsibility verbs — English grammar, not skills. The JD's own verbs are added at runtime. */
const BASE_VERBS = new Set([
  "develop", "design", "build", "create", "implement", "maintain", "manage", "support", "troubleshoot", "debug",
  "resolve", "analyze", "analyse", "coordinate", "collaborate", "work", "perform", "ensure", "provide", "lead",
  "deliver", "drive", "own", "participate", "assist", "prepare", "review", "test", "deploy", "monitor", "optimize",
  "optimise", "improve", "enhance", "configure", "document", "gather", "communicate", "handle", "conduct", "plan",
  "execute", "evaluate", "identify", "mentor", "train", "write", "define", "establish", "oversee", "report",
  "administer", "integrate", "migrate", "automate", "investigate", "liaise", "facilitate", "translate", "understand",
  "contribute", "help", "act", "become", "serve", "apply", "use", "utilize", "utilise", "interact", "engage",
])

const FILLER_LEADS = /^(?:strong|good|excellent|solid|proven|deep|sound|working|hands[- ]on|basic|advanced|ability|able|willingness|knowledge|understanding|experience|exposure|familiarity|proficiency|expertise)\b/i

function words(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9+#&/.\s-]/g, " ")
    .split(/[\s-]+/)
    .filter(Boolean)
}

function verbStem(word: string) {
  return word.replace(/ise$/, "ize")
}

/** "Key Responsibilities", "Good to Have Skills", "Job Description", "What you will do". */
export function isSectionHeading(value: string) {
  const parts = words(value.replace(/[:：]+$/, ""))
  if (parts.length === 0) return false
  if (parts.every((word) => STRUCTURE_WORDS.has(word))) return true
  const last = parts[parts.length - 1]
  return parts.length <= 5 && HEAD_STRUCTURE_WORDS.has(last)
}

/**
 * Verbs this JD uses to open responsibility sentences or bullets ("Develop and maintain …",
 * "Troubleshoot production issues"). A sentence-opening word followed by lowercase prose is a verb, not a product.
 */
export function responsibilityVerbs(jobText: string) {
  const verbs = new Set<string>()
  const openers = jobText.matchAll(/(?:^|[\n•▪●*]|[.!?:;]\s|\s-\s)\s*[-–]?\s*([A-Z][a-z]{2,})\s+(?:and\s+|or\s+|\/\s*)?([a-z][a-z-]+)/gm)
  for (const match of openers) {
    const word = match[1].toLowerCase()
    if (STRUCTURE_WORDS.has(word) || verbs.has(word)) continue
    // Capitalized mid-sentence elsewhere ("experience in Python") means a proper noun, not a verb.
    const properNoun = new RegExp(`[a-z,]\\s+${match[1]}\\b`).test(jobText)
    if (!properNoun) verbs.add(word)
  }
  return verbs
}

function isVerbLike(word: string, jdVerbs: Set<string>) {
  // Base forms only: "Testing", "Monitoring", "Networking" can be skills; "Develop", "Troubleshoot" are tasks.
  if (BASE_VERBS.has(word) || jdVerbs.has(word)) return true
  return /(?:ize|ise)$/.test(word) && BASE_VERBS.has(verbStem(word))
}

/** Responsibility phrases and generic action verbs: "Develop", "Troubleshoot issues", "Perform code reviews". */
export function isResponsibilityPhrase(value: string, jdVerbs: Set<string> = new Set()) {
  const parts = words(value)
  if (parts.length === 0) return false
  const first = parts[0]
  if (!isVerbLike(first, jdVerbs)) return false
  // "Test Automation", "Design Patterns", "Build Tools" are skills: a verb-looking first word followed by
  // a capitalized noun is a product/discipline name, but "Troubleshoot issues" / "Develop" alone are not.
  if (parts.length === 1) return true
  const rest = value.trim().split(/\s+/).slice(1)
  return rest.every((word) => /^[a-z]/.test(word)) || /^(?:and|or|&)$/i.test(rest[0] ?? "")
}

/** Qualifiers wrapped around a skill in requirement lists: "Proficiency in X", "Strong understanding of X". */
export function stripSkillQualifiers(value: string) {
  let out = value.trim()
  for (let i = 0; i < 3; i += 1) {
    const next = out
      .replace(
        /^(?:(?:strong|good|excellent|solid|proven|deep|sound|working|basic|advanced|hands[- ]on|in[- ]depth|demonstrated|prior)\s+)*(?:knowledge|understanding|experience|exposure|familiarity|proficiency|expertise|command|background|skills?)\s+(?:in|of|with|on|using)\s+/i,
        "",
      )
      .replace(/^(?:must\s+to\s+have|must\s+have|good\s+to\s+have|nice\s+to\s+have)\s+skills?\s*[:-]?\s*/i, "")
      .replace(/^(?:experience|expertise|proficiency)\s*[:-]\s*/i, "")
      .replace(/^(?:\d+\+?\s*(?:years?|yrs?)\s+(?:of\s+)?(?:experience\s+)?(?:in|with|on)\s+)/i, "")
      .trim()
    if (next === out) break
    out = next
  }
  return out
}

/** One gate for every extractor: drop headings, responsibilities, and filler before they become "skills". */
export function isNonSkillPhrase(value: string, jdVerbs: Set<string> = new Set()) {
  const cleaned = value.trim().replace(/\s+/g, " ")
  if (!cleaned) return true
  if (isSectionHeading(cleaned)) return true
  if (isResponsibilityPhrase(cleaned, jdVerbs)) return true
  if (FILLER_LEADS.test(cleaned) && stripSkillQualifiers(cleaned) === cleaned) return true
  return false
}

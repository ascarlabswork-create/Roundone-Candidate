import { INTERVIEW_TYPES, type InterviewType } from '../data/catalogs.ts'
import { PRACTICE_DRILLS, type PracticeDrill, type PracticeQuestion } from '../data/practiceDrills.ts'

/** Skill phrases that pull a timed drill type toward the top for this candidate. */
const BASE_TYPE_SKILL_HINTS = {
  Coding: [
    'python',
    'java',
    'javascript',
    'typescript',
    'c++',
    'c#',
    'csharp',
    '.net',
    'golang',
    'go',
    'rust',
    'kotlin',
    'swift',
    'dsa',
    'algorithms',
    'data structures',
    'leetcode',
    'sql',
    'node',
    'react',
    'abap',
  ],
  'System Design': [
    'system design',
    'microservices',
    'distributed',
    'kafka',
    'redis',
    'aws',
    'gcp',
    'azure',
    'kubernetes',
    'docker',
    'scalability',
    'api',
    'graphql',
    'architecture',
  ],
  Behavioral: ['leadership', 'communication', 'stakeholder', 'mentorship', 'conflict'],
  'Machine Learning': [
    'machine learning',
    'deep learning',
    'pytorch',
    'tensorflow',
    'scikit',
    'nlp',
    'computer vision',
    'ml',
    'llm',
    'xgboost',
  ],
  Product: ['product', 'roadmap', 'north star', 'user research', 'prioritization', 'pm'],
  'Data Science': [
    'data science',
    'pandas',
    'numpy',
    'tableau',
    'power bi',
    'statistics',
    'a/b',
    'experiment',
    'sql',
    'etl',
    'spark',
  ],
  'Technical Round': [
    'debugging',
    'testing',
    'git',
    'ci/cd',
    'linux',
    'backend',
    'frontend',
    'fullstack',
    'devops',
    'sap',
    'odata',
    'rest',
    'python',
    'java',
    'javascript',
    'typescript',
    'c++',
    'c#',
    'csharp',
    '.net',
    'golang',
    'go',
    'rust',
    'kotlin',
    'swift',
    'node',
    'react',
    'abap',
    'sql',
  ],
} as const satisfies Record<string, readonly string[]>

type BaseHintType = keyof typeof BASE_TYPE_SKILL_HINTS

const TYPE_SKILL_HINT_SOURCE: Record<InterviewType, BaseHintType> = {
  Coding: 'Coding',
  'System Design': 'System Design',
  Behavioral: 'Behavioral',
  'Machine Learning': 'Machine Learning',
  'LLM / GenAI': 'Machine Learning',
  'Data Structures & Algorithms': 'Coding',
  'Low-Level Design': 'System Design',
  'High-Level Design': 'System Design',
  'Debugging / Bug Fixing': 'Technical Round',
  'Code Review': 'Technical Round',
  Architecture: 'System Design',
  'Database Design': 'System Design',
  'API Design': 'System Design',
  Frontend: 'Coding',
  Backend: 'Technical Round',
  'DevOps / Cloud': 'Technical Round',
  Security: 'Technical Round',
  'Testing / QA': 'Technical Round',
  'Leadership / Managerial': 'Behavioral',
  'HR Round': 'Behavioral',
  'Case Study': 'Product',
  'Take-home Review': 'Technical Round',
  Product: 'Product',
  'Data Science': 'Data Science',
  'Technical Round': 'Technical Round',
}

const TYPE_SKILL_HINTS: Record<InterviewType, readonly string[]> = Object.fromEntries(
  INTERVIEW_TYPES.map((type) => [type, BASE_TYPE_SKILL_HINTS[TYPE_SKILL_HINT_SOURCE[type]]]),
) as unknown as Record<InterviewType, readonly string[]>

export type SkillDrillCard = {
  key: string
  skill: string
  type: InterviewType
  title: string
  matchLabel: string
  recommended: boolean
  drill: PracticeDrill
}

function skillKey(skill: string) {
  return skill.trim().toLowerCase().replace(/\s+/g, ' ')
}

function skillMatchesHint(skill: string, hint: string) {
  const key = skillKey(skill)
  const needle = hint.toLowerCase()
  return key === needle || key.includes(needle) || needle.includes(key)
}

export function skillsForInterviewType(type: InterviewType, skills: string[]) {
  const hints = TYPE_SKILL_HINTS[type]
  return skills.filter((skill) => hints.some((hint) => skillMatchesHint(skill, hint))).slice(0, 4)
}

/** Hint-only affinity — no baseline boosts that fake-match every skill. */
export function interviewTypeAffinity(type: InterviewType, skills: string[]) {
  if (skills.length === 0) {
    return INTERVIEW_TYPES.length - INTERVIEW_TYPES.indexOf(type)
  }
  let score = 0
  for (const hint of TYPE_SKILL_HINTS[type]) {
    if (skills.some((skill) => skillMatchesHint(skill, hint))) {
      score += hint.length >= 5 ? 3 : 2
    }
  }
  return score
}

export function rankInterviewTypesForSkills(skills: string[]): InterviewType[] {
  return [...INTERVIEW_TYPES].sort((a, b) => {
    const diff = interviewTypeAffinity(b, skills) - interviewTypeAffinity(a, skills)
    if (diff !== 0) return diff
    return INTERVIEW_TYPES.indexOf(a) - INTERVIEW_TYPES.indexOf(b)
  })
}

/** Interview types that actually match this candidate's skills (no forced C#→ML). */
export function matchedInterviewTypes(skills: string[]): InterviewType[] {
  if (skills.length === 0) return [...INTERVIEW_TYPES]
  return rankInterviewTypesForSkills(skills).filter((type) => skillsForInterviewType(type, skills).length > 0)
}

export function bestInterviewTypeForSkill(skill: string): InterviewType | null {
  let best: InterviewType | null = null
  let bestScore = 0
  for (const type of INTERVIEW_TYPES) {
    if (skillsForInterviewType(type, [skill]).length === 0) continue
    const score = interviewTypeAffinity(type, [skill])
    // Prefer Coding over Technical Round when both match a language skill.
    const tieBreak = type === 'Coding' ? 0.5 : type === 'Technical Round' ? -0.25 : 0
    const adjusted = score + tieBreak
    if (adjusted > bestScore) {
      bestScore = adjusted
      best = type
    }
  }
  return best
}

function personalizeQuestion(
  question: PracticeQuestion,
  focusSkills: string[],
  targetRole: string,
  index: number,
): PracticeQuestion {
  if (focusSkills.length === 0) return question
  const focus = focusSkills.slice(0, 3).join(', ')
  const roleBit = targetRole.trim() ? ` for a ${targetRole.trim()} role` : ''
  const primary = focusSkills[0]
  const grounding =
    index === 0
      ? `\n\nGround your answer in your experience with ${focus}${roleBit}. Prefer concrete examples from projects where you used these skills.`
      : `\n\nWhere it helps, connect the answer to ${focus}.`
  const starterCode =
    question.kind === 'coding' && primary
      ? `// Prefer ${primary} (or note the language you use)\n${question.starterCode ?? ''}`
      : question.starterCode
  return {
    ...question,
    prompt: `${question.prompt}${grounding}`,
    starterCode,
  }
}

/**
 * Personalize only when the type truly matches the given skills.
 * Unrelated types stay generic — never claim “Uses your C#” on ML/Product/etc.
 */
export function personalizePracticeDrill(
  type: InterviewType,
  skills: string[],
  targetRole = '',
): PracticeDrill {
  const base = PRACTICE_DRILLS[type]
  const focus = skillsForInterviewType(type, skills)
  if (focus.length === 0) return base

  return {
    ...base,
    summary: `Built around your ${focus.join(', ')} skills. ${base.summary}`,
    checklist: [
      `Use ${focus[0]} in at least one answer`,
      ...base.checklist.filter((item) => !/use /i.test(item)).slice(0, 3),
    ],
    questions: base.questions.map((question, index) =>
      personalizeQuestion(question, focus, targetRole, index),
    ),
  }
}

export function practiceDrillMatchLabel(type: InterviewType, skills: string[]) {
  const focus = skillsForInterviewType(type, skills)
  if (focus.length === 0) return null
  return focus.slice(0, 2).join(', ')
}

/** One drill card per profile skill — no duplicate cards for the same skill. */
export function buildSkillDrillCards(skills: string[], targetRole = ''): SkillDrillCard[] {
  const cleaned = skills.map((s) => s.trim()).filter(Boolean)
  if (cleaned.length === 0) return []

  const cards: SkillDrillCard[] = []
  const seen = new Set<string>()

  for (const [index, skill] of cleaned.slice(0, 6).entries()) {
    const primaryType = bestInterviewTypeForSkill(skill)
    if (!primaryType) continue

    const skillId = skillKey(skill)
    if (seen.has(skillId)) continue
    seen.add(skillId)
    cards.push({
      key: `${skillId}:${primaryType}`,
      skill,
      type: primaryType,
      title: skill,
      matchLabel: skill,
      recommended: index < 3,
      drill: personalizePracticeDrill(primaryType, [skill], targetRole),
    })
  }

  return cards
}

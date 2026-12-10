export const CODING_LANGUAGES = ['javascript', 'python', 'java', 'cpp'] as const

export type CodingLanguage = (typeof CODING_LANGUAGES)[number]

export const CODING_LANGUAGE_LABELS: Record<CodingLanguage, string> = {
  javascript: 'JavaScript',
  python: 'Python',
  java: 'Java',
  cpp: 'C++',
}

export type CodingTestCase = {
  id: string
  label: string
  /** Arguments passed to the solution function. */
  args: unknown[]
  expected: unknown
}

export type CodingStarters = Partial<Record<CodingLanguage, string>>

export function defaultCodingLanguage(preferredSkill?: string | null): CodingLanguage {
  const skill = (preferredSkill ?? '').toLowerCase()
  if (skill.includes('python') || skill.includes('django') || skill.includes('flask')) return 'python'
  if (skill.includes('java') && !skill.includes('javascript')) return 'java'
  if (skill.includes('c++') || skill.includes('cpp')) return 'cpp'
  if (skill.includes('javascript') || skill.includes('typescript') || skill.includes('node')) return 'javascript'
  return 'javascript'
}

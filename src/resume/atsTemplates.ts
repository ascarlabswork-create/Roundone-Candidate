import { DEFAULT_SECTION_ORDER, type ResumeSectionKey } from './resumeDoc.ts'

/** Stored in candidate_resumes.template_id — keep older ids valid. */
export type AtsTemplateId =
  | 'classic'
  | 'compact'
  | 'impact'
  | 'elegant'
  | 'crest'
  | 'modern'
  | 'timeline'
  | 'bold'

export type AtsHeadingStyle = 'rule' | 'accent-rule' | 'bar' | 'plain-caps'

export type AtsTemplateStyle = {
  fontFamily: string
  headerAlign: 'center' | 'left'
  /** Name, headings and rules. Kept dark enough to print well in grayscale. */
  accent: string
  headingStyle: AtsHeadingStyle
  nameSizePt: number
  bodySizePt: number
  lineHeight: number
  sectionGapPt: number
  nameUppercase?: boolean
  headingSmallCaps?: boolean
}

export type AtsTemplate = {
  id: AtsTemplateId
  name: string
  blurb: string
  bestFor: string
  peerNote: string
  featured: boolean
  sectionOrder: ResumeSectionKey[]
  style: AtsTemplateStyle
}

const SERIF = "Georgia, 'Times New Roman', Times, serif"
const SANS = "Calibri, 'Segoe UI', Arial, Helvetica, sans-serif"
const CLEAN_SANS = "Arial, Helvetica, 'Segoe UI', sans-serif"

const STUDENT_ORDER: ResumeSectionKey[] = ['summary', 'education', 'skills', 'projects', 'experience', 'certifications', 'extras']

/**
 * Every template is single-column with standard headings, real text bullets,
 * and no tables, icons, photos or sidebars — the layout ATS parsers read most reliably.
 */
export const ATS_TEMPLATES: AtsTemplate[] = [
  {
    id: 'classic',
    name: 'Harvard Classic',
    blurb: 'Centered serif header, ruled section headings, dates right-aligned — the Ivy League career-office format.',
    bestFor: 'Any role; safest choice for ATS portals',
    peerNote: 'Most trusted by ATS parsers',
    featured: true,
    sectionOrder: DEFAULT_SECTION_ORDER,
    style: {
      fontFamily: SERIF,
      headerAlign: 'center',
      accent: '#111827',
      headingStyle: 'rule',
      nameSizePt: 20,
      bodySizePt: 10.5,
      lineHeight: 1.32,
      sectionGapPt: 10,
      headingSmallCaps: true,
    },
  },
  {
    id: 'modern',
    name: 'Modern Professional',
    blurb: 'Clean sans-serif, left-aligned name, navy accent headings with a thin rule.',
    bestFor: 'Tech, product and corporate roles',
    peerNote: 'Popular with engineering resumes',
    featured: true,
    sectionOrder: DEFAULT_SECTION_ORDER,
    style: {
      fontFamily: SANS,
      headerAlign: 'left',
      accent: '#1e3a8a',
      headingStyle: 'accent-rule',
      nameSizePt: 22,
      bodySizePt: 10.5,
      lineHeight: 1.35,
      sectionGapPt: 11,
    },
  },
  {
    id: 'compact',
    name: 'Tech Compact',
    blurb: 'Dense one-page layout with small-caps headings — fits more experience without shrinking text.',
    bestFor: 'Engineers with many tools and roles',
    peerNote: 'One page for 5+ years of experience',
    featured: true,
    sectionOrder: DEFAULT_SECTION_ORDER,
    style: {
      fontFamily: CLEAN_SANS,
      headerAlign: 'center',
      accent: '#111827',
      headingStyle: 'rule',
      nameSizePt: 19,
      bodySizePt: 10,
      lineHeight: 1.25,
      sectionGapPt: 7,
      headingSmallCaps: true,
    },
  },
  {
    id: 'elegant',
    name: 'Executive',
    blurb: 'Spacious serif layout with a deep teal accent — reads like a senior leadership resume.',
    bestFor: 'Senior, lead and manager roles',
    peerNote: 'Chosen for senior profiles',
    featured: true,
    sectionOrder: DEFAULT_SECTION_ORDER,
    style: {
      fontFamily: SERIF,
      headerAlign: 'left',
      accent: '#134e4a',
      headingStyle: 'accent-rule',
      nameSizePt: 24,
      bodySizePt: 10.75,
      lineHeight: 1.38,
      sectionGapPt: 12,
      nameUppercase: true,
    },
  },
  {
    id: 'bold',
    name: 'Bold Minimal',
    blurb: 'Strong uppercase name and left accent bars on headings — modern but still plain text.',
    bestFor: 'Startups, consulting and client-facing roles',
    peerNote: 'Stands out without breaking ATS',
    featured: true,
    sectionOrder: DEFAULT_SECTION_ORDER,
    style: {
      fontFamily: CLEAN_SANS,
      headerAlign: 'left',
      accent: '#0f172a',
      headingStyle: 'bar',
      nameSizePt: 24,
      bodySizePt: 10.5,
      lineHeight: 1.35,
      sectionGapPt: 11,
      nameUppercase: true,
    },
  },
  {
    id: 'impact',
    name: 'Fresher / Graduate',
    blurb: 'Education and projects come before experience — built for students and early-career profiles.',
    bestFor: 'Freshers, interns and career switchers',
    peerNote: 'Best with under 2 years of experience',
    featured: true,
    sectionOrder: STUDENT_ORDER,
    style: {
      fontFamily: SANS,
      headerAlign: 'center',
      accent: '#312e81',
      headingStyle: 'accent-rule',
      nameSizePt: 21,
      bodySizePt: 10.5,
      lineHeight: 1.35,
      sectionGapPt: 10,
    },
  },
  {
    id: 'crest',
    name: 'Classic Serif',
    blurb: 'Left-aligned serif variant of Harvard Classic.',
    bestFor: 'Consulting, finance and academic roles',
    peerNote: 'Traditional and formal',
    featured: false,
    sectionOrder: DEFAULT_SECTION_ORDER,
    style: {
      fontFamily: SERIF,
      headerAlign: 'left',
      accent: '#111827',
      headingStyle: 'rule',
      nameSizePt: 21,
      bodySizePt: 10.5,
      lineHeight: 1.33,
      sectionGapPt: 10,
    },
  },
  {
    id: 'timeline',
    name: 'Plain Text',
    blurb: 'No color, no rules — maximum compatibility for older ATS systems.',
    bestFor: 'Government and legacy job portals',
    peerNote: 'Maximum compatibility',
    featured: false,
    sectionOrder: DEFAULT_SECTION_ORDER,
    style: {
      fontFamily: CLEAN_SANS,
      headerAlign: 'left',
      accent: '#000000',
      headingStyle: 'plain-caps',
      nameSizePt: 18,
      bodySizePt: 10.5,
      lineHeight: 1.3,
      sectionGapPt: 10,
    },
  },
]

export function getAtsTemplate(id: AtsTemplateId | string | null | undefined): AtsTemplate {
  return ATS_TEMPLATES.find((item) => item.id === id) ?? ATS_TEMPLATES[0]!
}

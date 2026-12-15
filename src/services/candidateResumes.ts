import { supabase } from '../lib/supabase.ts'
import type { AtsTemplateId } from '../resume/atsTemplates.ts'
import { RESUME_TEXT_MAX } from '../resume/aiModel.ts'
import { getCandidateProfile } from './candidateProfile.ts'

export type CandidateResumeRecord = {
  id: string
  candidate_profile_id: string
  file_name: string | null
  source_text: string
  draft_text: string
  job_text: string
  template_id: AtsTemplateId
  matched_skills: string[]
  missing_skills: string[]
  suggestions: string[]
  created_at: string
  updated_at: string
}

export type CandidateResumeUpsert = {
  fileName?: string | null
  sourceText: string
  draftText?: string
  jobText?: string
  templateId?: AtsTemplateId
  matchedSkills?: string[]
  missingSkills?: string[]
  suggestions?: string[]
}

const SELECT =
  'id, candidate_profile_id, file_name, source_text, draft_text, job_text, template_id, matched_skills, missing_skills, suggestions, created_at, updated_at'

const JOB_TEXT_MAX = 12_000

function fail(error: { message: string } | null) {
  if (error) throw new Error(error.message)
}

function clip(text: string, max: number) {
  return text.trim().slice(0, max)
}

function asTemplateId(value: string | null | undefined): AtsTemplateId {
  const allowed: AtsTemplateId[] = [
    'classic',
    'compact',
    'impact',
    'elegant',
    'crest',
    'modern',
    'timeline',
    'bold',
  ]
  if (value && (allowed as string[]).includes(value)) return value as AtsTemplateId
  return 'classic'
}

function mapRow(row: Record<string, unknown>): CandidateResumeRecord {
  return {
    id: String(row.id),
    candidate_profile_id: String(row.candidate_profile_id),
    file_name: typeof row.file_name === 'string' ? row.file_name : null,
    source_text: typeof row.source_text === 'string' ? row.source_text : '',
    draft_text: typeof row.draft_text === 'string' ? row.draft_text : '',
    job_text: typeof row.job_text === 'string' ? row.job_text : '',
    template_id: asTemplateId(typeof row.template_id === 'string' ? row.template_id : 'classic'),
    matched_skills: Array.isArray(row.matched_skills) ? row.matched_skills.map(String) : [],
    missing_skills: Array.isArray(row.missing_skills) ? row.missing_skills.map(String) : [],
    suggestions: Array.isArray(row.suggestions) ? row.suggestions.map(String) : [],
    created_at: String(row.created_at ?? ''),
    updated_at: String(row.updated_at ?? ''),
  }
}

/** Latest saved ATS resume for the signed-in candidate, or null. */
export async function getCandidateResume(): Promise<CandidateResumeRecord | null> {
  const account = await getCandidateProfile()
  const { data, error } = await supabase
    .from('candidate_resumes')
    .select(SELECT)
    .eq('candidate_profile_id', account.candidate.id)
    .maybeSingle()
  fail(error)
  if (!data) return null
  return mapRow(data as Record<string, unknown>)
}

/** Upsert the candidate's single ATS resume row. */
export async function upsertCandidateResume(input: CandidateResumeUpsert): Promise<CandidateResumeRecord> {
  const account = await getCandidateProfile()
  const sourceText = clip(input.sourceText, RESUME_TEXT_MAX)
  if (sourceText.length < 60) {
    throw new Error('Resume text is too short to save.')
  }

  const payload = {
    candidate_profile_id: account.candidate.id,
    file_name: input.fileName?.trim() || null,
    source_text: sourceText,
    draft_text: clip(input.draftText ?? sourceText, RESUME_TEXT_MAX),
    job_text: clip(input.jobText ?? '', JOB_TEXT_MAX),
    template_id: input.templateId ?? 'classic',
    matched_skills: (input.matchedSkills ?? []).map((item) => item.trim()).filter(Boolean).slice(0, 40),
    missing_skills: (input.missingSkills ?? []).map((item) => item.trim()).filter(Boolean).slice(0, 40),
    suggestions: (input.suggestions ?? []).map((item) => item.trim()).filter(Boolean).slice(0, 20),
  }

  const { data, error } = await supabase
    .from('candidate_resumes')
    .upsert(payload, { onConflict: 'candidate_profile_id' })
    .select(SELECT)
    .single()
  fail(error)
  if (!data) throw new Error('Could not save resume.')
  return mapRow(data as Record<string, unknown>)
}

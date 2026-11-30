-- Persist ATS / Resume Studio content per candidate (text + draft + JD),
-- so resumes survive beyond browser sessionStorage.
-- Ownership via private.owns_candidate_profile, same pattern as candidate_resume_skills.

CREATE TABLE public.candidate_resumes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  candidate_profile_id uuid NOT NULL REFERENCES public.candidate_profiles (id) ON DELETE CASCADE,
  file_name text,
  source_text text NOT NULL DEFAULT '',
  draft_text text NOT NULL DEFAULT '',
  job_text text NOT NULL DEFAULT '',
  template_id text NOT NULL DEFAULT 'classic',
  matched_skills text[] NOT NULL DEFAULT '{}',
  missing_skills text[] NOT NULL DEFAULT '{}',
  suggestions text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT candidate_resumes_one_per_candidate UNIQUE (candidate_profile_id),
  CONSTRAINT candidate_resumes_source_len_chk CHECK (char_length(source_text) <= 20000),
  CONSTRAINT candidate_resumes_draft_len_chk CHECK (char_length(draft_text) <= 20000),
  CONSTRAINT candidate_resumes_job_len_chk CHECK (char_length(job_text) <= 16000)
);

CREATE INDEX candidate_resumes_candidate_updated_idx
  ON public.candidate_resumes (candidate_profile_id, updated_at DESC);

CREATE TRIGGER candidate_resumes_set_updated_at
  BEFORE UPDATE ON public.candidate_resumes
  FOR EACH ROW
  EXECUTE FUNCTION private.set_updated_at();

ALTER TABLE public.candidate_resumes ENABLE ROW LEVEL SECURITY;

CREATE POLICY candidate_resumes_crud ON public.candidate_resumes
  FOR ALL TO authenticated
  USING (private.owns_candidate_profile(candidate_profile_id) OR private.is_admin())
  WITH CHECK (private.owns_candidate_profile(candidate_profile_id) OR private.is_admin());

REVOKE ALL ON TABLE public.candidate_resumes FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.candidate_resumes TO authenticated;

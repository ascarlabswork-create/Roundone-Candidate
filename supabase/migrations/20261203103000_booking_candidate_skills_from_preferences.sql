-- Interviewer bookings should show the candidate's Find/matching skill
-- selection (candidate_preferences.skills), not the full candidate_skills
-- table that can also contain resume-accepted extras.

DROP POLICY IF EXISTS candidate_preferences_select_via_booking ON public.candidate_preferences;

CREATE POLICY candidate_preferences_select_via_booking
  ON public.candidate_preferences
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.bookings b
      JOIN public.interviewer_profiles ip ON ip.id = b.interviewer_profile_id
      WHERE b.candidate_profile_id = candidate_preferences.candidate_profile_id
        AND ip.profile_id = (SELECT auth.uid())
    )
  );

CREATE OR REPLACE VIEW public.booking_candidate_summary
WITH (security_invoker = true)
AS
SELECT
  b.id AS booking_id,
  cp.id AS candidate_profile_id,
  COALESCE(NULLIF(BTRIM(p.full_name), ''), 'Candidate') AS display_name,
  cp.target_role,
  cp.candidate_level,
  CASE
    WHEN pref.skills IS NOT NULL AND cardinality(pref.skills) > 0 THEN pref.skills
    ELSE COALESCE(
      (
        SELECT array_agg(cs.skill ORDER BY cs.created_at)
        FROM public.candidate_skills cs
        WHERE cs.candidate_profile_id = cp.id
      ),
      '{}'::text[]
    )
  END AS skills
FROM public.bookings b
JOIN public.candidate_profiles cp ON cp.id = b.candidate_profile_id
JOIN public.profiles p ON p.id = cp.profile_id
LEFT JOIN public.candidate_preferences pref ON pref.candidate_profile_id = cp.id;

GRANT SELECT ON TABLE public.booking_candidate_summary TO authenticated;

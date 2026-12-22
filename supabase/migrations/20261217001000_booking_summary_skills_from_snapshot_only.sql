-- Interviewer booking cards must show only the skills saved on that booking.
-- Do not fall back to the latest Find search or the full profile skill list.

CREATE OR REPLACE VIEW public.booking_candidate_summary
WITH (security_invoker = true)
AS
SELECT
  b.id AS booking_id,
  cp.id AS candidate_profile_id,
  COALESCE(NULLIF(BTRIM(p.full_name), ''), 'Candidate') AS display_name,
  cp.target_role,
  cp.candidate_level,
  COALESCE(b.match_skills, '{}'::text[]) AS skills
FROM public.bookings b
JOIN public.candidate_profiles cp ON cp.id = b.candidate_profile_id
JOIN public.profiles p ON p.id = cp.profile_id;

GRANT SELECT ON TABLE public.booking_candidate_summary TO authenticated;

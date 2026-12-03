-- booking_candidate_summary is SECURITY INVOKER, so interviewers only see
-- candidate names when they can SELECT the underlying candidate_profiles /
-- candidate_skills rows. Those tables previously allowed only the candidate
-- (or admin), which made the home/bookings UI fall back to "Candidate".

CREATE POLICY candidate_profiles_select_via_booking
  ON public.candidate_profiles
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.bookings b
      JOIN public.interviewer_profiles ip ON ip.id = b.interviewer_profile_id
      WHERE b.candidate_profile_id = candidate_profiles.id
        AND ip.profile_id = (SELECT auth.uid())
    )
  );

CREATE POLICY candidate_skills_select_via_booking
  ON public.candidate_skills
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.bookings b
      JOIN public.interviewer_profiles ip ON ip.id = b.interviewer_profile_id
      WHERE b.candidate_profile_id = candidate_skills.candidate_profile_id
        AND ip.profile_id = (SELECT auth.uid())
    )
  );

GRANT SELECT ON TABLE public.booking_candidate_summary TO authenticated;

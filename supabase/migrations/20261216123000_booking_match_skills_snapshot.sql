-- Keep interviewer booking cards on the skills used for that Find/booking.
-- Profile skills can still list extras such as SQL and Machine Learning after
-- a Python-only match.

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS match_skills text[] NOT NULL DEFAULT '{}';

CREATE OR REPLACE FUNCTION private.normalize_booking_match_skills(p_skills text[])
RETURNS text[]
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog, public
AS $$
  WITH src AS (
    SELECT btrim(skill) AS skill, ord
    FROM unnest(COALESCE(p_skills, '{}'::text[])) WITH ORDINALITY AS t(skill, ord)
    WHERE skill IS NOT NULL AND btrim(skill) <> ''
  ),
  picked AS (
    SELECT DISTINCT ON (lower(skill)) skill, ord
    FROM src
    ORDER BY lower(skill), ord
  )
  SELECT COALESCE(array_agg(skill ORDER BY ord), '{}'::text[])
  FROM picked;
$$;

REVOKE ALL ON FUNCTION private.normalize_booking_match_skills(text[]) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.tg_booking_snapshot_match_skills()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_copied text[];
  v_pref text[];
BEGIN
  IF NEW.rescheduled_from_booking_id IS NOT NULL
     AND (NEW.match_skills IS NULL OR cardinality(NEW.match_skills) = 0) THEN
    SELECT match_skills
      INTO v_copied
    FROM public.bookings
    WHERE id = NEW.rescheduled_from_booking_id;

    IF v_copied IS NOT NULL AND cardinality(v_copied) > 0 THEN
      NEW.match_skills := private.normalize_booking_match_skills(v_copied);
      RETURN NEW;
    END IF;
  END IF;

  IF NEW.match_skills IS NULL OR cardinality(NEW.match_skills) = 0 THEN
    SELECT skills
      INTO v_pref
    FROM public.candidate_preferences
    WHERE candidate_profile_id = NEW.candidate_profile_id;

    NEW.match_skills := private.normalize_booking_match_skills(COALESCE(v_pref, '{}'::text[]));
  ELSE
    NEW.match_skills := private.normalize_booking_match_skills(NEW.match_skills);
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.tg_booking_snapshot_match_skills() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS booking_snapshot_match_skills ON public.bookings;
CREATE TRIGGER booking_snapshot_match_skills
  BEFORE INSERT ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION private.tg_booking_snapshot_match_skills();

CREATE OR REPLACE FUNCTION public.set_booking_match_skills(
  p_booking_id uuid,
  p_skills text[]
)
RETURNS public.bookings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_booking public.bookings;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT *
    INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'booking_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT private.owns_candidate_profile(v_booking.candidate_profile_id) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  UPDATE public.bookings
  SET match_skills = private.normalize_booking_match_skills(p_skills)
  WHERE id = v_booking.id
  RETURNING * INTO v_booking;

  RETURN v_booking;
END;
$$;

REVOKE ALL ON FUNCTION public.set_booking_match_skills(uuid, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_booking_match_skills(uuid, text[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.refresh_open_booking_match_skills(p_skills text[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_candidate uuid;
  v_skills text[];
  v_count integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  v_candidate := private.current_candidate_profile_id();
  IF v_candidate IS NULL THEN
    RAISE EXCEPTION 'not_a_candidate' USING ERRCODE = '42501';
  END IF;

  v_skills := private.normalize_booking_match_skills(p_skills);
  IF cardinality(v_skills) = 0 THEN
    RETURN 0;
  END IF;

  UPDATE public.bookings
  SET match_skills = v_skills
  WHERE candidate_profile_id = v_candidate
    AND status IN (
      'pending_payment'::public.booking_status,
      'requested'::public.booking_status
    );

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_open_booking_match_skills(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refresh_open_booking_match_skills(text[]) TO authenticated;

UPDATE public.bookings b
SET match_skills = private.normalize_booking_match_skills(pref.skills)
FROM public.candidate_preferences pref
WHERE pref.candidate_profile_id = b.candidate_profile_id
  AND cardinality(COALESCE(b.match_skills, '{}'::text[])) = 0
  AND pref.skills IS NOT NULL
  AND cardinality(pref.skills) > 0;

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
    WHEN b.match_skills IS NOT NULL AND cardinality(b.match_skills) > 0 THEN b.match_skills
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

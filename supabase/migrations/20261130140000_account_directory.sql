-- Ops/admin directory: login email, display name, public IDs (ID003001+),
-- and Auth sign-in providers (email / google), joined from auth + profiles.

CREATE OR REPLACE VIEW public.account_directory
WITH (security_invoker = false)
AS
SELECT
  p.id AS user_id,
  u.email AS login_email,
  p.full_name,
  p.role,
  p.timezone,
  p.is_active,
  ip.public_code AS interviewer_public_code,
  ip.id AS interviewer_profile_id,
  ip.current_role AS interviewer_title,
  ip.company AS interviewer_company,
  cp.id AS candidate_profile_id,
  (cp.id IS NOT NULL) AS has_candidate,
  (ip.id IS NOT NULL) AS has_interviewer,
  COALESCE(u.raw_app_meta_data ->> 'provider', 'email') AS primary_provider,
  COALESCE(
    (
      SELECT array_agg(DISTINCT i.provider ORDER BY i.provider)
      FROM auth.identities i
      WHERE i.user_id = u.id
    ),
    CASE
      WHEN jsonb_typeof(u.raw_app_meta_data -> 'providers') = 'array'
        THEN ARRAY(
          SELECT jsonb_array_elements_text(u.raw_app_meta_data -> 'providers')
          ORDER BY 1
        )
      ELSE ARRAY[COALESCE(u.raw_app_meta_data ->> 'provider', 'email')]
    END
  ) AS sign_in_providers,
  u.email_confirmed_at,
  u.last_sign_in_at,
  u.created_at AS auth_created_at,
  p.created_at AS profile_created_at,
  p.updated_at AS profile_updated_at
FROM public.profiles p
JOIN auth.users u ON u.id = p.id
LEFT JOIN public.interviewer_profiles ip ON ip.profile_id = p.id
LEFT JOIN public.candidate_profiles cp ON cp.profile_id = p.id;

COMMENT ON VIEW public.account_directory IS
  'Login email, name, interviewer public code (ID003001+), role, and Auth providers (email/google). Admin/ops use only.';

REVOKE ALL ON TABLE public.account_directory FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.account_directory TO postgres, service_role;

-- Authenticated admins can list the same rows from the app without exposing auth.users.
CREATE OR REPLACE FUNCTION public.admin_list_account_directory()
RETURNS SETOF public.account_directory
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $$
BEGIN
  IF NOT private.is_admin() THEN
    RAISE EXCEPTION 'Only admins can list the account directory.';
  END IF;
  RETURN QUERY SELECT * FROM public.account_directory ORDER BY profile_created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_account_directory() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_account_directory() TO authenticated, service_role, postgres;

COMMENT ON FUNCTION public.admin_list_account_directory() IS
  'Returns account_directory rows for admin JWTs only.';

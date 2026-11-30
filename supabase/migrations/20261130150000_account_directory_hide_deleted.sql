-- Keep account_directory free of soft-delete tombstones
-- (deleted+…@deleted.invalid / "Deleted interviewer" rows kept for booking history).

CREATE OR REPLACE FUNCTION private.account_directory_is_tombstone(
  p_email text,
  p_full_name text
)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT
    COALESCE(p_email, '') ~* '^deleted\+.*@deleted\.invalid$'
    OR COALESCE(p_full_name, '') IN ('Deleted interviewer', 'Deleted candidate', 'Deleted');
$$;

REVOKE ALL ON FUNCTION private.account_directory_is_tombstone(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.account_directory_is_tombstone(text, text) TO postgres, service_role;

CREATE OR REPLACE FUNCTION private.upsert_account_directory(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $$
DECLARE
  v_email text;
  v_full_name text;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN;
  END IF;

  SELECT u.email, p.full_name
  INTO v_email, v_full_name
  FROM public.profiles p
  JOIN auth.users u ON u.id = p.id
  WHERE p.id = p_user_id;

  IF NOT FOUND OR private.account_directory_is_tombstone(v_email, v_full_name) THEN
    DELETE FROM public.account_directory WHERE user_id = p_user_id;
    RETURN;
  END IF;

  INSERT INTO public.account_directory AS ad (
    user_id,
    login_email,
    full_name,
    role,
    timezone,
    is_active,
    interviewer_public_code,
    interviewer_profile_id,
    interviewer_title,
    interviewer_company,
    candidate_profile_id,
    has_candidate,
    has_interviewer,
    primary_provider,
    sign_in_providers,
    email_confirmed_at,
    last_sign_in_at,
    auth_created_at,
    profile_created_at,
    profile_updated_at,
    synced_at
  )
  SELECT
    p.id,
    u.email,
    p.full_name,
    p.role,
    p.timezone,
    p.is_active,
    ip.public_code,
    ip.id,
    ip.current_role,
    ip.company,
    cp.id,
    (cp.id IS NOT NULL),
    (ip.id IS NOT NULL),
    COALESCE(u.raw_app_meta_data ->> 'provider', 'email'),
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
    ),
    u.email_confirmed_at,
    u.last_sign_in_at,
    u.created_at,
    p.created_at,
    p.updated_at,
    now()
  FROM public.profiles p
  JOIN auth.users u ON u.id = p.id
  LEFT JOIN public.interviewer_profiles ip ON ip.profile_id = p.id
  LEFT JOIN public.candidate_profiles cp ON cp.profile_id = p.id
  WHERE p.id = p_user_id
  ON CONFLICT (user_id) DO UPDATE
  SET
    login_email = EXCLUDED.login_email,
    full_name = EXCLUDED.full_name,
    role = EXCLUDED.role,
    timezone = EXCLUDED.timezone,
    is_active = EXCLUDED.is_active,
    interviewer_public_code = EXCLUDED.interviewer_public_code,
    interviewer_profile_id = EXCLUDED.interviewer_profile_id,
    interviewer_title = EXCLUDED.interviewer_title,
    interviewer_company = EXCLUDED.interviewer_company,
    candidate_profile_id = EXCLUDED.candidate_profile_id,
    has_candidate = EXCLUDED.has_candidate,
    has_interviewer = EXCLUDED.has_interviewer,
    primary_provider = EXCLUDED.primary_provider,
    sign_in_providers = EXCLUDED.sign_in_providers,
    email_confirmed_at = EXCLUDED.email_confirmed_at,
    last_sign_in_at = EXCLUDED.last_sign_in_at,
    auth_created_at = EXCLUDED.auth_created_at,
    profile_created_at = EXCLUDED.profile_created_at,
    profile_updated_at = EXCLUDED.profile_updated_at,
    synced_at = now();
END;
$$;

CREATE OR REPLACE FUNCTION private.refresh_account_directory()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $$
DECLARE
  v_count integer := 0;
  v_id uuid;
BEGIN
  FOR v_id IN SELECT id FROM public.profiles LOOP
    PERFORM private.upsert_account_directory(v_id);
    v_count := v_count + 1;
  END LOOP;

  DELETE FROM public.account_directory ad
  WHERE NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = ad.user_id)
     OR private.account_directory_is_tombstone(ad.login_email, ad.full_name);

  RETURN v_count;
END;
$$;

-- Remove current tombstones from the directory table.
SELECT private.refresh_account_directory();

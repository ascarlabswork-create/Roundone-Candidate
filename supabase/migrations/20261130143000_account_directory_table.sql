-- Turn account_directory into a real table so it shows in Table Editor,
-- and keep rows synced from Auth + profiles.

DROP FUNCTION IF EXISTS public.admin_list_account_directory();
DROP VIEW IF EXISTS public.account_directory;

CREATE TABLE public.account_directory (
  user_id uuid PRIMARY KEY REFERENCES public.profiles (id) ON DELETE CASCADE,
  login_email text,
  full_name text NOT NULL,
  role public.user_role NOT NULL,
  timezone text,
  is_active boolean NOT NULL DEFAULT true,
  interviewer_public_code text,
  interviewer_profile_id uuid,
  interviewer_title text,
  interviewer_company text,
  candidate_profile_id uuid,
  has_candidate boolean NOT NULL DEFAULT false,
  has_interviewer boolean NOT NULL DEFAULT false,
  primary_provider text NOT NULL DEFAULT 'email',
  sign_in_providers text[] NOT NULL DEFAULT ARRAY['email']::text[],
  email_confirmed_at timestamptz,
  last_sign_in_at timestamptz,
  auth_created_at timestamptz,
  profile_created_at timestamptz NOT NULL,
  profile_updated_at timestamptz NOT NULL,
  synced_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX account_directory_login_email_idx
  ON public.account_directory (login_email);

CREATE UNIQUE INDEX account_directory_interviewer_public_code_uidx
  ON public.account_directory (interviewer_public_code)
  WHERE interviewer_public_code IS NOT NULL;

COMMENT ON TABLE public.account_directory IS
  'Cached login email, name, public IDs (ID003001+), and Auth providers for ops/Table Editor.';

CREATE OR REPLACE FUNCTION private.upsert_account_directory(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $$
BEGIN
  IF p_user_id IS NULL THEN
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

REVOKE ALL ON FUNCTION private.upsert_account_directory(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.upsert_account_directory(uuid) TO postgres, service_role;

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
  WHERE NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = ad.user_id);
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION private.refresh_account_directory() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.refresh_account_directory() TO postgres, service_role;

CREATE OR REPLACE FUNCTION private.trg_sync_account_directory_from_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.account_directory WHERE user_id = OLD.id;
    RETURN OLD;
  END IF;
  PERFORM private.upsert_account_directory(NEW.id);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION private.trg_sync_account_directory_from_persona()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $$
DECLARE
  v_profile_id uuid;
BEGIN
  v_profile_id := COALESCE(NEW.profile_id, OLD.profile_id);
  IF v_profile_id IS NOT NULL THEN
    PERFORM private.upsert_account_directory(v_profile_id);
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION private.trg_sync_account_directory_from_auth()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = NEW.id) THEN
    PERFORM private.upsert_account_directory(NEW.id);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS account_directory_sync_profiles ON public.profiles;
CREATE TRIGGER account_directory_sync_profiles
  AFTER INSERT OR UPDATE OR DELETE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION private.trg_sync_account_directory_from_profile();

DROP TRIGGER IF EXISTS account_directory_sync_interviewer ON public.interviewer_profiles;
CREATE TRIGGER account_directory_sync_interviewer
  AFTER INSERT OR UPDATE OR DELETE ON public.interviewer_profiles
  FOR EACH ROW
  EXECUTE FUNCTION private.trg_sync_account_directory_from_persona();

DROP TRIGGER IF EXISTS account_directory_sync_candidate ON public.candidate_profiles;
CREATE TRIGGER account_directory_sync_candidate
  AFTER INSERT OR UPDATE OR DELETE ON public.candidate_profiles
  FOR EACH ROW
  EXECUTE FUNCTION private.trg_sync_account_directory_from_persona();

DROP TRIGGER IF EXISTS account_directory_sync_auth_users ON auth.users;
CREATE TRIGGER account_directory_sync_auth_users
  AFTER INSERT OR UPDATE OF email, raw_app_meta_data, email_confirmed_at, last_sign_in_at, created_at
  ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION private.trg_sync_account_directory_from_auth();

ALTER TABLE public.account_directory ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS account_directory_admin_select ON public.account_directory;
CREATE POLICY account_directory_admin_select
  ON public.account_directory
  FOR SELECT
  TO authenticated
  USING (private.is_admin());

REVOKE ALL ON TABLE public.account_directory FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.account_directory TO authenticated, postgres, service_role;

CREATE OR REPLACE FUNCTION public.admin_list_account_directory()
RETURNS SETOF public.account_directory
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NOT private.is_admin() THEN
    RAISE EXCEPTION 'Only admins can list the account directory.';
  END IF;
  RETURN QUERY
  SELECT *
  FROM public.account_directory
  ORDER BY profile_created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_account_directory() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_account_directory() TO authenticated, service_role, postgres;

SELECT private.refresh_account_directory();

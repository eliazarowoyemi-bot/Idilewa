-- ============================================================================
-- Idilewa · password recovery repair
--
-- Paste this whole file into the Supabase dashboard:
--   Project jimiykxrjetomvpeoaeu -> SQL Editor -> New query -> Run
--
-- It is safe to run more than once. Nothing here is destructive.
-- Step 1 only reads. Step 2 adds a column that a pending migration would add.
-- Steps 3-5 repair data. Step 6 is optional and commented.
--
-- What this cannot fix: Supabase's own Auth SMTP. The live project answers
-- /auth/v1/recover with "Error sending recovery email", so no message leaves
-- Supabase for any real account. The app now mints the recovery token with
-- generate_link and delivers the email through Brevo, so recovery works without
-- that SMTP setting. Fixing SMTP is still worth doing for sign-up confirmation
-- mail (see supabase/AUTH_EMAIL_SETUP.md).
-- ============================================================================


-- ----------------------------------------------------------------------------
-- 1. DIAGNOSE. Read this output before running anything else.
--    Change the address to whichever account cannot sign in.
-- ----------------------------------------------------------------------------
SELECT
  u.id,
  u.email,
  u.email_confirmed_at IS NOT NULL            AS email_confirmed,
  u.banned_until,
  u.last_sign_in_at,
  u.created_at,
  u.raw_app_meta_data ->> 'provider'          AS primary_provider,
  u.raw_app_meta_data -> 'providers'          AS providers,
  (u.encrypted_password IS NOT NULL
    AND u.encrypted_password <> '')           AS has_password,
  p.id IS NULL                                AS profile_missing,
  p.role                                      AS profile_role
FROM auth.users u
LEFT JOIN public.profiles p ON p.id = u.id
WHERE lower(u.email) = lower('hauwa12000@yahoo.com');

-- Every account with no profile row. Each of these fails after a successful
-- password reset with "Your account profile is missing."
SELECT count(*) AS accounts_missing_profile
FROM auth.users u
LEFT JOIN public.profiles p ON p.id = u.id
WHERE p.id IS NULL AND u.email IS NOT NULL;


-- ----------------------------------------------------------------------------
-- 2. SCHEMA GUARD: profiles.gender arrives with migration
--    20261220120000_tutor_gender.sql. A project that has not run it rejects any
--    insert that names the column, including the repair below.
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS gender TEXT;

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_gender_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_gender_check
  CHECK (gender IS NULL OR gender IN ('female', 'male'));

-- Fail with a readable list instead of Postgres error 42703 when this project
-- is further behind than one migration.
DO $$
DECLARE
  missing TEXT;
BEGIN
  SELECT string_agg(c, ', ' ORDER BY c)
    INTO missing
  FROM unnest(ARRAY[
    'id', 'email', 'name', 'role', 'avatar_url', 'points', 'streak',
    'parent_consent_request_id', 'gender'
  ]) AS c
  WHERE NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'profiles'
      AND column_name = c
  );

  IF missing IS NOT NULL THEN
    RAISE EXCEPTION 'public.profiles is missing: %. Apply the pending migrations in supabase/migrations first.', missing;
  END IF;
END;
$$;


-- ----------------------------------------------------------------------------
-- 3. REPAIR: create the missing profile rows.
--    Mirrors public.handle_new_user() so a repaired row looks like a new one.
-- ----------------------------------------------------------------------------
INSERT INTO public.profiles (
  id, email, name, role, avatar_url, points, streak,
  parent_consent_request_id, gender
)
SELECT
  u.id,
  u.email,
  COALESCE(NULLIF(u.raw_user_meta_data ->> 'name', ''), split_part(u.email, '@', 1)),
  CASE
    WHEN u.raw_user_meta_data ->> 'role' IN ('child', 'adult', 'parent', 'educator')
      THEN u.raw_user_meta_data ->> 'role'
    ELSE 'adult'
  END,
  COALESCE(u.raw_user_meta_data ->> 'avatar_url', ''),
  0,
  0,
  NULL,
  CASE
    WHEN lower(trim(u.raw_user_meta_data ->> 'gender')) IN ('female', 'male')
      THEN lower(trim(u.raw_user_meta_data ->> 'gender'))
    ELSE NULL
  END
FROM auth.users u
LEFT JOIN public.profiles p ON p.id = u.id
WHERE p.id IS NULL
  AND u.email IS NOT NULL
ON CONFLICT (id) DO NOTHING;


-- ----------------------------------------------------------------------------
-- 4. REPAIR: guarantee the sign-up trigger exists, so no new account can
--    arrive without a profile row. Same body as the latest migration.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_role TEXT := COALESCE(new.raw_user_meta_data->>'role', 'adult');
  v_request_id UUID;
  v_gender TEXT := NULLIF(lower(trim(new.raw_user_meta_data->>'gender')), '');
BEGIN
  IF v_role NOT IN ('child', 'adult', 'parent', 'educator') THEN
    RAISE EXCEPTION 'Unsupported account role.';
  END IF;

  IF v_gender IS NOT NULL AND v_gender NOT IN ('female', 'male') THEN
    v_gender := NULL;
  END IF;

  IF v_role = 'child' THEN
    BEGIN
      v_request_id := NULLIF(new.raw_user_meta_data->>'guardian_access_request_id', '')::UUID;
    EXCEPTION WHEN invalid_text_representation THEN
      RAISE EXCEPTION 'A verified guardian approval is required.';
    END;

    PERFORM 1
    FROM public.guardian_access_requests
    WHERE id = v_request_id
      AND lower(child_email) = lower(new.email)
      AND status = 'approved'
      AND access_code_expires_at > NOW()
      AND access_code_verified_at > NOW() - INTERVAL '10 minutes'
      AND claimed_by IS NULL
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'A verified guardian approval is required.';
    END IF;

    UPDATE public.guardian_access_requests
    SET status = 'used', claimed_by = new.id
    WHERE id = v_request_id;
  END IF;

  INSERT INTO public.profiles (
    id, email, name, role, avatar_url, points, streak,
    parent_consent_request_id, gender
  )
  VALUES (
    new.id,
    new.email,
    COALESCE(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)),
    v_role,
    COALESCE(new.raw_user_meta_data->>'avatar_url', ''),
    0,
    0,
    v_request_id,
    v_gender
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    name = EXCLUDED.name,
    role = EXCLUDED.role,
    parent_consent_request_id = EXCLUDED.parent_consent_request_id,
    gender = COALESCE(EXCLUDED.gender, public.profiles.gender),
    updated_at = NOW();

  RETURN new;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE PROCEDURE public.handle_new_user();


-- ----------------------------------------------------------------------------
-- 5. CHECK: the rate-limit function the recovery endpoint calls must exist,
--    or every "Forgot password?" request answers 503.
-- ----------------------------------------------------------------------------
SELECT
  p.proname        AS function_name,
  pg_get_function_identity_arguments(p.oid) AS arguments
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname = 'guardian_rate_limit';

-- A healthy project returns 0 for both counts.
SELECT
  (SELECT count(*)
     FROM auth.users u
     LEFT JOIN public.profiles p ON p.id = u.id
    WHERE p.id IS NULL AND u.email IS NOT NULL)          AS profiles_missing,
  (SELECT count(*)
     FROM pg_trigger t
     JOIN pg_class c ON c.oid = t.tgrelid
     JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE t.tgname = 'on_auth_user_created'
      AND n.nspname = 'auth')                            AS signup_triggers;


-- ----------------------------------------------------------------------------
-- 6. OPTIONAL: mark a legacy account's email as confirmed.
--    Only run this when step 1 shows email_confirmed = false for an address you
--    know belongs to a real person. Password reset itself does not need it, but
--    sign-in refuses an unconfirmed account.
-- ----------------------------------------------------------------------------
-- UPDATE auth.users
--    SET email_confirmed_at = COALESCE(email_confirmed_at, NOW()),
--        updated_at = NOW()
--  WHERE lower(email) = lower('hauwa12000@yahoo.com')
--    AND email_confirmed_at IS NULL;

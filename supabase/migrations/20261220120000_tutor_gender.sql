-- Tutor sign-up asks whether a tutor is male or female. The answer is optional
-- for older accounts and Google sign-ups, so the column stays nullable.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS gender TEXT;

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_gender_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_gender_check
  CHECK (gender IS NULL OR gender IN ('female', 'male'));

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
    id, email, name, role, avatar_url, points, streak, parent_consent_request_id, gender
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

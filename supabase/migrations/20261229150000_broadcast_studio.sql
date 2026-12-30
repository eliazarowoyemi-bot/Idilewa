-- Broadcast studio: phone collection, delivery history and the service-only
-- records behind the admin composer. Email and Web Push are free channels;
-- this schema does not introduce an SMS provider.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS phone TEXT;

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_phone_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_phone_check
  CHECK (phone IS NULL OR phone ~ '^\+?[0-9]{7,24}$');

CREATE INDEX IF NOT EXISTS profiles_phone_present_idx
  ON public.profiles (id)
  WHERE phone IS NOT NULL;

CREATE OR REPLACE FUNCTION public.sync_profile_from_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_phone TEXT := NULLIF(regexp_replace(COALESCE(new.raw_user_meta_data->>'phone', ''), '[^0-9+]', '', 'g'), '');
BEGIN
  IF v_phone IS NOT NULL AND v_phone !~ '^\+?[0-9]{7,24}$' THEN
    v_phone := NULL;
  END IF;

  UPDATE public.profiles
  SET name = COALESCE(new.raw_user_meta_data->>'name', name),
      avatar_url = COALESCE(new.raw_user_meta_data->>'avatar_url', avatar_url),
      phone = COALESCE(v_phone, phone),
      updated_at = NOW()
  WHERE id = new.id;
  RETURN new;
END;
$$;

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
  v_phone TEXT := NULLIF(regexp_replace(COALESCE(new.raw_user_meta_data->>'phone', ''), '[^0-9+]', '', 'g'), '');
BEGIN
  IF v_role NOT IN ('child', 'adult', 'parent', 'educator') THEN
    RAISE EXCEPTION 'Unsupported account role.';
  END IF;

  IF v_gender IS NOT NULL AND v_gender NOT IN ('female', 'male') THEN
    v_gender := NULL;
  END IF;

  IF v_phone IS NOT NULL AND v_phone !~ '^\+?[0-9]{7,24}$' THEN
    v_phone := NULL;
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
    id, email, name, role, avatar_url, points, streak, parent_consent_request_id, gender, phone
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
    v_gender,
    v_phone
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    name = EXCLUDED.name,
    role = EXCLUDED.role,
    parent_consent_request_id = EXCLUDED.parent_consent_request_id,
    gender = COALESCE(EXCLUDED.gender, public.profiles.gender),
    phone = COALESCE(EXCLUDED.phone, public.profiles.phone),
    updated_at = NOW();

  RETURN new;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.broadcast_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  template TEXT NOT NULL CHECK (template IN (
    'announcement', 'newsletter', 'event', 'learning', 'payment', 'safety', 'celebration'
  )),
  audience TEXT NOT NULL DEFAULT 'all' CHECK (audience IN (
    'all', 'parents', 'tutors', 'learners', 'adults'
  )),
  channels TEXT[] NOT NULL DEFAULT ARRAY['email']::TEXT[],
  subject TEXT NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 160),
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
  cta_label TEXT CHECK (cta_label IS NULL OR char_length(cta_label) BETWEEN 1 AND 60),
  cta_url TEXT CHECK (cta_url IS NULL OR char_length(cta_url) <= 500),
  status TEXT NOT NULL DEFAULT 'sending' CHECK (status IN (
    'sending', 'sent', 'partial', 'failed'
  )),
  email_recipients INTEGER NOT NULL DEFAULT 0 CHECK (email_recipients >= 0),
  push_recipients INTEGER NOT NULL DEFAULT 0 CHECK (push_recipients >= 0),
  email_sent INTEGER NOT NULL DEFAULT 0 CHECK (email_sent >= 0),
  push_sent INTEGER NOT NULL DEFAULT 0 CHECK (push_sent >= 0),
  failure_reason TEXT CHECK (failure_reason IS NULL OR char_length(failure_reason) <= 1000),
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sent_at TIMESTAMPTZ,
  CHECK (channels <@ ARRAY['email', 'push']::TEXT[] AND cardinality(channels) > 0)
);

CREATE INDEX IF NOT EXISTS broadcast_messages_created_idx
  ON public.broadcast_messages (created_at DESC);

ALTER TABLE public.broadcast_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.broadcast_messages FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.broadcast_messages TO service_role;

-- Backfill the phone numbers already supplied during earlier parent sign-ups.
UPDATE public.profiles AS profile
SET phone = NULLIF(regexp_replace(COALESCE(auth_user.raw_user_meta_data->>'phone', ''), '[^0-9+]', '', 'g'), '')
FROM auth.users AS auth_user
WHERE auth_user.id = profile.id
  AND profile.phone IS NULL
  AND NULLIF(regexp_replace(COALESCE(auth_user.raw_user_meta_data->>'phone', ''), '[^0-9+]', '', 'g'), '') ~ '^\+?[0-9]{7,24}$';

-- A paid parent can add at least five children and at most ten.
-- Family keeps the ceiling of ten, Premium keeps the paid floor of five, and the
-- free plans keep two. src/server/planEntitlements.js enforces the same rule, so
-- this only keeps the database function in step for any other caller.
CREATE OR REPLACE FUNCTION public.create_parent_managed_child(
  p_parent_user_id UUID,
  p_parent_email TEXT,
  p_child_name TEXT,
  p_age_group TEXT,
  p_gender TEXT,
  p_avatar TEXT,
  p_preferred_languages TEXT[],
  p_learning_interests TEXT[],
  p_parent_name TEXT,
  p_relationship TEXT,
  p_privacy_policy_version TEXT,
  p_terms_version TEXT,
  p_verification_token_hash TEXT,
  p_token_expires_at TIMESTAMPTZ,
  p_marketing_opt_in BOOLEAN,
  p_marketing_opt_in_at TIMESTAMPTZ
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_profile_limit INTEGER;
  v_profile_count BIGINT;
  v_child_id UUID;
BEGIN
  PERFORM 1
  FROM public.profiles
  WHERE id = p_parent_user_id
    AND role = 'parent'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PARENT_ACCOUNT_NOT_FOUND';
  END IF;

  SELECT CASE
    WHEN EXISTS (
      SELECT 1 FROM public.subscriptions
      WHERE parent_user_id = p_parent_user_id
        AND plan = 'family'
        AND status IN ('active', 'trialing')
    ) THEN 10
    WHEN EXISTS (
      SELECT 1 FROM public.subscriptions
      WHERE parent_user_id = p_parent_user_id
        AND plan = 'premium'
        AND status IN ('active', 'trialing')
    ) THEN 5
    ELSE 2
  END
  INTO v_profile_limit;

  SELECT
    (SELECT COUNT(*) FROM public.children
      WHERE parent_user_id = p_parent_user_id
        AND status IN ('pending_consent', 'active'))
    + (SELECT COUNT(DISTINCT claimed_by) FROM public.guardian_access_requests
      WHERE lower(parent_email) = p_parent_email
        AND status = 'used'
        AND claimed_by IS NOT NULL)
  INTO v_profile_count;

  IF v_profile_count >= v_profile_limit THEN
    RAISE EXCEPTION 'CHILD_PROFILE_LIMIT_REACHED:%', v_profile_limit;
  END IF;

  INSERT INTO public.children (
    parent_user_id, name, age_group, gender, avatar,
    preferred_languages, learning_interests, status
  ) VALUES (
    p_parent_user_id, p_child_name, p_age_group, p_gender, p_avatar,
    p_preferred_languages, p_learning_interests, 'pending_consent'
  )
  RETURNING id INTO v_child_id;

  INSERT INTO public.parent_consents (
    child_id, parent_user_id, parent_name, parent_email, relationship,
    status, privacy_policy_version, terms_version, verification_token_hash,
    token_expires_at, marketing_opt_in, marketing_opt_in_at
  ) VALUES (
    v_child_id, p_parent_user_id, p_parent_name, p_parent_email, p_relationship,
    'pending', p_privacy_policy_version, p_terms_version, p_verification_token_hash,
    p_token_expires_at, p_marketing_opt_in, p_marketing_opt_in_at
  );

  RETURN v_child_id;
END;
$$;

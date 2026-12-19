-- No plan caps child profiles any more.
--
-- 20261216010000 kept a ceiling in this function (10 Family, 5 Premium, 2 Free)
-- so that other callers of the RPC stayed in step with src/server/planEntitlements.js.
-- A free family of four was refused at the database even though the application
-- layer allowed three, and nothing in the error told a parent which rule stopped
-- them. The cap is gone: a parent decides how many children they manage.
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

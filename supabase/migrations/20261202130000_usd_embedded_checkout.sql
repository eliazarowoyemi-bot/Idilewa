BEGIN;

ALTER TABLE public.payments
  RENAME COLUMN amount_kobo TO amount_minor_units;
ALTER TABLE public.payments
  DROP CONSTRAINT IF EXISTS payments_amount_kobo_check;
ALTER TABLE public.payments
  ADD CONSTRAINT payments_amount_minor_units_check CHECK (amount_minor_units > 0);
ALTER TABLE public.payments
  DROP CONSTRAINT IF EXISTS payments_currency_check;
ALTER TABLE public.payments
  ADD CONSTRAINT payments_currency_check CHECK (currency IN ('ngn', 'usd'));
ALTER TABLE public.payments
  ALTER COLUMN currency SET DEFAULT 'usd';

ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'ngn';
ALTER TABLE public.subscriptions
  DROP CONSTRAINT IF EXISTS subscriptions_currency_check;
ALTER TABLE public.subscriptions
  ADD CONSTRAINT subscriptions_currency_check CHECK (currency IN ('ngn', 'usd'));
ALTER TABLE public.subscriptions
  ALTER COLUMN currency SET DEFAULT 'usd';

DROP FUNCTION public.create_zoom_checkout_attempt(UUID, UUID, TEXT, TEXT, BIGINT, TIMESTAMPTZ, UUID);

CREATE FUNCTION public.create_zoom_checkout_attempt(
  p_parent_user_id UUID,
  p_child_profile_id UUID,
  p_plan TEXT,
  p_billing_period TEXT,
  p_amount_minor_units BIGINT,
  p_start_at TIMESTAMPTZ,
  p_idempotency_key UUID
)
RETURNS TABLE (payment_id UUID, zoom_session_id UUID)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_parent_email TEXT;
  v_local_start TIMESTAMP WITHOUT TIME ZONE;
  v_day INTEGER;
  v_hour INTEGER;
  v_expected_amount BIGINT;
  v_payment_id UUID;
  v_zoom_session_id UUID;
BEGIN
  SELECT email INTO v_parent_email
  FROM public.profiles
  WHERE id = p_parent_user_id AND role = 'parent'
  FOR UPDATE;
  IF v_parent_email IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'A verified parent profile is required.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles AS learner
    JOIN public.guardian_access_requests AS guardian
      ON guardian.id = learner.parent_consent_request_id
      AND guardian.claimed_by = learner.id
    WHERE learner.id = p_child_profile_id
      AND learner.role = 'child'
      AND learner.email IS NOT NULL
      AND lower(learner.email) = lower(guardian.child_email)
      AND lower(guardian.parent_email) = lower(v_parent_email)
      AND guardian.status = 'used'
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Choose a learner linked to this parent account.';
  END IF;

  IF p_plan = 'premium' AND p_billing_period = 'monthly' THEN
    v_expected_amount := 4900;
  ELSIF p_plan = 'premium' AND p_billing_period = 'yearly' THEN
    v_expected_amount := 49000;
  ELSIF p_plan = 'family' AND p_billing_period = 'monthly' THEN
    v_expected_amount := 2900;
  ELSIF p_plan = 'family' AND p_billing_period = 'yearly' THEN
    v_expected_amount := 29000;
  ELSE
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Choose a supported paid plan.';
  END IF;
  IF p_amount_minor_units <> v_expected_amount THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'The payment amount did not match the selected plan.';
  END IF;

  v_local_start := p_start_at AT TIME ZONE 'Africa/Lagos';
  v_day := EXTRACT(ISODOW FROM v_local_start);
  v_hour := EXTRACT(HOUR FROM v_local_start);
  IF p_start_at < NOW() + INTERVAL '24 hours'
    OR p_start_at > NOW() + INTERVAL '60 days'
    OR EXTRACT(MINUTE FROM v_local_start) <> 0
    OR EXTRACT(SECOND FROM v_local_start) <> 0
    OR NOT (
      (v_day IN (6, 7) AND v_hour BETWEEN 9 AND 19)
      OR (v_day BETWEEN 1 AND 5 AND v_hour BETWEEN 14 AND 19)
    ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'That session time is not an available tutor slot.';
  END IF;

  UPDATE public.zoom_sessions
  SET status = 'expired', updated_at = NOW()
  WHERE status = 'pending' AND reservation_expires_at <= NOW();

  UPDATE public.payments AS payment
  SET status = 'expired', updated_at = NOW()
  FROM public.zoom_sessions AS session
  WHERE session.payment_id = payment.id
    AND session.status = 'expired'
    AND payment.status IN ('creating', 'pending');

  IF EXISTS (
    SELECT 1 FROM public.payments
    WHERE parent_user_id = p_parent_user_id AND status IN ('creating', 'pending')
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Finish or close your current checkout before booking another session.';
  END IF;

  INSERT INTO public.payments (
    parent_user_id, plan, billing_period, amount_minor_units, currency, idempotency_key, status
  )
  VALUES (
    p_parent_user_id, p_plan, p_billing_period, p_amount_minor_units, 'usd', p_idempotency_key, 'creating'
  )
  RETURNING id INTO v_payment_id;

  INSERT INTO public.zoom_sessions (
    payment_id, parent_user_id, child_profile_id, start_at, duration_minutes, status, reservation_expires_at
  )
  VALUES (
    v_payment_id, p_parent_user_id, p_child_profile_id, p_start_at, 60, 'pending', NOW() + INTERVAL '45 minutes'
  )
  RETURNING id INTO v_zoom_session_id;

  RETURN QUERY SELECT v_payment_id, v_zoom_session_id;
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'That session slot or checkout is no longer available.';
END;
$$;

REVOKE ALL ON FUNCTION public.create_zoom_checkout_attempt(UUID, UUID, TEXT, TEXT, BIGINT, TIMESTAMPTZ, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_zoom_checkout_attempt(UUID, UUID, TEXT, TEXT, BIGINT, TIMESTAMPTZ, UUID)
  TO service_role;

COMMIT;

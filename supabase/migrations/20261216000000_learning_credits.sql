-- Daily learning credits for child profiles.
--
-- Every learner gets 1000 credits a day across voice lessons, AI conversation,
-- code, the development centre and the game centre. The date is computed by the
-- server in one fixed time zone and passed in, so a child cannot move their own
-- midnight by changing a device clock or a profile setting.

CREATE TABLE IF NOT EXISTS public.child_daily_credits (
  child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  credit_date DATE NOT NULL,
  credits_used INTEGER NOT NULL DEFAULT 0 CHECK (credits_used >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (child_id, credit_date)
);

ALTER TABLE public.child_daily_credits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.child_daily_credits FROM anon, authenticated;
GRANT ALL ON public.child_daily_credits TO service_role;

/**
 * Spends credits for one child on one day.
 *
 * The row lock makes two taps in the same second take turns, so a child cannot
 * slip past the limit with parallel requests. A refusal leaves the counter
 * untouched and reports what is left.
 */
CREATE OR REPLACE FUNCTION public.consume_learning_credits(
  p_child_id UUID,
  p_credit_date DATE,
  p_cost INTEGER,
  p_limit INTEGER
)
RETURNS TABLE (allowed BOOLEAN, used INTEGER, remaining INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_used INTEGER;
BEGIN
  IF p_cost < 0 OR p_limit < 1 THEN
    RETURN QUERY SELECT FALSE, 0, 0;
    RETURN;
  END IF;

  INSERT INTO public.child_daily_credits (child_id, credit_date, credits_used)
  VALUES (p_child_id, p_credit_date, 0)
  ON CONFLICT (child_id, credit_date) DO NOTHING;

  SELECT credits_used INTO v_used
  FROM public.child_daily_credits
  WHERE child_id = p_child_id AND credit_date = p_credit_date
  FOR UPDATE;

  IF v_used + p_cost > p_limit THEN
    RETURN QUERY SELECT FALSE, v_used, GREATEST(p_limit - v_used, 0);
    RETURN;
  END IF;

  UPDATE public.child_daily_credits
  SET credits_used = credits_used + p_cost,
      updated_at = NOW()
  WHERE child_id = p_child_id AND credit_date = p_credit_date;

  RETURN QUERY SELECT TRUE, v_used + p_cost, p_limit - (v_used + p_cost);
END;
$$;

REVOKE ALL ON FUNCTION public.consume_learning_credits(UUID, DATE, INTEGER, INTEGER)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_learning_credits(UUID, DATE, INTEGER, INTEGER)
  TO service_role;

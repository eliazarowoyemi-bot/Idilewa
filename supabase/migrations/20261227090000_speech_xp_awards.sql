-- Server-awarded XP for pronunciation checks.
--
-- The browser can show a score, but only the server may move a learner's
-- points. The unique key on (user_id, lesson_id) makes a repeat pass
-- idempotent, so replaying the same lesson cannot farm XP.

CREATE TABLE IF NOT EXISTS public.speech_xp_awards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  lesson_id TEXT NOT NULL,
  language TEXT,
  points INTEGER NOT NULL CHECK (points BETWEEN 1 AND 100),
  overall INTEGER CHECK (overall IS NULL OR overall BETWEEN 0 AND 100),
  awarded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, lesson_id)
);

CREATE INDEX IF NOT EXISTS idx_speech_xp_awards_user
  ON public.speech_xp_awards (user_id, awarded_at DESC);

ALTER TABLE public.speech_xp_awards ENABLE ROW LEVEL SECURITY;

-- No public policy: only the service role reads or writes this ledger.

CREATE OR REPLACE FUNCTION public.award_speech_xp(
  p_user_id UUID,
  p_lesson_id TEXT,
  p_points INTEGER,
  p_score INTEGER DEFAULT NULL,
  p_language TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inserted BOOLEAN := FALSE;
  v_total INTEGER;
BEGIN
  -- Supabase grants EXECUTE to anon and authenticated by default, so the
  -- REVOKE below is not enough on its own. Refuse any caller that is not the
  -- service role even if a future grant is added by mistake.
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'award_speech_xp is server-only' USING ERRCODE = '42501';
  END IF;

  IF p_user_id IS NULL OR p_lesson_id IS NULL OR btrim(p_lesson_id) = '' THEN
    RETURN jsonb_build_object('awarded', 0, 'points', NULL, 'duplicate', FALSE);
  END IF;
  IF p_points IS NULL OR p_points < 1 OR p_points > 100 THEN
    RETURN jsonb_build_object('awarded', 0, 'points', NULL, 'duplicate', FALSE);
  END IF;

  INSERT INTO public.speech_xp_awards (user_id, lesson_id, language, points, overall)
  VALUES (p_user_id, left(btrim(p_lesson_id), 80), left(p_language, 12), p_points, p_score)
  ON CONFLICT (user_id, lesson_id) DO NOTHING;
  v_inserted := FOUND;

  IF v_inserted THEN
    UPDATE public.profiles
    SET points = COALESCE(points, 0) + p_points,
        updated_at = NOW()
    WHERE id = p_user_id
    RETURNING points INTO v_total;
  ELSE
    SELECT points INTO v_total FROM public.profiles WHERE id = p_user_id;
  END IF;

  RETURN jsonb_build_object(
    'awarded', CASE WHEN v_inserted THEN p_points ELSE 0 END,
    'points', v_total,
    'duplicate', NOT v_inserted
  );
END;
$$;

REVOKE ALL ON FUNCTION public.award_speech_xp(UUID, TEXT, INTEGER, INTEGER, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.award_speech_xp(UUID, TEXT, INTEGER, INTEGER, TEXT)
  TO service_role;

REVOKE ALL ON TABLE public.speech_xp_awards FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.speech_xp_awards TO service_role;

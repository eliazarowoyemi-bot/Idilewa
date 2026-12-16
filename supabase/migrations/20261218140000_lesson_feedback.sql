-- Stage 12: after a lesson, the tutor records attendance, feedback and homework.
CREATE TABLE IF NOT EXISTS public.lesson_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_id UUID NOT NULL UNIQUE REFERENCES public.educator_zoom_meetings(id) ON DELETE CASCADE,
  learner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  educator_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  attendance TEXT NOT NULL DEFAULT 'attended'
    CHECK (attendance IN ('attended', 'late', 'missed')),
  summary TEXT NOT NULL CHECK (char_length(summary) BETWEEN 2 AND 1000),
  next_steps TEXT CHECK (next_steps IS NULL OR char_length(next_steps) <= 1000),
  homework_title TEXT CHECK (homework_title IS NULL OR char_length(homework_title) <= 120),
  homework_body TEXT CHECK (homework_body IS NULL OR char_length(homework_body) <= 1000),
  homework_due DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS lesson_feedback_learner_idx
  ON public.lesson_feedback (learner_id, created_at DESC);

CREATE INDEX IF NOT EXISTS lesson_feedback_educator_idx
  ON public.lesson_feedback (educator_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.touch_lesson_feedback()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS lesson_feedback_touch ON public.lesson_feedback;
CREATE TRIGGER lesson_feedback_touch
  BEFORE UPDATE ON public.lesson_feedback
  FOR EACH ROW EXECUTE FUNCTION public.touch_lesson_feedback();

ALTER TABLE public.lesson_feedback ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lesson_feedback FROM anon, authenticated;
GRANT ALL ON public.lesson_feedback TO service_role;

COMMENT ON TABLE public.lesson_feedback IS
  'Stage 12 lesson outcomes: attendance, tutor feedback, next steps and homework. One row per meeting.';

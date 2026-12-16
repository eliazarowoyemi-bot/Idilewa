-- Stage 9 of the learner workflow: a learner books a lesson.
-- Children wait for guardian approval before the tutor sees the booking;
-- adults go straight to the tutor.
CREATE TABLE IF NOT EXISTS public.lesson_bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  learner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  educator_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  connection_request_id UUID REFERENCES public.educator_connection_requests(id) ON DELETE SET NULL,
  subject TEXT NOT NULL CHECK (char_length(subject) BETWEEN 2 AND 60),
  objective TEXT CHECK (objective IS NULL OR char_length(objective) <= 140),
  starts_at TIMESTAMPTZ NOT NULL,
  duration_minutes INTEGER NOT NULL CHECK (duration_minutes IN (30, 45, 60, 90)),
  status TEXT NOT NULL DEFAULT 'pending_guardian'
    CHECK (status IN ('pending_guardian', 'pending_tutor', 'confirmed', 'declined', 'cancelled', 'expired', 'completed')),
  guardian_email TEXT,
  guardian_token_hash TEXT,
  guardian_notified_at TIMESTAMPTZ,
  guardian_approved_at TIMESTAMPTZ,
  decided_at TIMESTAMPTZ,
  decided_by TEXT CHECK (decided_by IS NULL OR decided_by IN ('guardian', 'tutor', 'learner')),
  meeting_id UUID REFERENCES public.educator_zoom_meetings(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS lesson_bookings_learner_starts_idx
  ON public.lesson_bookings (learner_id, starts_at DESC);

CREATE INDEX IF NOT EXISTS lesson_bookings_educator_starts_idx
  ON public.lesson_bookings (educator_id, starts_at DESC);

CREATE INDEX IF NOT EXISTS lesson_bookings_guardian_token_idx
  ON public.lesson_bookings (guardian_token_hash)
  WHERE guardian_token_hash IS NOT NULL;

-- One open booking per learner, tutor and slot, so a double tap cannot double book.
CREATE UNIQUE INDEX IF NOT EXISTS lesson_bookings_open_slot_idx
  ON public.lesson_bookings (learner_id, educator_id, starts_at)
  WHERE status IN ('pending_guardian', 'pending_tutor', 'confirmed');

CREATE OR REPLACE FUNCTION public.touch_lesson_bookings()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS lesson_bookings_touch ON public.lesson_bookings;
CREATE TRIGGER lesson_bookings_touch
  BEFORE UPDATE ON public.lesson_bookings
  FOR EACH ROW EXECUTE FUNCTION public.touch_lesson_bookings();

ALTER TABLE public.lesson_bookings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lesson_bookings FROM anon, authenticated;
GRANT ALL ON public.lesson_bookings TO service_role;

COMMENT ON TABLE public.lesson_bookings IS
  'Stage 9 lesson bookings. Children are created as pending_guardian and only reach the tutor after guardian approval; adults are created as pending_tutor.';

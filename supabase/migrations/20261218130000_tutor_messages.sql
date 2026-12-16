-- Stage 8 of the learner workflow: professional messages to an approved tutor.
-- A child's message waits for guardian approval before the tutor can read it.
CREATE TABLE IF NOT EXISTS public.tutor_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  learner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  educator_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  connection_request_id UUID REFERENCES public.educator_connection_requests(id) ON DELETE SET NULL,
  topic TEXT NOT NULL DEFAULT 'objectives'
    CHECK (topic IN ('objectives', 'availability', 'booking', 'other')),
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 600),
  status TEXT NOT NULL DEFAULT 'pending_guardian'
    CHECK (status IN ('pending_guardian', 'sent', 'declined')),
  guardian_email TEXT,
  guardian_token_hash TEXT,
  guardian_notified_at TIMESTAMPTZ,
  guardian_approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS tutor_messages_learner_created_idx
  ON public.tutor_messages (learner_id, created_at DESC);

CREATE INDEX IF NOT EXISTS tutor_messages_educator_created_idx
  ON public.tutor_messages (educator_id, created_at DESC);

CREATE INDEX IF NOT EXISTS tutor_messages_guardian_token_idx
  ON public.tutor_messages (guardian_token_hash)
  WHERE guardian_token_hash IS NOT NULL;

CREATE OR REPLACE FUNCTION public.touch_tutor_messages()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tutor_messages_touch ON public.tutor_messages;
CREATE TRIGGER tutor_messages_touch
  BEFORE UPDATE ON public.tutor_messages
  FOR EACH ROW EXECUTE FUNCTION public.touch_tutor_messages();

ALTER TABLE public.tutor_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tutor_messages FROM anon, authenticated;
GRANT ALL ON public.tutor_messages TO service_role;

COMMENT ON TABLE public.tutor_messages IS
  'Stage 8 learner to tutor messages. A child message is created as pending_guardian and reaches the tutor only after guardian approval; an adult message is created as sent.';

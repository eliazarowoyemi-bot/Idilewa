-- Safeguarding recording notices.
--
-- Every lesson records itself in the Zoom cloud, and the recording webhooks are
-- the evidence trail. One row per (meeting, event, recording file) keeps a
-- replayed Zoom delivery from doubling a notice.

CREATE TABLE IF NOT EXISTS public.lesson_recording_notices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_id UUID REFERENCES public.educator_zoom_meetings(id) ON DELETE CASCADE,
  zoom_meeting_id TEXT NOT NULL,
  event TEXT NOT NULL,
  recording_id TEXT,
  file_type TEXT,
  file_size BIGINT,
  play_url TEXT,
  share_url TEXT,
  duration_minutes INTEGER,
  topic TEXT,
  learner_name TEXT,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.lesson_recording_notices IS
  'Zoom cloud-recording webhook notices, written for safeguarding and read by the admin console.';

CREATE UNIQUE INDEX IF NOT EXISTS lesson_recording_notices_unique_idx
  ON public.lesson_recording_notices (zoom_meeting_id, event, COALESCE(recording_id, ''));

CREATE INDEX IF NOT EXISTS lesson_recording_notices_created_idx
  ON public.lesson_recording_notices (created_at DESC);

CREATE INDEX IF NOT EXISTS lesson_recording_notices_meeting_idx
  ON public.lesson_recording_notices (meeting_id, created_at DESC);

ALTER TABLE public.lesson_recording_notices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lesson_recording_notices FROM anon, authenticated;
GRANT ALL ON public.lesson_recording_notices TO service_role;

-- Which lessons told safeguarding they exist, so a retried request does not
-- re-email the same observer link.
ALTER TABLE public.educator_zoom_meetings
  ADD COLUMN IF NOT EXISTS admin_notified_at TIMESTAMPTZ;

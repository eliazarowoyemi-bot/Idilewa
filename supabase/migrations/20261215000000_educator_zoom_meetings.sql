-- Tutor-created Zoom meetings: persists meeting details, learner/parent emails
-- and lifecycle state so Zoom webhooks can notify families automatically.

CREATE TABLE IF NOT EXISTS public.educator_zoom_meetings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  educator_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  child_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  guardian_request_id UUID REFERENCES public.guardian_access_requests(id) ON DELETE SET NULL,
  zoom_meeting_id TEXT NOT NULL UNIQUE,
  join_url TEXT NOT NULL,
  start_url TEXT NOT NULL,
  meeting_password TEXT,
  start_at TIMESTAMPTZ NOT NULL,
  duration_minutes INTEGER NOT NULL DEFAULT 30,
  topic TEXT NOT NULL,
  details TEXT,
  learner_name TEXT,
  parent_email TEXT,
  child_email TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  started_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ,
  start_notified_at TIMESTAMPTZ,
  end_notified_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS educator_zoom_meetings_educator_idx
  ON public.educator_zoom_meetings (educator_id, created_at DESC);

CREATE INDEX IF NOT EXISTS educator_zoom_meetings_zoom_id_idx
  ON public.educator_zoom_meetings (zoom_meeting_id);

ALTER TABLE public.educator_zoom_meetings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.educator_zoom_meetings FROM anon, authenticated;
GRANT ALL ON public.educator_zoom_meetings TO service_role;

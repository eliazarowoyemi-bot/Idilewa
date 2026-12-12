CREATE TABLE IF NOT EXISTS public.tutor_teaching_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  educator_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  connection_request_id UUID REFERENCES public.educator_connection_requests(id) ON DELETE CASCADE,
  child_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  decision TEXT NOT NULL CHECK (decision IN ('accepted', 'rejected')),
  zoom_meeting_id TEXT,
  join_url TEXT,
  start_url TEXT,
  meeting_password TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  decided_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS tutor_teaching_requests_connection_idx
  ON public.tutor_teaching_requests (connection_request_id)
  WHERE connection_request_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS tutor_teaching_requests_educator_idx
  ON public.tutor_teaching_requests (educator_id, decided_at DESC);

ALTER TABLE public.tutor_teaching_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tutor_teaching_requests FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.tutor_teaching_requests TO service_role;

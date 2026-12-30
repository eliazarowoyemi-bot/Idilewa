-- Phase 1 of the separate Idilewa Admin Console.
-- Admin identities, sessions, append-only activity, audit and system events.
-- Every table is service-role only. Nothing here is reachable from the public app.

CREATE TABLE IF NOT EXISTS public.admin_users (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE CHECK (email = lower(email)),
  display_name TEXT NOT NULL DEFAULT '' CHECK (char_length(display_name) <= 120),
  role TEXT NOT NULL DEFAULT 'auditor'
    CHECK (role IN ('super_admin', 'operations', 'finance', 'safeguarding', 'auditor')),
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'suspended')),
  -- Phase 5 turns this on after each admin has enrolled a TOTP factor.
  mfa_required BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS admin_users_role_status_idx
  ON public.admin_users (role, status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.admin_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_user_id UUID NOT NULL REFERENCES public.admin_users(user_id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  ip_hash TEXT,
  user_agent TEXT,
  CHECK (expires_at > created_at)
);

CREATE INDEX IF NOT EXISTS admin_sessions_active_idx
  ON public.admin_sessions (admin_user_id, expires_at DESC)
  WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS public.admin_login_attempts (
  id BIGSERIAL PRIMARY KEY,
  email_hash TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  succeeded BOOLEAN NOT NULL DEFAULT FALSE,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS admin_login_attempts_window_idx
  ON public.admin_login_attempts (email_hash, ip_hash, attempted_at DESC);

CREATE TABLE IF NOT EXISTS public.activity_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  actor_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_role TEXT,
  event_type TEXT NOT NULL CHECK (event_type ~ '^[a-z][a-z0-9_.]{2,80}$'),
  entity_type TEXT,
  entity_id TEXT,
  session_id TEXT,
  route TEXT,
  source TEXT NOT NULL DEFAULT 'app',
  ip_hash TEXT,
  user_agent TEXT,
  dedupe_key TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS activity_events_dedupe_key_idx
  ON public.activity_events (dedupe_key)
  WHERE dedupe_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS activity_events_time_idx
  ON public.activity_events (occurred_at DESC);
CREATE INDEX IF NOT EXISTS activity_events_actor_time_idx
  ON public.activity_events (actor_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS activity_events_type_time_idx
  ON public.activity_events (event_type, occurred_at DESC);
CREATE INDEX IF NOT EXISTS activity_events_entity_idx
  ON public.activity_events (entity_type, entity_id, occurred_at DESC);

CREATE TABLE IF NOT EXISTS public.system_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  severity TEXT NOT NULL DEFAULT 'info'
    CHECK (severity IN ('info', 'warning', 'error', 'critical')),
  source TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type ~ '^[a-z][a-z0-9_.]{2,80}$'),
  message TEXT NOT NULL CHECK (char_length(message) <= 2_000),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS system_events_time_idx
  ON public.system_events (occurred_at DESC);
CREATE INDEX IF NOT EXISTS system_events_severity_time_idx
  ON public.system_events (severity, occurred_at DESC);

CREATE TABLE IF NOT EXISTS public.admin_audit_log (
  id BIGSERIAL PRIMARY KEY,
  admin_user_id UUID REFERENCES public.admin_users(user_id) ON DELETE SET NULL,
  admin_email TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action ~ '^[a-z][a-z0-9_.]{2,80}$'),
  resource_type TEXT,
  resource_id TEXT,
  reason TEXT CHECK (reason IS NULL OR char_length(reason) <= 1_000),
  before_state JSONB,
  after_state JSONB,
  ip_hash TEXT,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS admin_audit_log_time_idx
  ON public.admin_audit_log (created_at DESC);
CREATE INDEX IF NOT EXISTS admin_audit_log_admin_time_idx
  ON public.admin_audit_log (admin_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS admin_audit_log_action_time_idx
  ON public.admin_audit_log (action, created_at DESC);

CREATE OR REPLACE FUNCTION public.reject_append_only_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'This table is append-only.';
END;
$$;

DROP TRIGGER IF EXISTS activity_events_append_only ON public.activity_events;
CREATE TRIGGER activity_events_append_only
  BEFORE UPDATE OR DELETE ON public.activity_events
  FOR EACH ROW EXECUTE FUNCTION public.reject_append_only_mutation();

DROP TRIGGER IF EXISTS system_events_append_only ON public.system_events;
CREATE TRIGGER system_events_append_only
  BEFORE UPDATE OR DELETE ON public.system_events
  FOR EACH ROW EXECUTE FUNCTION public.reject_append_only_mutation();

DROP TRIGGER IF EXISTS admin_audit_log_append_only ON public.admin_audit_log;
CREATE TRIGGER admin_audit_log_append_only
  BEFORE UPDATE OR DELETE ON public.admin_audit_log
  FOR EACH ROW EXECUTE FUNCTION public.reject_append_only_mutation();

ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_login_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_log ENABLE ROW LEVEL SECURITY;

-- No public policies exist on purpose. The admin server uses the service role.
REVOKE ALL ON public.admin_users FROM anon, authenticated;
REVOKE ALL ON public.admin_sessions FROM anon, authenticated;
REVOKE ALL ON public.admin_login_attempts FROM anon, authenticated;
REVOKE ALL ON public.activity_events FROM anon, authenticated;
REVOKE ALL ON public.system_events FROM anon, authenticated;
REVOKE ALL ON public.admin_audit_log FROM anon, authenticated;

GRANT SELECT, INSERT, UPDATE ON public.admin_users TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.admin_sessions TO service_role;
GRANT SELECT, INSERT, DELETE ON public.admin_login_attempts TO service_role;
GRANT SELECT, INSERT ON public.activity_events TO service_role;
GRANT SELECT, INSERT ON public.system_events TO service_role;
GRANT SELECT, INSERT ON public.admin_audit_log TO service_role;

COMMENT ON TABLE public.admin_users IS
  'Allowlisted Idilewa admin identities. Service-role only; no public policies.';
COMMENT ON TABLE public.admin_sessions IS
  'Server-side admin sessions. The browser holds an opaque signed cookie, never a service key.';
COMMENT ON TABLE public.activity_events IS
  'Append-only learner, parent, tutor, learning, payment and admin activity stream.';
COMMENT ON TABLE public.admin_audit_log IS
  'Append-only record of every privileged admin view, export and action.';
COMMENT ON TABLE public.system_events IS
  'Provider, webhook and background-job health events for the admin console.';

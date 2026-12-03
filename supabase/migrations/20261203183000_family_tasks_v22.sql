CREATE SCHEMA IF NOT EXISTS extensions;
CREATE SCHEMA IF NOT EXISTS vault;

CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS supabase_vault WITH SCHEMA vault;

CREATE TABLE IF NOT EXISTS public.family_task_alarms (
  task_id UUID PRIMARY KEY REFERENCES public.family_tasks(id) ON DELETE CASCADE,
  parent_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  child_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  configuration_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  alarm_at TIMESTAMPTZ NOT NULL,
  next_fire_at TIMESTAMPTZ,
  repeat_rule TEXT NOT NULL DEFAULT 'none'
    CHECK (repeat_rule IN ('none', 'daily', 'weekdays', 'weekends', 'weekly')),
  time_zone TEXT NOT NULL,
  alarm_time TIME NOT NULL,
  advance_minutes SMALLINT NOT NULL DEFAULT 0
    CHECK (advance_minutes IN (0, 5, 10, 15, 30, 60)),
  sound TEXT NOT NULL DEFAULT 'chime'
    CHECK (sound IN ('chime', 'soft', 'bright', 'none')),
  notify_parent BOOLEAN NOT NULL DEFAULT FALSE,
  last_fired_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (char_length(time_zone) BETWEEN 1 AND 64)
);

CREATE INDEX IF NOT EXISTS family_task_alarms_due_idx
  ON public.family_task_alarms (next_fire_at)
  WHERE enabled = TRUE;
CREATE INDEX IF NOT EXISTS family_task_alarms_parent_idx
  ON public.family_task_alarms (parent_id, child_id);

ALTER TABLE public.family_task_alarms ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.family_task_alarms FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.family_task_alarms TO service_role;

CREATE TABLE IF NOT EXISTS public.family_task_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  parent_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  child_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  task_id UUID REFERENCES public.family_tasks(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN (
    'task-assigned', 'task-updated', 'task-submitted', 'task-approved',
    'task-feedback', 'reward-request', 'reward-decision', 'alarm'
  )),
  sound TEXT CHECK (sound IS NULL OR sound IN ('chime', 'soft', 'bright', 'none')),
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 240),
  url TEXT NOT NULL DEFAULT '/family-tasks',
  deliver_after TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  snooze_count SMALLINT NOT NULL DEFAULT 0 CHECK (snooze_count BETWEEN 0 AND 3),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  read_at TIMESTAMPTZ,
  push_claimed_at TIMESTAMPTZ,
  push_sent_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS family_task_notifications_recipient_created_idx
  ON public.family_task_notifications (recipient_id, created_at DESC);
CREATE INDEX IF NOT EXISTS family_task_notifications_pending_push_idx
  ON public.family_task_notifications (deliver_after, created_at)
  WHERE push_sent_at IS NULL;

ALTER TABLE public.family_task_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.family_task_notifications FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.family_task_notifications TO authenticated;
GRANT ALL ON public.family_task_notifications TO service_role;

DROP POLICY IF EXISTS family_task_notifications_read_own
  ON public.family_task_notifications;
CREATE POLICY family_task_notifications_read_own
  ON public.family_task_notifications
  FOR SELECT TO authenticated
  USING (recipient_id = (SELECT auth.uid()));

CREATE OR REPLACE FUNCTION public.claim_family_task_notifications(p_limit INTEGER DEFAULT 25)
RETURNS TABLE (
  id UUID,
  recipient_id UUID,
  title TEXT,
  body TEXT,
  url TEXT,
  category TEXT,
  sound TEXT,
  created_at TIMESTAMPTZ,
  snooze_count SMALLINT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
BEGIN
  RETURN QUERY
  WITH candidates AS (
    SELECT notification.id
    FROM public.family_task_notifications AS notification
    WHERE notification.push_sent_at IS NULL
      AND notification.deliver_after <= NOW()
      AND (
        notification.push_claimed_at IS NULL
        OR notification.push_claimed_at < NOW() - INTERVAL '5 minutes'
      )
    ORDER BY notification.deliver_after, notification.created_at
    LIMIT LEAST(GREATEST(p_limit, 1), 100)
    FOR UPDATE SKIP LOCKED
  ),
  claimed AS (
    UPDATE public.family_task_notifications AS notification
    SET push_claimed_at = NOW()
    FROM candidates
    WHERE notification.id = candidates.id
    RETURNING notification.id, notification.recipient_id, notification.title,
      notification.body, notification.url, notification.category, notification.sound,
      notification.created_at, notification.snooze_count
  )
  SELECT * FROM claimed;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_family_task_notifications(INTEGER)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_family_task_notifications(INTEGER) TO service_role;

CREATE TABLE IF NOT EXISTS public.family_task_push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL CHECK (char_length(endpoint) BETWEEN 1 AND 2048),
  subscription JSONB NOT NULL CHECK (jsonb_typeof(subscription) = 'object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (profile_id, endpoint)
);

CREATE INDEX IF NOT EXISTS family_task_push_subscriptions_profile_idx
  ON public.family_task_push_subscriptions (profile_id);

ALTER TABLE public.family_task_push_subscriptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.family_task_push_subscriptions FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.family_task_push_subscriptions TO service_role;

CREATE OR REPLACE FUNCTION public.next_family_task_alarm_at(
  p_current TIMESTAMPTZ,
  p_repeat_rule TEXT,
  p_time_zone TEXT,
  p_alarm_time TIME
)
RETURNS TIMESTAMPTZ
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_local_date DATE;
  v_candidate TIMESTAMP;
  v_day_of_week INTEGER;
BEGIN
  v_local_date := (p_current AT TIME ZONE p_time_zone)::DATE;
  IF p_repeat_rule = 'weekly' THEN
    v_local_date := v_local_date + 7;
  ELSE
    v_local_date := v_local_date + 1;
    IF p_repeat_rule = 'weekdays' THEN
      WHILE EXTRACT(ISODOW FROM v_local_date) > 5 LOOP
        v_local_date := v_local_date + 1;
      END LOOP;
    ELSIF p_repeat_rule = 'weekends' THEN
      WHILE EXTRACT(ISODOW FROM v_local_date) < 6 LOOP
        v_local_date := v_local_date + 1;
      END LOOP;
    END IF;
  END IF;

  v_candidate := v_local_date + p_alarm_time;
  RETURN v_candidate AT TIME ZONE p_time_zone;
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_due_family_task_alarms(p_limit INTEGER DEFAULT 100)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_alarm public.family_task_alarms%ROWTYPE;
  v_task public.family_tasks%ROWTYPE;
  v_next_alarm_at TIMESTAMPTZ;
  v_next_fire_at TIMESTAMPTZ;
  v_iteration INTEGER;
  v_claimed INTEGER := 0;
BEGIN
  FOR v_alarm IN
    SELECT *
    FROM public.family_task_alarms
    WHERE enabled = TRUE
      AND next_fire_at IS NOT NULL
      AND next_fire_at <= NOW()
    ORDER BY next_fire_at
    LIMIT LEAST(GREATEST(p_limit, 1), 100)
    FOR UPDATE SKIP LOCKED
  LOOP
    SELECT * INTO v_task
    FROM public.family_tasks
    WHERE id = v_alarm.task_id
      AND parent_id = v_alarm.parent_id
      AND child_id = v_alarm.child_id;

    IF NOT FOUND THEN
      UPDATE public.family_task_alarms
      SET enabled = FALSE, next_fire_at = NULL, updated_at = NOW()
      WHERE task_id = v_alarm.task_id;
      CONTINUE;
    END IF;
    IF v_task.status IN ('submitted', 'completed') THEN
      UPDATE public.family_task_alarms
      SET enabled = FALSE, next_fire_at = NULL, updated_at = NOW()
      WHERE task_id = v_alarm.task_id;
      CONTINUE;
    END IF;

    INSERT INTO public.family_task_notifications (
      recipient_id, parent_id, child_id, task_id, category, sound, title, body
    ) VALUES (
      v_alarm.child_id,
      v_alarm.parent_id,
      v_alarm.child_id,
      v_alarm.task_id,
      'alarm',
      v_alarm.sound,
      'Time for your task',
      format('Your task "%s" is ready.', v_task.title)
    );

    IF v_alarm.notify_parent AND v_alarm.parent_id <> v_alarm.child_id THEN
      INSERT INTO public.family_task_notifications (
        recipient_id, parent_id, child_id, task_id, category, sound, title, body
      ) VALUES (
        v_alarm.parent_id,
        v_alarm.parent_id,
        v_alarm.child_id,
        v_alarm.task_id,
        'alarm',
        v_alarm.sound,
        'Learner task reminder',
        format('%s is ready: %s.', COALESCE(
          (SELECT name FROM public.profiles WHERE id = v_alarm.child_id),
          'Your learner'
        ), v_task.title)
      );
    END IF;

    IF v_alarm.repeat_rule = 'none' THEN
      UPDATE public.family_task_alarms
      SET enabled = FALSE,
          next_fire_at = NULL,
          last_fired_at = NOW(),
          updated_at = NOW()
      WHERE task_id = v_alarm.task_id;
    ELSE
      v_next_alarm_at := v_alarm.alarm_at;
      v_iteration := 0;
      LOOP
        v_next_alarm_at := public.next_family_task_alarm_at(
          v_next_alarm_at,
          v_alarm.repeat_rule,
          v_alarm.time_zone,
          v_alarm.alarm_time
        );
        v_next_fire_at := v_next_alarm_at - make_interval(mins => v_alarm.advance_minutes);
        v_iteration := v_iteration + 1;
        EXIT WHEN v_next_fire_at > NOW() OR v_iteration >= 400;
      END LOOP;

      UPDATE public.family_task_alarms
      SET alarm_at = v_next_alarm_at,
          next_fire_at = CASE WHEN v_iteration >= 400 THEN NULL ELSE v_next_fire_at END,
          enabled = v_iteration < 400,
          last_fired_at = NOW(),
          updated_at = NOW()
      WHERE task_id = v_alarm.task_id;
    END IF;

    v_claimed := v_claimed + 1;
  END LOOP;

  RETURN v_claimed;
END;
$$;

REVOKE ALL ON FUNCTION public.next_family_task_alarm_at(TIMESTAMPTZ, TEXT, TEXT, TIME)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_due_family_task_alarms(INTEGER)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_due_family_task_alarms(INTEGER) TO service_role;

CREATE OR REPLACE FUNCTION public.notify_family_task_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_category TEXT;
  v_title TEXT;
  v_body TEXT;
  v_recipient UUID;
  v_other_recipient UUID;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.owner_role = 'child' THEN
      v_category := 'task-assigned';
      v_title := 'A new task is ready';
      v_body := format('Your parent added "%s".', NEW.title);
      v_recipient := NEW.child_id;
    ELSE
      RETURN NEW;
    END IF;
  ELSE
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      IF NEW.status = 'submitted' THEN
        v_category := 'task-submitted';
        v_title := 'A task is ready for review';
        v_body := format('A learner submitted "%s".', NEW.title);
        v_recipient := NEW.parent_id;
      ELSIF NEW.status = 'completed' AND OLD.status = 'submitted' THEN
        v_category := 'task-approved';
        v_title := 'Your task was approved';
        v_body := format('Your parent approved "%s".', NEW.title);
        v_recipient := NEW.child_id;
      ELSIF NEW.status = 'assigned' AND OLD.status = 'submitted' THEN
        v_category := 'task-feedback';
        v_title := 'Your task needs another look';
        v_body := format('Your parent left feedback on "%s".', NEW.title);
        v_recipient := NEW.child_id;
      ELSIF NEW.status = 'in_progress' AND OLD.status = 'assigned' THEN
        v_category := 'task-updated';
        v_title := 'Task started';
        v_body := format('A learner started "%s".', NEW.title);
        v_recipient := NEW.parent_id;
      ELSE
        RETURN NEW;
      END IF;
    ELSIF NEW.title IS DISTINCT FROM OLD.title
      OR NEW.description IS DISTINCT FROM OLD.description
      OR NEW.due_at IS DISTINCT FROM OLD.due_at
      OR NEW.repeat_rule IS DISTINCT FROM OLD.repeat_rule THEN
      v_category := 'task-updated';
      v_title := 'A task was updated';
      v_body := format('Your parent updated "%s".', NEW.title);
      v_recipient := NEW.child_id;
    ELSE
      RETURN NEW;
    END IF;
  END IF;

  INSERT INTO public.family_task_notifications (
    recipient_id, parent_id, child_id, task_id, category, title, body
  ) VALUES (
    v_recipient, NEW.parent_id, NEW.child_id, NEW.id, v_category, v_title, v_body
  );
  IF NEW.owner_role = 'child' THEN
    v_other_recipient := CASE
      WHEN v_recipient = NEW.parent_id THEN NEW.child_id
      ELSE NEW.parent_id
    END;
    IF v_other_recipient <> v_recipient THEN
      INSERT INTO public.family_task_notifications (
        recipient_id, parent_id, child_id, task_id, category, title, body
      ) VALUES (
        v_other_recipient,
        NEW.parent_id,
        NEW.child_id,
        NEW.id,
        'task-updated',
        'Family task updated',
        format('The family task "%s" was updated.', NEW.title)
      );
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS family_tasks_notify_change ON public.family_tasks;
CREATE TRIGGER family_tasks_notify_change
  AFTER INSERT OR UPDATE ON public.family_tasks
  FOR EACH ROW EXECUTE FUNCTION public.notify_family_task_change();

CREATE OR REPLACE FUNCTION public.notify_family_reward_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_recipient UUID;
  v_other_recipient UUID;
  v_category TEXT;
  v_title TEXT;
  v_body TEXT;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_recipient := NEW.parent_id;
    v_category := 'reward-request';
    v_title := 'A learner requested a reward';
    v_body := format('%s requested "%s".', COALESCE(
      (SELECT name FROM public.profiles WHERE id = NEW.child_id),
      'A learner'
    ), NEW.name);
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    v_recipient := NEW.child_id;
    v_category := 'reward-decision';
    v_title := CASE WHEN NEW.status = 'approved' THEN 'Reward approved' ELSE 'Reward declined' END;
    v_body := format('Your parent %s "%s".',
      CASE WHEN NEW.status = 'approved' THEN 'approved' ELSE 'declined' END,
      NEW.name
    );
  ELSE
    RETURN NEW;
  END IF;

  INSERT INTO public.family_task_notifications (
    recipient_id, parent_id, child_id, category, title, body
  ) VALUES (
    v_recipient, NEW.parent_id, NEW.child_id, v_category, v_title, v_body
  );
  v_other_recipient := CASE
    WHEN v_recipient = NEW.parent_id THEN NEW.child_id
    ELSE NEW.parent_id
  END;
  IF v_other_recipient <> v_recipient THEN
    INSERT INTO public.family_task_notifications (
      recipient_id, parent_id, child_id, category, title, body
    ) VALUES (
      v_other_recipient,
      NEW.parent_id,
      NEW.child_id,
      v_category,
      CASE WHEN TG_OP = 'INSERT' THEN 'Reward request sent' ELSE 'Reward decision recorded' END,
      format('Family reward update: "%s".', NEW.name)
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS family_reward_requests_notify_change ON public.family_reward_requests;
CREATE TRIGGER family_reward_requests_notify_change
  AFTER INSERT OR UPDATE ON public.family_reward_requests
  FOR EACH ROW EXECUTE FUNCTION public.notify_family_reward_change();

CREATE OR REPLACE FUNCTION public.notify_family_task_alarm_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_task_title TEXT;
BEGIN
  IF TG_OP = 'UPDATE'
    AND NEW.configuration_updated_at IS NOT DISTINCT FROM OLD.configuration_updated_at THEN
    RETURN NEW;
  END IF;

  SELECT title INTO v_task_title
  FROM public.family_tasks
  WHERE id = NEW.task_id;

  INSERT INTO public.family_task_notifications (
    recipient_id, parent_id, child_id, task_id, category, title, body
  ) VALUES (
    NEW.child_id,
    NEW.parent_id,
    NEW.child_id,
    NEW.task_id,
    'task-updated',
    'Task reminder updated',
    format('The reminder for "%s" was updated.', COALESCE(v_task_title, 'your task'))
  );

  IF NEW.parent_id <> NEW.child_id THEN
    INSERT INTO public.family_task_notifications (
      recipient_id, parent_id, child_id, task_id, category, title, body
    ) VALUES (
      NEW.parent_id,
      NEW.parent_id,
      NEW.child_id,
      NEW.task_id,
      'task-updated',
      'Task reminder updated',
      format('A reminder for "%s" was updated.', COALESCE(v_task_title, 'a learner task'))
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS family_task_alarms_notify_change ON public.family_task_alarms;
CREATE TRIGGER family_task_alarms_notify_change
  AFTER INSERT OR UPDATE ON public.family_task_alarms
  FOR EACH ROW EXECUTE FUNCTION public.notify_family_task_alarm_change();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'family_task_notifications'
  ) THEN
    ALTER PUBLICATION supabase_realtime
      ADD TABLE public.family_task_notifications;
  END IF;
END;
$$;

DO $$
DECLARE
  v_job_id BIGINT;
BEGIN
  FOR v_job_id IN
    SELECT jobid FROM cron.job WHERE jobname = 'family-task-web-push-dispatch'
  LOOP
    PERFORM cron.unschedule(v_job_id);
  END LOOP;

  PERFORM cron.schedule(
    'family-task-web-push-dispatch',
    '* * * * *',
    $job$
      SELECT net.http_post(
        url := 'https://idilewa.com/api/guardian/family-task-dispatch',
        headers := jsonb_build_object(
          'Authorization',
          'Bearer ' || (
            SELECT decrypted_secret
            FROM vault.decrypted_secrets
            WHERE name = 'family-task-dispatch-secret'
            ORDER BY created_at DESC
            LIMIT 1
          ),
          'Content-Type',
          'application/json'
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 10000
      );
    $job$
  );
END;
$$;

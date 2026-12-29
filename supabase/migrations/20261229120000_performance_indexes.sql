-- Performance indexes for the columns the dashboards filter and sort by.
-- These are additive and safe to re-run.

-- Family directory: role = 'parent' ordered by newest first.
CREATE INDEX IF NOT EXISTS profiles_role_created_idx
  ON public.profiles (role, created_at DESC);

-- Tutor directory: listed tutors of either teaching role, ordered by name.
CREATE INDEX IF NOT EXISTS profiles_directory_name_idx
  ON public.profiles (tutor_directory_listed, role, name);

-- Tutor dashboard and lesson lists: meetings per tutor ordered by start time.
CREATE INDEX IF NOT EXISTS educator_zoom_meetings_educator_start_idx
  ON public.educator_zoom_meetings (educator_id, start_at DESC);

-- Child and parent dashboards: meetings per learner ordered by start time.
CREATE INDEX IF NOT EXISTS educator_zoom_meetings_child_start_idx
  ON public.educator_zoom_meetings (child_id, start_at DESC);

-- Availability and expiry sweeps over reserved sessions.
CREATE INDEX IF NOT EXISTS zoom_sessions_status_start_idx
  ON public.zoom_sessions (status, start_at);

-- Booking lists: status-filtered lists for a learner or an educator.
CREATE INDEX IF NOT EXISTS lesson_bookings_learner_status_starts_idx
  ON public.lesson_bookings (learner_id, status, starts_at DESC);
CREATE INDEX IF NOT EXISTS lesson_bookings_educator_status_starts_idx
  ON public.lesson_bookings (educator_id, status, starts_at DESC);

-- Parent task board: status-filtered tasks ordered by creation.
CREATE INDEX IF NOT EXISTS family_tasks_parent_status_created_idx
  ON public.family_tasks (parent_id, status, created_at DESC);

-- Two-party message threads.
CREATE INDEX IF NOT EXISTS tutor_messages_pair_created_idx
  ON public.tutor_messages (learner_id, educator_id, created_at DESC);

-- Conversation lists ordered by creation.
CREATE INDEX IF NOT EXISTS ai_conversations_user_created_idx
  ON public.ai_conversations (user_id, created_at DESC);

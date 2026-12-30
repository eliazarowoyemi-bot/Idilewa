-- Add the replay guard to an activity_events table created by the Phase 1
-- foundation migration. IF NOT EXISTS keeps this safe for databases where the
-- foundation migration already includes the column.
ALTER TABLE public.activity_events
  ADD COLUMN IF NOT EXISTS dedupe_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS activity_events_dedupe_key_idx
  ON public.activity_events (dedupe_key)
  WHERE dedupe_key IS NOT NULL;

-- Child profiles created from the family dashboard are active immediately.
-- The emailed consent link and the pending_consent state are retired, so any
-- profile still parked behind a consent email becomes usable now.

UPDATE public.children
SET status = 'active',
    updated_at = NOW()
WHERE status = 'pending_consent';

ALTER TABLE public.children
  ALTER COLUMN status SET DEFAULT 'active';

COMMENT ON TABLE public.parent_consents IS
  'Legacy child-profile consent records, kept for audit only. New profiles are active from creation, so no rows are written here.';

COMMENT ON FUNCTION public.confirm_child_parental_consent(TEXT) IS
  'Retired with the child-profile consent gate. Kept so an old consent link cannot raise an error mid-rollout.';

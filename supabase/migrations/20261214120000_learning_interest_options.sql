-- Widen the learning-interest choices on a child profile.
-- Songs is no longer offered in the form. The value stays allowed so older
-- profiles keep their saved data.

DO $$
DECLARE
  existing_constraint RECORD;
BEGIN
  FOR existing_constraint IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.children'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%learning_interests%'
  LOOP
    EXECUTE format('ALTER TABLE public.children DROP CONSTRAINT %I', existing_constraint.conname);
  END LOOP;
END;
$$;

ALTER TABLE public.children
  DROP CONSTRAINT IF EXISTS children_learning_interests_check_v2;

ALTER TABLE public.children
  ADD CONSTRAINT children_learning_interests_check_v2
  CHECK (learning_interests <@ ARRAY[
    'stories', 'games', 'arts_crafts', 'proverbs', 'oriki', 'voices', 'coding', 'songs'
  ]::TEXT[]);

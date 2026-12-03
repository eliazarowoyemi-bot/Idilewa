DROP POLICY IF EXISTS "Parents can read their own parent profile avatar" ON storage.objects;
CREATE POLICY "Parents can read their own parent profile avatar"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'tutor-profile-media'
    AND (storage.foldername(name))[1] = auth.uid()::TEXT
    AND (storage.foldername(name))[2] = 'avatar'
    AND EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = auth.uid() AND profiles.role = 'parent'
    )
  );

DROP POLICY IF EXISTS "Parents can upload their own profile avatar" ON storage.objects;
CREATE POLICY "Parents can upload their own profile avatar"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'tutor-profile-media'
    AND (storage.foldername(name))[1] = auth.uid()::TEXT
    AND (storage.foldername(name))[2] = 'avatar'
    AND EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = auth.uid() AND profiles.role = 'parent'
    )
  );

DROP POLICY IF EXISTS "Parents can remove their own profile avatar" ON storage.objects;
CREATE POLICY "Parents can remove their own profile avatar"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'tutor-profile-media'
    AND (storage.foldername(name))[1] = auth.uid()::TEXT
    AND (storage.foldername(name))[2] = 'avatar'
    AND EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = auth.uid() AND profiles.role = 'parent'
    )
  );

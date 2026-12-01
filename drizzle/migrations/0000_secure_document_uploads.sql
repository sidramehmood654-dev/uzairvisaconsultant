DROP POLICY IF EXISTS "Users insert own documents" ON public.documents;
DROP POLICY IF EXISTS "Users upload to own folder" ON storage.objects;
DROP POLICY IF EXISTS "Users update own files" ON storage.objects;
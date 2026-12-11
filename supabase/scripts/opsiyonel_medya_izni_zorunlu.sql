-- ADIM ADIM · (İsteğe bağlı) Velinin fotoğraf/video açık rızası olmayan çocuk için personelin dosya yüklemesini SUNUCUDA engelle
-- Uygulama ekranda zaten uyarır ve yüklemeyi kapatır; bu betik aynı kuralı veritabanında da zorunlu kılar.
-- Ne zaman: Velilerin büyük kısmı rıza adımını tamamladıktan sonra. Önkoşul: 008_kvkk_consents_requests.sql

drop policy if exists media_insert on public.media;
create policy media_insert on public.media for insert to authenticated
  with check (
    sender_id = auth.uid()
    and public.can_see_student(student_id)
    and (public.my_role() = 'parent' or public.media_consent_ok(student_id))
  );

drop policy if exists media_files_write on storage.objects;
create policy media_files_write on storage.objects for insert to authenticated
  with check (
    bucket_id = 'media'
    and public.can_see_student(((storage.foldername(name))[1])::uuid)
    and (public.my_role() = 'parent' or public.media_consent_ok(((storage.foldername(name))[1])::uuid))
  );

-- ---------- GERİ ALMA ----------
-- drop policy if exists media_insert on public.media;
-- create policy media_insert on public.media for insert to authenticated
--   with check (sender_id = auth.uid() and public.can_see_student(student_id));
-- drop policy if exists media_files_write on storage.objects;
-- create policy media_files_write on storage.objects for insert to authenticated
--   with check (bucket_id = 'media' and public.can_see_student(((storage.foldername(name))[1])::uuid));

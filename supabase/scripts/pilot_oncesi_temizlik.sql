-- ADIM ADIM · Pilot öncesi test verisini temizleme
-- DİKKAT: Bu betik TÜM öğrenci, seans, mesaj, randevu vb. kayıtları SİLER. Gerçek veri girmeden önce bir kez çalıştırın.
-- Geri alınamaz. Çalıştırmadan önce Supabase > Database > Backups bölümünden yedek aldığınızdan emin olun (Pro planda).

-- ADIM 1: Önce kimleri tuttuğunuzu görün (hiçbir şey silmez)
-- select id, role, name, email from public.profiles order by role, name;

-- ADIM 2: Aşağıdaki listeye SAKLAMAK istediğiniz hesapların e-postalarını yazın (yönetici hesabınız vb.), sonra tümünü çalıştırın.
do $$
declare keep text[] := array['mudur@rehab.com'];   -- <-- BURAYI DÜZENLEYİN: saklanacak e-postalar
begin
  delete from public.push_log;
  delete from public.push_subscriptions;
  delete from public.data_requests;
  delete from public.consent_records;
  delete from public.bug_reports;
  delete from public.direct_messages;
  delete from public.messages;
  delete from public.media;
  delete from public.sessions;
  delete from public.appointments;
  delete from public.guidance_notes;
  delete from public.student_profiles;
  delete from public.assessments;
  delete from public.student_teachers;
  delete from public.students;
  delete from public.announcements;
  delete from public.audit_log;
  delete from public.profiles where email <> all (keep);
  delete from auth.users where email <> all (keep);
end $$;

-- ADIM 3: Fotoğraf/videolar: Supabase > Storage > media kovası > hepsini seçip silin
-- (Storage dosyaları SQL ile silinemez, panelden silinir.)

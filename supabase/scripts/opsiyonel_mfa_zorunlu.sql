-- ADIM ADIM · (İsteğe bağlı) Yönetici ve rehber için 2 adımlı doğrulamayı SUNUCUDA zorunlu kıl
-- UYARI: Önce yönetici ve rehber hesaplarının HEPSİ Profil > "İki adımlı doğrulama"dan kurulum yapmış olmalı.
--        Kurulum yapmamış bir yönetici/rehber bu betikten sonra HİÇBİR veriyi göremez.
-- "restrictive" politika mevcut politikalara EK koşul getirir; yönetici/rehber oturumu aal2 değilse satır vermez.

do $$
declare t text;
begin
  foreach t in array array['profiles','students','student_teachers','sessions','messages','media','appointments','guidance_notes',
                           'student_profiles','assessments','announcements','audit_log','direct_messages','consent_records','data_requests','bug_reports']
  loop
    execute format('drop policy if exists mfa_required on public.%I', t);
    execute format($f$create policy mfa_required on public.%I as restrictive for all to authenticated
      using (coalesce(public.my_role(), '') not in ('admin','counselor') or (auth.jwt() ->> 'aal') = 'aal2')
      with check (coalesce(public.my_role(), '') not in ('admin','counselor') or (auth.jwt() ->> 'aal') = 'aal2')$f$, t);
  end loop;
end $$;

drop policy if exists mfa_required_media_files on storage.objects;
create policy mfa_required_media_files on storage.objects as restrictive for all to authenticated
  using (bucket_id <> 'media' or coalesce(public.my_role(), '') not in ('admin','counselor') or (auth.jwt() ->> 'aal') = 'aal2')
  with check (bucket_id <> 'media' or coalesce(public.my_role(), '') not in ('admin','counselor') or (auth.jwt() ->> 'aal') = 'aal2');

-- ---------- GERİ ALMA ----------
-- do $$ declare t text; begin
--   foreach t in array array['profiles','students','student_teachers','sessions','messages','media','appointments','guidance_notes','student_profiles','assessments','announcements','audit_log','direct_messages','consent_records','data_requests','bug_reports']
--   loop execute format('drop policy if exists mfa_required on public.%I', t); end loop;
-- end $$;
-- drop policy if exists mfa_required_media_files on storage.objects;

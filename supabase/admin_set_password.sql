-- ADIM ADIM · Yönetici şifre sıfırlama (bir kez çalıştırılır)
-- Supabase → SQL Editor → New query → bu dosyanın tamamını yapıştır → Run.
--
-- Ne yapar: Sadece "admin" rolündeki kullanıcı, başkasının giriş şifresini değiştirebilir.
-- Uygulamada: Yönetim → ilgili kişi → 🔑 Şifre.
-- Güvenlik: Fonksiyon SECURITY DEFINER'dır ama içeride çağıranın admin olduğunu kontrol eder;
--           anonim (giriş yapmamış) kullanıcılar çalıştıramaz.
-- Önce deneme hesabında dene (örn. test bir veli), sonra gerçek kullanıcılarda kullan.

create or replace function public.admin_set_password(target uuid, new_password text)
returns void
language plpgsql
security definer
set search_path = public, extensions, auth
as $$
begin
  if not exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin' and coalesce(archived, false) = false
  ) then
    raise exception 'Bu işlem için yönetici yetkisi gerekir.' using errcode = '42501';
  end if;

  if new_password is null or length(new_password) < 6 then
    raise exception 'Şifre en az 6 karakter olmalı.';
  end if;

  update auth.users
     set encrypted_password = extensions.crypt(new_password, extensions.gen_salt('bf')),
         updated_at = now()
   where id = target;

  if not found then
    raise exception 'Kullanıcı bulunamadı.';
  end if;

  -- Eski oturumları kapat (şifresi sıfırlanan kişi yeni şifreyle yeniden girer).
  begin
    delete from auth.sessions where user_id = target;
  exception when others then
    null;
  end;
end;
$$;

revoke all on function public.admin_set_password(uuid, text) from public, anon;
grant execute on function public.admin_set_password(uuid, text) to authenticated;

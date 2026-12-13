-- ADIM ADIM · Veli seans onayı (2. adım): iptal sebebi + 2 saat kilidi + sunucu tarafı kurallar
-- Supabase > SQL Editor > tümünü çalıştır. Tekrar çalıştırmak zararsızdır. (011 çalıştırılmış olmalı.)
--
-- Kurallar (veli için, sunucuda zorlanır):
--   * "Gelemeyeceğiz" (not_coming) için sebep zorunlu: illness | transport | personal | other (+ opsiyonel not, en çok 300 karakter)
--   * Seansa 2 saatten az kaldıysa veli "Gelemeyeceğiz" diyemez / sebebini değiştiremez (kurumu aramalı).
--     "Geleceğiz" ise seans saatine kadar her zaman verilebilir.
--   * Seans saati geçtikten sonra veli cevabı değiştiremez.
--   * Veli cevabı boşa çekemez; "Geleceğiz" derse sebep/not temizlenir; responded_at sunucuda yazılır.
--   * Saat dilimi: Europe/Istanbul (appt_date + appt_time).

alter table public.appointments add column if not exists cancel_reason text;
alter table public.appointments add column if not exists cancel_note text;

alter table public.appointments drop constraint if exists appt_cancel_reason_values;
alter table public.appointments add constraint appt_cancel_reason_values
  check (cancel_reason is null or cancel_reason in ('illness','transport','personal','other'));
alter table public.appointments drop constraint if exists appt_cancel_note_len;
alter table public.appointments add constraint appt_cancel_note_len
  check (cancel_note is null or length(cancel_note) <= 300);

-- 011'den kalan, sebepsiz "gelemeyeceğiz" kayıtları: sebep zorunluluğu eklenmeden önce "diğer" yapılır
-- (aksi halde o satırlara dokunan her güncelleme kısıtlamaya takılırdı).
update public.appointments set cancel_reason = 'other' where parent_response = 'not_coming' and cancel_reason is null;

alter table public.appointments drop constraint if exists appt_not_coming_needs_reason;
alter table public.appointments add constraint appt_not_coming_needs_reason
  check (parent_response is distinct from 'not_coming' or cancel_reason is not null);

-- Takvim / Teyitsiz filtresi / aylık iptal sayımı için
create index if not exists appointments_date_status_idx on public.appointments (appt_date, status);

create or replace function public.restrict_appt_update() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  start_ts timestamptz;
  response_changed boolean;
begin
  if public.my_role() = 'teacher' and (to_jsonb(new) - 'status' - 'note') is distinct from (to_jsonb(old) - 'status' - 'note') then
    raise exception 'Öğretmen yalnızca devam durumunu değiştirebilir.';
  end if;

  if public.my_role() = 'parent' then
    if (to_jsonb(new) - 'parent_response' - 'responded_at' - 'cancel_reason' - 'cancel_note' - 'updated_at')
       is distinct from (to_jsonb(old) - 'parent_response' - 'responded_at' - 'cancel_reason' - 'cancel_note' - 'updated_at') then
      raise exception 'Veli yalnızca randevu cevabını değiştirebilir.';
    end if;
    if old.status <> 'planned' then
      raise exception 'Tamamlanmış veya iptal edilmiş randevuya cevap verilemez.';
    end if;

    response_changed := (new.parent_response, new.cancel_reason, new.cancel_note)
      is distinct from (old.parent_response, old.cancel_reason, old.cancel_note);

    if response_changed then
      start_ts := (new.appt_date + new.appt_time::time) at time zone 'Europe/Istanbul';

      if new.parent_response is null then
        raise exception 'Cevap geri alınamaz; lütfen Geleceğiz veya Gelemeyeceğiz seçin.';
      end if;
      if now() >= start_ts then
        raise exception 'Randevu saati geçti; cevap değiştirilemez.';
      end if;

      if new.parent_response = 'not_coming' then
        if start_ts - now() < interval '2 hours' then
          raise exception 'Seansa 2 saatten az kaldı; uygulamadan iptal edilemez. Lütfen kurumu arayın.';
        end if;
        if new.cancel_reason is null then
          raise exception 'Gelemeyeceğiniz için bir sebep seçin.';
        end if;
      else
        -- "Geleceğiz": sebep ve not temizlenir
        new.cancel_reason := null;
        new.cancel_note := null;
      end if;

      -- Zamanı istemciye bırakmayız
      new.responded_at := now();
    end if;
  end if;
  return new;
end $$;

-- Trigger 001'de "appointments_restrict" adıyla zaten kurulu (BEFORE UPDATE); fonksiyon yerinde değiştirildi.
-- Emin olmak için (zararsız) yeniden kuruyoruz:
drop trigger if exists appointments_restrict on public.appointments;
create trigger appointments_restrict before update on public.appointments
  for each row execute function public.restrict_appt_update();

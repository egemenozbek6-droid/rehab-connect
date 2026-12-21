-- Veli randevuya en geç 24 saat kala cevap verir; sebep sorulmaz. SQL Editor'de bir kez çalıştırın.
alter table public.appointments drop constraint if exists appt_not_coming_needs_reason;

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
      if now() > start_ts - interval '24 hours' then
        raise exception 'Cevap süresi doldu (seansa 24 saatten az kaldı).';
      end if;
      new.cancel_reason := null;
      new.cancel_note := null;
      new.responded_at := now();
    end if;
  end if;
  return new;
end $$;

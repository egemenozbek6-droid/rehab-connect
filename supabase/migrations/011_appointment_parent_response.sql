-- ADIM ADIM · Randevuya veli cevabı ("geleceğiz / gelemeyeceğiz")
-- Supabase > SQL Editor > tümünü çalıştır. Tekrar çalıştırmak zararsızdır. (003b çalıştırılmış olmalı.)
alter table public.appointments add column if not exists parent_response text check (parent_response in ('coming','not_coming'));
alter table public.appointments add column if not exists responded_at timestamptz;

-- Veli yalnızca KENDİ çocuğunun randevusunda, yalnızca cevap alanlarını değiştirebilir (tetikleyici kısıtlar).
drop policy if exists appt_parent_update on public.appointments;
create policy appt_parent_update on public.appointments for update to authenticated
  using (public.my_role() = 'parent' and public.is_parent_of(student_id))
  with check (public.my_role() = 'parent' and public.is_parent_of(student_id));

create or replace function public.restrict_appt_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.my_role() = 'teacher' and (to_jsonb(new) - 'status' - 'note') is distinct from (to_jsonb(old) - 'status' - 'note') then
    raise exception 'Öğretmen yalnızca devam durumunu değiştirebilir.';
  end if;
  if public.my_role() = 'parent' then
    if (to_jsonb(new) - 'parent_response' - 'responded_at' - 'updated_at') is distinct from (to_jsonb(old) - 'parent_response' - 'responded_at' - 'updated_at') then
      raise exception 'Veli yalnızca randevu cevabını değiştirebilir.';
    end if;
    if old.status <> 'planned' then
      raise exception 'Tamamlanmış veya iptal edilmiş randevuya cevap verilemez.';
    end if;
  end if;
  return new;
end $$;

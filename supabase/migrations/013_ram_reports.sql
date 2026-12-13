-- ADIM ADIM · PR 2 — RAM raporu süre takibi + randevu yeniden planlamada cevap sıfırlama
-- Supabase > SQL Editor > tümünü yapıştır > Run. Tekrar çalıştırmak zararsızdır.
-- Ön koşul: 003b (touch_updated_at), 011 ve 012 çalıştırılmış olmalı.
--
-- 1) student_ram_reports: öğrenci başına tek (güncel) RAM raporu.
--    Zorunlu olan TEK alan end_date'tir; start_date, modules ve note opsiyoneldir
--    (sekreterya ilk kurulumda yalnızca bitiş tarihlerini girebilsin).
--    Okuma/yazma: yalnızca müdür ve rehber. (Öğretmen ve veli doğrudan okuyamaz;
--    veli yalnızca isimsiz genel hatırlatma push'u alır.)
-- 2) Randevunun tarihi veya saati değişirse eski veli cevabı otomatik sıfırlanır
--    (parent_response, responded_at, cancel_reason, cancel_note).

create table if not exists public.student_ram_reports (
  student_id uuid primary key references public.students(id) on delete cascade,
  start_date date,
  end_date   date not null,
  modules    text[] not null default '{}',
  note       text,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ram_dates_order check (start_date is null or start_date <= end_date),
  constraint ram_note_len check (note is null or length(note) <= 300),
  constraint ram_modules_count check (cardinality(modules) <= 30)
);
create index if not exists ram_reports_end_idx on public.student_ram_reports (end_date);
create index if not exists ram_reports_updated_idx on public.student_ram_reports (updated_at);

drop trigger if exists zz_touch_updated_at on public.student_ram_reports;
create trigger zz_touch_updated_at before update on public.student_ram_reports
  for each row execute function public.touch_updated_at();

alter table public.student_ram_reports enable row level security;
drop policy if exists ram_select on public.student_ram_reports;
create policy ram_select on public.student_ram_reports for select to authenticated
  using (coalesce(public.my_role() in ('admin','counselor'), false));
drop policy if exists ram_insert on public.student_ram_reports;
create policy ram_insert on public.student_ram_reports for insert to authenticated
  with check (coalesce(public.my_role() in ('admin','counselor'), false));
drop policy if exists ram_update on public.student_ram_reports;
create policy ram_update on public.student_ram_reports for update to authenticated
  using (coalesce(public.my_role() in ('admin','counselor'), false))
  with check (coalesce(public.my_role() in ('admin','counselor'), false));
drop policy if exists ram_delete on public.student_ram_reports;
create policy ram_delete on public.student_ram_reports for delete to authenticated
  using (coalesce(public.my_role() in ('admin','counselor'), false));

grant select, insert, update, delete on public.student_ram_reports to authenticated;
grant all on public.student_ram_reports to service_role;

-- 2) Yeniden planlama: tarih/saat değişince veli cevabı sıfırlanır.
--    Ad "zz_" ile başlar: 012'deki appointments_restrict tetikleyicisinden SONRA çalışır
--    (veli tarih/saat değiştiremez; kısıt önce denetlenir).
create or replace function public.reset_appt_response_on_move() returns trigger
language plpgsql as $$
begin
  if new.appt_date is distinct from old.appt_date or new.appt_time is distinct from old.appt_time then
    new.parent_response := null;
    new.responded_at    := null;
    new.cancel_reason   := null;
    new.cancel_note     := null;
  end if;
  return new;
end $$;

drop trigger if exists appointments_zz_reset_on_move on public.appointments;
create trigger appointments_zz_reset_on_move before update on public.appointments
  for each row execute function public.reset_appt_response_on_move();

-- ADIM ADIM · Sorun/istek: "Çözüldü" ve "Notu kaydet" düzeltmesi
-- Belirti: durum/not güncellenemiyor. Neden: tablo 007'nin eski bir sürümüyle oluşturulmuşsa updated_at / admin_note
-- sütunları yoktur, ama güncelleme tetikleyicisi updated_at yazmaya çalışır ve hata verir.
-- Supabase > SQL Editor > tümünü çalıştır. Tekrar çalıştırmak zararsızdır.
alter table public.bug_reports add column if not exists updated_at timestamptz not null default now();
alter table public.bug_reports add column if not exists admin_note text not null default '';
alter table public.bug_reports add column if not exists status text not null default 'open';
grant select, insert, update on public.bug_reports to authenticated;

create or replace function public.bug_reports_touch() returns trigger
language plpgsql security definer set search_path = public as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists bug_reports_touch on public.bug_reports;
create trigger bug_reports_touch before update on public.bug_reports
  for each row execute function public.bug_reports_touch();

drop policy if exists bug_reports_update on public.bug_reports;
create policy bug_reports_update on public.bug_reports for update to authenticated
  using (public.my_role() = 'admin') with check (public.my_role() = 'admin');

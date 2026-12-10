-- ADIM ADIM · Sorun / istek bildirimleri
-- Supabase > SQL Editor > bu dosyanın tamamını yapıştır > Run. Tekrar çalıştırmak zararsızdır.
-- Kurallar:
--   • Yönetici dışındaki roller (veli, öğretmen, rehber) bildirim gönderebilir.
--   • Yöneticiler tüm bildirimleri okur / durum günceller; kimlik istemci tarafında gizlenebilir.
--   • Yönetici bildirim gönderemez (INSERT politikası engeller).

create table if not exists public.bug_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id),
  reporter_name text not null default '',
  reporter_role text not null default '',
  category text not null default 'istek'
    check (category in ('istek','genel','giris','mesaj','seans','takvim','diger')),
  screen_name text not null default '',
  description text not null check (length(trim(description)) between 1 and 4000),
  status text not null default 'open' check (status in ('open','resolved')),
  admin_note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists bug_reports_status_idx on public.bug_reports (status, created_at desc);
create index if not exists bug_reports_created_idx on public.bug_reports (created_at desc);

alter table public.bug_reports enable row level security;

-- Okuma: yalnızca yönetici
drop policy if exists bug_reports_select on public.bug_reports;
create policy bug_reports_select on public.bug_reports for select to authenticated
  using (public.my_role() = 'admin');

-- Yazma: yönetici dışındaki aktif kullanıcı, kendi adına
drop policy if exists bug_reports_insert on public.bug_reports;
create policy bug_reports_insert on public.bug_reports for insert to authenticated
  with check (
    reporter_id = auth.uid()
    and public.my_role() in ('parent','teacher','counselor')
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and not p.archived
    )
  );

-- Güncelleme: yalnızca yönetici (durum / not)
drop policy if exists bug_reports_update on public.bug_reports;
create policy bug_reports_update on public.bug_reports for update to authenticated
  using (public.my_role() = 'admin')
  with check (public.my_role() = 'admin');

-- updated_at otomatik
create or replace function public.bug_reports_touch() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists bug_reports_touch on public.bug_reports;
create trigger bug_reports_touch before update on public.bug_reports
  for each row execute function public.bug_reports_touch();

-- Mevcut kurulumlarda 'istek' kategorisini aç (yeniden çalıştırılabilir)
do $$
begin
  alter table public.bug_reports drop constraint if exists bug_reports_category_check;
  alter table public.bug_reports
    add constraint bug_reports_category_check
    check (category in ('istek','genel','giris','mesaj','seans','takvim','diger'));
exception when others then
  null;
end $$;

-- Yetki: authenticated rolüne tablo erişimi (RLS yine filtreler)
grant select, insert, update on public.bug_reports to authenticated;

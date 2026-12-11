-- ADIM ADIM · Anlık bildirimler (Web Push) için tablolar
-- Supabase > SQL Editor > bu dosyanın tamamını yapıştır > Run. Tekrar çalıştırmak zararsızdır.
-- Bildirimi gönderen kısım Edge Function'dır (supabase/functions/push-notify); kurulum README'de.

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text not null default '',
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index if not exists push_subs_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
drop policy if exists push_subs_select on public.push_subscriptions;
create policy push_subs_select on public.push_subscriptions for select to authenticated using (user_id = auth.uid());
drop policy if exists push_subs_insert on public.push_subscriptions;
create policy push_subs_insert on public.push_subscriptions for insert to authenticated with check (user_id = auth.uid());
drop policy if exists push_subs_update on public.push_subscriptions;
create policy push_subs_update on public.push_subscriptions for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists push_subs_delete on public.push_subscriptions;
create policy push_subs_delete on public.push_subscriptions for delete to authenticated using (user_id = auth.uid());

-- Aynı hatırlatmanın iki kez gitmemesi için kayıt (yalnızca Edge Function erişir)
create table if not exists public.push_log (
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null,
  ref text not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, kind, ref)
);
alter table public.push_log enable row level security;

grant select, insert, update, delete on public.push_subscriptions to authenticated;
grant all on public.push_subscriptions, public.push_log to service_role;

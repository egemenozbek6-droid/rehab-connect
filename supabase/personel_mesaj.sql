-- ADIM ADIM · Personel arası özel mesajlaşma (rehber / öğretmen / yönetici)
-- Supabase > SQL Editor > bu dosyanın tamamını yapıştır > Run. Tekrar çalıştırmak zararsızdır.
-- Kural: bir yazışmayı YALNIZCA yazan ve yazılan kişi görür. Başka hiçbir kullanıcı (müdür dahil) göremez.

create table if not exists public.direct_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id),
  recipient_id uuid not null references public.profiles(id),
  sender_name text not null,
  body text not null check (length(body) between 1 and 4000),
  read_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (sender_id <> recipient_id)
);
create index if not exists dm_sender_idx    on public.direct_messages (sender_id, created_at desc);
create index if not exists dm_recipient_idx on public.direct_messages (recipient_id, created_at desc);
create index if not exists dm_updated_idx   on public.direct_messages (updated_at);

alter table public.direct_messages enable row level security;

-- Görme: yalnızca iki taraf (ve ikisi de personel rolünde)
drop policy if exists dm_select on public.direct_messages;
create policy dm_select on public.direct_messages for select to authenticated
  using ((sender_id = auth.uid() or recipient_id = auth.uid()) and public.my_role() in ('admin','teacher','counselor'));

-- Yazma: kendi adına, personele ve aktif bir personel hesabına
drop policy if exists dm_insert on public.direct_messages;
create policy dm_insert on public.direct_messages for insert to authenticated
  with check (
    sender_id = auth.uid()
    and public.my_role() in ('admin','teacher','counselor')
    and exists (select 1 from public.profiles p where p.id = recipient_id and p.role in ('admin','teacher','counselor') and not p.archived)
  );

-- Okundu bilgisini yalnızca alıcı işaretler
drop policy if exists dm_update on public.direct_messages;
create policy dm_update on public.direct_messages for update to authenticated
  using (recipient_id = auth.uid()) with check (recipient_id = auth.uid());

-- Güncellemede yalnızca okundu bilgisi değişebilir
create or replace function public.dm_update_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if (to_jsonb(new) - 'read_at' - 'updated_at' - 'created_at') is distinct from (to_jsonb(old) - 'read_at' - 'updated_at' - 'created_at')
     or date_trunc('milliseconds', new.created_at) is distinct from date_trunc('milliseconds', old.created_at) then
    raise exception 'Mesaj içeriği değiştirilemez.' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists dm_guard on public.direct_messages;
create trigger dm_guard before update on public.direct_messages for each row execute function public.dm_update_guard();
drop trigger if exists zz_touch_updated_at on public.direct_messages;
create trigger zz_touch_updated_at before update on public.direct_messages for each row execute function public.touch_updated_at();

grant select, insert, update on public.direct_messages to authenticated;

-- Öğretmenler diğer personelin adını/unvanını görebilsin (alıcı seçmek ve gelen mesajda ad göstermek için)
create or replace function public.related_profile(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select pid = auth.uid()
    or coalesce(public.my_role() in ('admin','counselor'), false)
    or (public.my_role() = 'teacher' and exists (select 1 from public.profiles p where p.id = pid and p.role in ('admin','counselor','teacher') and not p.archived))
    or exists (
      select 1 from public.students s
      left join public.student_teachers st on st.student_id = s.id
      where not s.archived and public.can_see_student(s.id) and (s.parent_id = pid or st.teacher_id = pid)
    )
$$;

-- Tek istekli yenileme fonksiyonuna yeni tabloyu ekle
create or replace function public.changes_since(since jsonb)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  t text;
  col text;
  cur timestamptz;
  rws jsonb;
  mx timestamptz;
  result jsonb := '{}'::jsonb;
begin
  foreach t in array array['sessions','messages','media','guidance_notes','appointments','announcements','audit_log','direct_messages']
  loop
    col := case when t = 'audit_log' then 'at' else 'updated_at' end;
    cur := coalesce(nullif(since ->> t, '')::timestamptz, 'epoch'::timestamptz);
    execute format(
      'select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb), max(x.%1$I) from (select * from public.%2$I where %1$I >= $1 order by %1$I limit 1000) x',
      col, t)
      into rws, mx using cur;
    result := result || jsonb_build_object(t, jsonb_build_object(
      'rows', rws,
      'cursor', coalesce(mx, cur)::text,
      'more', jsonb_array_length(rws) >= 1000));
  end loop;
  return result;
end;
$$;
revoke all on function public.changes_since(jsonb) from public, anon;
grant execute on function public.changes_since(jsonb) to authenticated;

-- ADIM ADIM · Tek istekli yenileme + son 90 gün yüklemesi için sunucu tarafı
-- Supabase > SQL Editor > bu dosyanın tamamını yapıştır > Run. Tekrar çalıştırmak zararsızdır.
-- Çalıştırılmazsa uygulama bozulmaz: otomatik olarak 7 ayrı istek yöntemine döner.

-- 1) Tek çağrıda değişen satırlar. SECURITY INVOKER: çağıranın RLS yetkileri aynen geçerlidir
--    (veli yalnızca kendi çocuğunun, öğretmen yalnızca kendi öğrencisinin değişikliklerini alır).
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
  foreach t in array array['sessions','messages','media','guidance_notes','appointments','announcements','audit_log']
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

-- 2) "Son 90 gün" sorgularını hızlandıran indeksler
create index if not exists sessions_created_idx     on public.sessions (created_at desc);
create index if not exists messages_created_idx     on public.messages (created_at desc);
create index if not exists media_created_idx        on public.media (created_at desc);
create index if not exists appointments_date_idx    on public.appointments (appt_date);

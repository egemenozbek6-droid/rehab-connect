-- ADIM ADIM · Anlık bildirim tetikleyicileri + hatırlatma zamanlayıcısı
-- ÖNCE: 009_push_notifications.sql çalıştırılmış ve Edge Function (push-notify) dağıtılmış olmalı (README → "Bildirimler").
-- SONRA: PROJE_REF ve GIZLI_ANAHTAR yer tutucularını değiştirip SQL Editor'de çalıştırın.
--   PROJE_REF     → Supabase proje kimliği ("xxxx.supabase.co" içindeki xxxx)
--   GIZLI_ANAHTAR → uzun rastgele metin; Edge Function'daki PUSH_WEBHOOK_SECRET ile AYNI olmalı
-- Bu dosya gizli anahtar içerdiği için doldurduktan sonra git'e YÜKLEMEYİN.
-- Ön koşul: Database > Webhooks > "Enable Webhooks"; Database > Extensions > pg_cron ve pg_net açık.

do $$
declare
  fn_url text := 'https://PROJE_REF.supabase.co/functions/v1/push-notify';
  hdrs   text := '{"Content-Type":"application/json","x-webhook-secret":"GIZLI_ANAHTAR"}';
  t record;
begin
  for t in select * from (values
    ('push_n_messages',      'messages',        'insert'),
    ('push_n_sessions',      'sessions',        'insert'),
    ('push_n_appt_insert',   'appointments',    'insert'),
    ('push_n_appt_update',   'appointments',    'update'),
    ('push_n_announcements', 'announcements',   'insert'),
    ('push_n_dm',            'direct_messages', 'insert')
  ) as v(trg, tbl, ev)
  loop
    execute format('drop trigger if exists %I on public.%I', t.trg, t.tbl);
    execute format(
      'create trigger %I after %s on public.%I for each row execute function supabase_functions.http_request(%L, %L, %L, %L, %L)',
      t.trg, t.ev, t.tbl, fn_url, 'POST', hdrs, '{}', '5000');
  end loop;
end $$;

-- Hatırlatmalar (randevu, ev çalışması, haftalık özet) — her 15 dakikada bir
select cron.unschedule('push-reminders') where exists (select 1 from cron.job where jobname = 'push-reminders');
select cron.schedule(
  'push-reminders', '*/15 * * * *',
  $$ select net.http_post(
       url := 'https://PROJE_REF.supabase.co/functions/v1/push-notify?mode=reminders',
       headers := '{"Content-Type":"application/json","x-webhook-secret":"GIZLI_ANAHTAR"}'::jsonb,
       body := '{}'::jsonb,
       timeout_milliseconds := 20000
     ) $$
);

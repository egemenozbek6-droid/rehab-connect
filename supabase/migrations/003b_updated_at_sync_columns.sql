-- ADIM ADIM · Eşzamanlama sütunları (updated_at) — 004 ve 006'dan ÖNCE çalışmalıdır
-- Neden: 004 (changes_since) ve 006 (direct_messages) bu sütunlara ve touch_updated_at() fonksiyonuna dayanır,
--        ama 001 bunları oluşturmaz. Sıfırdan kurulumda bu dosya olmadan 006 hata verir.
-- Mevcut (zaten çalışan) bir veritabanında çalıştırmak güvenlidir: her adım "varsa atla" biçimindedir.

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['sessions','messages','media','guidance_notes','appointments','announcements']
  loop
    execute format('alter table public.%I add column if not exists updated_at timestamptz not null default now()', t);
    execute format('create index if not exists %I on public.%I (updated_at)', t || '_updated_idx', t);
    -- "zz_" öneki: diğer BEFORE UPDATE kısıtlama tetikleyicilerinden SONRA çalışsın
    execute format('drop trigger if exists zz_touch_updated_at on public.%I', t);
    execute format('create trigger zz_touch_updated_at before update on public.%I for each row execute function public.touch_updated_at()', t);
  end loop;
end $$;

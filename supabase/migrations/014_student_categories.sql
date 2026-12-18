-- ADIM ADIM · PR 3 — Öğrencinin aldığı dersler (kategoriler)
-- Supabase > SQL Editor > tümünü yapıştır > Run. Tekrar çalıştırmak zararsızdır.
--
-- students.categories: öğrencinin aldığı eğitim alanları (en çok 5). Boş = henüz tanımlanmamış:
-- öğretmenin seans formunda tüm kategoriler görünmeye devam eder; doluysa yalnızca bunlar görünür.
-- Yazma: müdür (doğrudan) ve rehber (create-account fonksiyonu üzerinden). Okuma: öğrenciyi görebilen herkes (mevcut politika).

alter table public.students add column if not exists categories text[] not null default '{}';
alter table public.students drop constraint if exists students_categories_count;
alter table public.students add constraint students_categories_count check (cardinality(categories) <= 5);

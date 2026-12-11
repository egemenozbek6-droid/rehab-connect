-- ADIM ADIM · KVKK: aydınlatma/açık rıza kayıtları ve ilgili kişi başvuruları
-- Supabase > SQL Editor > bu dosyanın tamamını yapıştır > Run. Tekrar çalıştırmak zararsızdır.
--
-- consent_records: SADECE EKLENİR (güncelleme/silme politikası yoktur). Rıza geri çekme = granted=false yeni satır.
--   kind='aydinlatma'       → aydınlatma metni okundu/bilgilendirildi (rıza DEĞİLDİR; veli ve personel için)
--   kind='gizlilik_taahhut' → personel gizlilik taahhüdü
--   kind='medya'            → çocuğun fotoğraf/videosu için açık rıza (öğrenci başına)
--   kind='ozel_nitelikli'   → (yalnızca hukuk danışmanı gerekli görürse) gelişim/sağlık verisi için ayrı açık rıza
--   channel='paper'         → kâğıt formla alınan onayın yönetici tarafından sisteme işlenmesi

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = public as $$
begin new.updated_at := now(); return new; end $$;

create table if not exists public.consent_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  student_id uuid references public.students(id) on delete cascade,
  kind text not null check (kind in ('aydinlatma','gizlilik_taahhut','medya','ozel_nitelikli')),
  doc_version text not null check (length(doc_version) between 1 and 80),
  granted boolean not null default true,
  channel text not null default 'app' check (channel in ('app','paper')),
  recorded_by uuid references public.profiles(id) default auth.uid(),
  note text not null default '' check (length(note) <= 500),
  created_at timestamptz not null default now()
);
create index if not exists consent_user_idx    on public.consent_records (user_id, kind, created_at desc);
create index if not exists consent_student_idx on public.consent_records (student_id, kind, created_at desc);

create or replace function public.consent_row_ok(subject uuid, sid uuid, k text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = subject and not p.archived and (
      (p.role = 'parent' and k in ('aydinlatma','medya','ozel_nitelikli'))
      or (p.role in ('admin','teacher','counselor') and k in ('aydinlatma','gizlilik_taahhut'))
    )
  )
  and case
    when k in ('medya','ozel_nitelikli') then sid is not null
      and exists (select 1 from public.students s where s.id = sid and s.parent_id = subject)
    else sid is null
  end
$$;

-- Bir öğrencinin fotoğraf/video izni var mı? (son kayıt belirler; kayıt yoksa = yok)
create or replace function public.media_consent_ok(sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select granted from public.consent_records
    where student_id = sid and kind = 'medya'
    order by created_at desc, id desc limit 1
  ), false)
$$;

alter table public.consent_records enable row level security;

drop policy if exists consent_select on public.consent_records;
create policy consent_select on public.consent_records for select to authenticated using (
  user_id = auth.uid()
  or public.is_admin()
  or (kind = 'medya' and student_id is not null and public.can_see_student(student_id))
);

drop policy if exists consent_insert on public.consent_records;
create policy consent_insert on public.consent_records for insert to authenticated with check (
  recorded_by = auth.uid()
  and public.consent_row_ok(user_id, student_id, kind)
  and (
    (user_id = auth.uid() and channel = 'app')
    or (public.is_admin() and channel = 'paper')
  )
);
-- UPDATE ve DELETE politikası bilerek yok: kayıtlar değiştirilemez.

-- ---------- İlgili kişi başvuruları (KVKK m.11 / m.13: en geç 30 gün içinde yanıt) ----------
create table if not exists public.data_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles(id) on delete cascade,
  requester_name text not null default '',
  student_id uuid references public.students(id) on delete set null,
  kind text not null check (kind in ('bilgi','erisim','duzeltme','silme','itiraz','riza_geri_cekme','diger')),
  message text not null default '' check (length(message) <= 4000),
  status text not null default 'open' check (status in ('open','in_progress','done','rejected')),
  admin_note text not null default '' check (length(admin_note) <= 4000),
  due_at timestamptz not null default (now() + interval '30 days'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists data_requests_status_idx on public.data_requests (status, created_at desc);
create index if not exists data_requests_user_idx   on public.data_requests (requester_id, created_at desc);

alter table public.data_requests enable row level security;

drop policy if exists data_requests_select on public.data_requests;
create policy data_requests_select on public.data_requests for select to authenticated
  using (requester_id = auth.uid() or public.is_admin());

drop policy if exists data_requests_insert on public.data_requests;
create policy data_requests_insert on public.data_requests for insert to authenticated
  with check (
    requester_id = auth.uid()
    and public.my_role() is not null
    and (student_id is null or public.can_see_student(student_id))
  );

drop policy if exists data_requests_update on public.data_requests;
create policy data_requests_update on public.data_requests for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop trigger if exists zz_touch_updated_at on public.data_requests;
create trigger zz_touch_updated_at before update on public.data_requests
  for each row execute function public.touch_updated_at();

grant select, insert on public.consent_records to authenticated;
grant select, insert, update on public.data_requests to authenticated;
grant all on public.consent_records, public.data_requests to service_role;

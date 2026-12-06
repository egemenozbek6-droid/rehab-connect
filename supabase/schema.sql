-- =====================================================================
-- Adım Adım · Supabase şeması (tablolar + yetki kuralları)
-- Supabase > SQL Editor'e yapıştırıp "Run" ile çalıştırın.
-- Hata çıkarsa hata mesajını olduğu gibi gönderin; bölüm bölüm düzeltiriz.
-- =====================================================================

-- ---------- 1) TABLOLAR ----------

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('admin','teacher','parent','counselor')),
  name text not null,
  email text not null,
  phone text,
  title text,
  archived boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.students (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  age int not null check (age between 0 and 30),
  parent_id uuid not null references public.profiles(id),
  kind text not null default 'official' check (kind in ('official','private')),
  archived boolean not null default false,
  created_at timestamptz not null default now()
);

-- Bir öğrencinin birden fazla öğretmeni olabilir (branş = öğretmenin unvanı)
create table public.student_teachers (
  student_id uuid not null references public.students(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id),
  is_primary boolean not null default false,
  primary key (student_id, teacher_id)
);

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id),
  modules jsonb not null default '[]',
  progress int not null default 0 check (progress between 0 and 100),
  homework text not null default '',
  development_note text not null default '',
  lesson_note text not null default '',
  homework_status text check (homework_status in ('done','not_done')),
  created_at timestamptz not null default now(),
  archived boolean not null default false
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  sender_id uuid not null references public.profiles(id),
  sender_name text not null,
  sender_role text not null,
  body text not null default '',
  read_by uuid[] not null default '{}',
  media_ids uuid[] not null default '{}',
  session_id uuid references public.sessions(id) on delete set null,
  channel text check (channel in ('staff')),          -- null = veli konuşması, 'staff' = özel yönetim yazışması
  staff_teacher_id uuid references public.profiles(id), -- özel yazışmada karşı taraftaki öğretmen
  to_teacher_id uuid references public.profiles(id),    -- veli konuşmasında hangi öğretmenle yazışıldığı
  created_at timestamptz not null default now(),
  archived boolean not null default false
);

create table public.media (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  sender_id uuid not null references public.profiles(id),
  sender_name text not null,
  kind text not null check (kind in ('image','video')),
  name text not null,
  mime text not null,
  size bigint not null,
  width int, height int, duration numeric,
  has_thumb boolean not null default false,
  caption text not null default '',
  session_id uuid,  -- yabancı anahtar yok: dosya, seans/mesajdan önce kaydedilir
  message_id uuid,
  created_at timestamptz not null default now(),
  archived boolean not null default false
);
-- Dosyalar Storage'da 'media' kovasında: {student_id}/{media_id} ve {student_id}/{media_id}_thumb

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id),
  appt_date date not null,
  appt_time text not null check (appt_time ~ '^[0-2][0-9]:[0-5][0-9]$'),
  status text not null default 'planned' check (status in ('planned','attended','absent','excused','cancelled')),
  note text,
  created_at timestamptz not null default now(),
  archived boolean not null default false
);

create table public.guidance_notes (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  author_id uuid not null references public.profiles(id),
  author_name text not null,
  kind text not null check (kind in ('aile','degerlendirme','bep','okul','yonlendirme','diger')),
  note text not null,
  follow_up_date date,
  follow_up_done boolean not null default false,
  shared_with_parent boolean not null default false,
  shared_with_teachers boolean not null default false,
  created_at timestamptz not null default now(),
  archived boolean not null default false
);

-- Genel bilgi formu (öğretmen, müdür, rehber görür; müdür ve rehber düzenler)
create table public.student_profiles (
  student_id uuid primary key references public.students(id) on delete cascade,
  fields jsonb not null default '{}',
  updated_at timestamptz not null default now(),
  updated_by text not null
);

-- Rehberlik ön değerlendirmesi (yalnızca müdür ve rehber)
create table public.assessments (
  student_id uuid primary key references public.students(id) on delete cascade,
  fields jsonb not null default '{}',
  updated_at timestamptz not null default now(),
  updated_by text not null
);

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  body text not null,
  author_name text not null,
  created_at timestamptz not null default now()
);

create table public.audit_log (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  actor_id uuid references public.profiles(id),
  actor_name text not null,
  actor_role text not null,
  category text not null check (category in ('giris','mesaj','seans','medya','yonetim','rehberlik')),
  action text not null,
  detail text not null default ''
);

create index on public.students (parent_id);
create index on public.student_teachers (teacher_id);
create index on public.sessions (student_id, created_at desc);
create index on public.messages (student_id, created_at);
create index on public.media (student_id, created_at desc);
create index on public.appointments (student_id, appt_date);
create index on public.appointments (teacher_id, appt_date);
create index on public.guidance_notes (student_id);
create index on public.audit_log (at desc);

-- ---------- 2) YARDIMCI FONKSİYONLAR (RLS tarafından kullanılır) ----------

create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and not archived
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() = 'admin', false)
$$;

create or replace function public.teaches(sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.student_teachers where student_id = sid and teacher_id = auth.uid())
$$;

create or replace function public.is_parent_of(sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.students where id = sid and parent_id = auth.uid())
$$;

-- Kullanıcı bu öğrenciyi görebilir mi? (müdür hepsi, rehber hepsi, öğretmen kendi öğrencisi, veli kendi çocuğu)
create or replace function public.can_see_student(sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case public.my_role()
    when 'admin' then true
    when 'counselor' then exists (select 1 from public.students where id = sid and not archived)
    when 'teacher' then public.teaches(sid) and exists (select 1 from public.students where id = sid and not archived)
    when 'parent' then exists (select 1 from public.students where id = sid and parent_id = auth.uid() and not archived)
    else false
  end
$$;

-- Profil (ad, telefon) görme: yönetim hepsini, diğerleri kendisini ve ortak öğrencideki kişileri görür
create or replace function public.related_profile(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select pid = auth.uid() or coalesce(public.my_role() in ('admin','counselor'), false) or exists (
    select 1 from public.students s
    left join public.student_teachers st on st.student_id = s.id
    where not s.archived and public.can_see_student(s.id) and (s.parent_id = pid or st.teacher_id = pid)
  )
$$;

-- Mesaj görünürlüğü:
--  * müdür: hepsi
--  * veli konuşması: veli ve rehber hepsini görür; öğretmen yalnızca kendi konuşmasını (ve genel mesajları)
--  * özel yönetim yazışması: yalnızca müdür ve ilgili öğretmen
create or replace function public.msg_visible(sid uuid, ch text, to_t uuid, staff_t uuid, s_role text, s_id uuid, arch boolean)
returns boolean language sql stable security definer set search_path = public as $$
  select public.can_see_student(sid)
    and (public.my_role() = 'admin' or not arch)
    and case
      when public.my_role() = 'admin' then true
      when ch is null then
        case when public.my_role() = 'teacher' then
          coalesce(to_t, case when s_role = 'teacher' then s_id end) is null
          or coalesce(to_t, case when s_role = 'teacher' then s_id end) = auth.uid()
        else true end
      else public.my_role() = 'teacher' and (staff_t = auth.uid() or s_id = auth.uid())
    end
$$;

-- ---------- 3) KISITLAMA TETİKLEYİCİLERİ ----------

-- Resmi öğrenci: aynı öğretmenle ayda en fazla 8 seans
create or replace function public.enforce_monthly_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare k text; n int;
begin
  select kind into k from public.students where id = new.student_id;
  if k = 'official' then
    select count(*) into n from public.sessions
      where student_id = new.student_id and teacher_id = new.teacher_id and not archived
        and date_trunc('month', created_at at time zone 'Europe/Istanbul') = date_trunc('month', new.created_at at time zone 'Europe/Istanbul');
    if n >= 8 then raise exception 'Bu resmi öğrenci için aylık 8 seans sınırına ulaşıldı.'; end if;
  end if;
  return new;
end $$;
create trigger sessions_monthly_limit before insert on public.sessions
  for each row execute function public.enforce_monthly_limit();

-- Mesajda yönetici dışındakiler yalnızca "okundu" bilgisini değiştirebilir
create or replace function public.restrict_message_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() and (to_jsonb(new) - 'read_by') is distinct from (to_jsonb(old) - 'read_by') then
    raise exception 'Mesaj içeriği değiştirilemez.';
  end if;
  return new;
end $$;
create trigger messages_restrict before update on public.messages
  for each row execute function public.restrict_message_update();

-- Veli seansta yalnızca ev çalışması durumunu değiştirebilir
create or replace function public.restrict_session_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.my_role() = 'parent' and (to_jsonb(new) - 'homework_status') is distinct from (to_jsonb(old) - 'homework_status') then
    raise exception 'Veli yalnızca ev çalışması durumunu değiştirebilir.';
  end if;
  return new;
end $$;
create trigger sessions_restrict before update on public.sessions
  for each row execute function public.restrict_session_update();

-- Öğretmen randevuda yalnızca durum ve notu değiştirebilir
create or replace function public.restrict_appt_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.my_role() = 'teacher' and (to_jsonb(new) - 'status' - 'note') is distinct from (to_jsonb(old) - 'status' - 'note') then
    raise exception 'Öğretmen yalnızca devam durumunu değiştirebilir.';
  end if;
  return new;
end $$;
create trigger appointments_restrict before update on public.appointments
  for each row execute function public.restrict_appt_update();

-- ---------- 4) ÖĞRETMEN DEVRİ ----------

create or replace function public.transfer_teacher(from_id uuid, to_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare moved int; appts int;
begin
  if not public.is_admin() then raise exception 'Sadece yönetici öğretmen devri yapabilir.'; end if;
  if from_id = to_id or not exists (select 1 from public.profiles where id = to_id and role = 'teacher' and not archived) then
    raise exception 'Devir için iki farklı öğretmen seçin.';
  end if;
  -- devralan öğretmen zaten atanmışsa tekrar kayıt oluşmasın
  delete from public.student_teachers
    where teacher_id = from_id and student_id in (select student_id from public.student_teachers where teacher_id = to_id);
  update public.student_teachers set teacher_id = to_id where teacher_id = from_id;
  get diagnostics moved = row_count;
  update public.appointments set teacher_id = to_id
    where teacher_id = from_id and status = 'planned' and appt_date >= current_date;
  get diagnostics appts = row_count;
  insert into public.audit_log (actor_id, actor_name, actor_role, category, action, detail)
    select auth.uid(), name, 'admin', 'yonetim', 'Öğretmen devri', moved || ' öğrenci, ' || appts || ' randevu' from public.profiles where id = auth.uid();
  return jsonb_build_object('students', moved, 'appointments', appts);
end $$;

-- ---------- 5) YETKİ KURALLARI (RLS) ----------

alter table public.profiles enable row level security;
alter table public.students enable row level security;
alter table public.student_teachers enable row level security;
alter table public.sessions enable row level security;
alter table public.messages enable row level security;
alter table public.media enable row level security;
alter table public.appointments enable row level security;
alter table public.guidance_notes enable row level security;
alter table public.student_profiles enable row level security;
alter table public.assessments enable row level security;
alter table public.announcements enable row level security;
alter table public.audit_log enable row level security;

-- profiles
create policy profiles_select on public.profiles for select to authenticated using (public.related_profile(id));
create policy profiles_admin_write on public.profiles for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- students ve öğretmen atamaları
create policy students_select on public.students for select to authenticated using (public.can_see_student(id));
create policy students_admin_write on public.students for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy st_select on public.student_teachers for select to authenticated using (public.can_see_student(student_id));
create policy st_admin_write on public.student_teachers for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- sessions: öğretmen kendi öğrencisine ekler; veli yalnızca ev çalışması durumunu günceller (tetikleyici kısıtlar)
create policy sessions_select on public.sessions for select to authenticated
  using (public.can_see_student(student_id) and (public.is_admin() or not archived));
create policy sessions_insert on public.sessions for insert to authenticated
  with check (public.my_role() = 'teacher' and teacher_id = auth.uid() and public.teaches(student_id));
create policy sessions_update on public.sessions for update to authenticated
  using (public.is_admin() or public.is_parent_of(student_id))
  with check (public.is_admin() or public.is_parent_of(student_id));

-- messages
create policy messages_select on public.messages for select to authenticated
  using (public.msg_visible(student_id, channel, to_teacher_id, staff_teacher_id, sender_role, sender_id, archived));
create policy messages_insert on public.messages for insert to authenticated
  with check (
    sender_id = auth.uid()
    and sender_role = public.my_role()
    and public.can_see_student(student_id)
    and (channel is null or public.my_role() in ('admin','teacher'))
    and (public.my_role() <> 'parent' or (to_teacher_id is not null and exists (
          select 1 from public.student_teachers st where st.student_id = messages.student_id and st.teacher_id = messages.to_teacher_id)))
  );
create policy messages_update on public.messages for update to authenticated
  using (public.msg_visible(student_id, channel, to_teacher_id, staff_teacher_id, sender_role, sender_id, archived))
  with check (public.msg_visible(student_id, channel, to_teacher_id, staff_teacher_id, sender_role, sender_id, archived));

-- media
create policy media_select on public.media for select to authenticated
  using (public.can_see_student(student_id) and (public.is_admin() or not archived));
create policy media_insert on public.media for insert to authenticated
  with check (sender_id = auth.uid() and public.can_see_student(student_id));
create policy media_admin_update on public.media for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- appointments: öğretmen yalnızca kendi randevularını görür
create policy appt_select on public.appointments for select to authenticated
  using (public.can_see_student(student_id) and (public.my_role() <> 'teacher' or teacher_id = auth.uid()));
create policy appt_insert on public.appointments for insert to authenticated
  with check (public.is_admin() or (public.my_role() = 'teacher' and teacher_id = auth.uid() and public.teaches(student_id)));
create policy appt_update on public.appointments for update to authenticated
  using (public.is_admin() or (public.my_role() = 'teacher' and teacher_id = auth.uid()))
  with check (public.is_admin() or (public.my_role() = 'teacher' and teacher_id = auth.uid()));

-- rehberlik kayıtları
create policy guidance_select on public.guidance_notes for select to authenticated using (
  not archived and (
    public.my_role() in ('admin','counselor')
    or (public.my_role() = 'teacher' and shared_with_teachers and public.teaches(student_id))
    or (public.my_role() = 'parent' and shared_with_parent and public.is_parent_of(student_id)))
);
create policy guidance_write on public.guidance_notes for all to authenticated
  using (public.my_role() in ('admin','counselor')) with check (public.my_role() in ('admin','counselor'));

-- genel bilgi formu: görme (müdür, rehber, kendi öğrencisinin öğretmeni); düzenleme (müdür, rehber)
create policy sprofile_select on public.student_profiles for select to authenticated
  using (public.my_role() in ('admin','counselor') or (public.my_role() = 'teacher' and public.teaches(student_id)));
create policy sprofile_write on public.student_profiles for all to authenticated
  using (public.my_role() in ('admin','counselor')) with check (public.my_role() in ('admin','counselor'));

-- ön değerlendirme: yalnızca müdür ve rehber
create policy assess_all on public.assessments for all to authenticated
  using (public.my_role() in ('admin','counselor')) with check (public.my_role() in ('admin','counselor'));

-- duyurular ve günlük
create policy ann_select on public.announcements for select to authenticated using (public.my_role() is not null);
create policy ann_admin_write on public.announcements for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy audit_select on public.audit_log for select to authenticated using (public.is_admin());
create policy audit_insert on public.audit_log for insert to authenticated with check (actor_id = auth.uid());

-- ---------- 6) DOSYA DEPOLAMA (özel kova) ----------

insert into storage.buckets (id, name, public) values ('media', 'media', false) on conflict (id) do nothing;

create policy media_files_read on storage.objects for select to authenticated
  using (bucket_id = 'media' and public.can_see_student(((storage.foldername(name))[1])::uuid));
create policy media_files_write on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and public.can_see_student(((storage.foldername(name))[1])::uuid));

-- ---------- 7) API ERİŞİM İZİNLERİ ----------
-- Proje oluştururken "yeni tablolara otomatik erişim" kapatıldığı için izinleri burada açıkça veriyoruz.
-- Gerçek erişimi yukarıdaki RLS kuralları sınırlar; anonim (girişsiz) kullanıcı hiçbir tabloya erişemez.

grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on all functions in schema public to authenticated;
revoke all on all tables in schema public from anon;

-- ---------- 8) İLK YÖNETİCİ HESABI ----------
-- Önce Supabase > Authentication > Users > "Add user" ile e-posta ve şifreyle kullanıcıyı oluşturun
-- ("Auto Confirm User" kutusunu işaretleyin). Sonra aşağıdaki satırı kendi e-postanızla çalıştırın:
--
-- insert into public.profiles (id, role, name, email)
--   select id, 'admin', 'Müdür Adı Soyadı', email from auth.users where email = 'mudur@kurumunuz.com';
--
-- Diğer hesaplar için (rol: 'teacher', 'parent', 'counselor'):
--
-- insert into public.profiles (id, role, name, email, title, phone)
--   select id, 'teacher', 'Ad Soyad', email, 'Fizyoterapist', '0532 000 00 00' from auth.users where email = 'ogretmen@kurumunuz.com';

-- ADIM ADIM · Güvenlik sıkılaştırma. 001–014'ten SONRA, SQL Editor'de bir kez çalıştırın (tekrar çalıştırmak zararsızdır).

-- 1) Mesaj: rol taklidi yok, herkes yalnızca kendi kanalına yazar.
--    Velide to_teacher_id boş olabilir (ev çalışması bildirimi); doluysa çocuğun öğretmeni olmalı.
drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages for insert to authenticated
  with check (
    sender_id = auth.uid()
    and sender_role = public.my_role()
    and public.can_see_student(student_id)
    and (
      (channel is null and staff_teacher_id is null and case public.my_role()
          when 'teacher' then to_teacher_id is null or to_teacher_id = auth.uid()
          when 'parent' then to_teacher_id is null or exists (
            select 1 from public.student_teachers st
            where st.student_id = messages.student_id and st.teacher_id = messages.to_teacher_id)
          else true end)
      or (channel = 'staff' and case public.my_role()
          when 'admin' then true
          when 'teacher' then staff_teacher_id = auth.uid()
          when 'parent' then staff_teacher_id is null
          else false end)
    )
  );

-- 2) Gönderen adı istemciden değil profilden gelir.
create or replace function public.stamp_sender_name() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    new.sender_name := coalesce((select name from public.profiles where id = auth.uid()), new.sender_name);
  end if;
  return new;
end $$;
drop trigger if exists stamp_sender on public.messages;
create trigger stamp_sender before insert on public.messages for each row execute function public.stamp_sender_name();
drop trigger if exists stamp_sender on public.media;
create trigger stamp_sender before insert on public.media for each row execute function public.stamp_sender_name();
drop trigger if exists stamp_sender on public.direct_messages;
create trigger stamp_sender before insert on public.direct_messages for each row execute function public.stamp_sender_name();

-- 3) Etkinlik günlüğü: kim ve ne zaman bilgisi sunucuda yazılır.
create or replace function public.stamp_audit() returns trigger
language plpgsql security definer set search_path = public as $$
declare p public.profiles;
begin
  if auth.uid() is not null then
    select * into p from public.profiles where id = auth.uid();
    new.actor_id := p.id; new.actor_name := p.name; new.actor_role := p.role; new.at := now();
  end if;
  return new;
end $$;
drop trigger if exists stamp_audit on public.audit_log;
create trigger stamp_audit before insert on public.audit_log for each row execute function public.stamp_audit();

-- 4) Mesaj eki, mesajın kendisini görebilene görünür.
drop policy if exists media_message_private on public.media;
create policy media_message_private on public.media as restrictive for select to authenticated using (
  message_id is null or sender_id = auth.uid()
  or exists (select 1 from public.messages m where m.id = media.message_id)
);
drop policy if exists media_files_private on storage.objects;
create policy media_files_private on storage.objects as restrictive for select to authenticated using (
  bucket_id <> 'media' or owner_id = auth.uid()::text
  or exists (select 1 from public.media md where md.id::text = regexp_replace(storage.filename(objects.name), '_thumb$', ''))
);

-- Başkasının mesajına veya (veli/rehber olarak) bir seansa dosya iliştirilemez.
create or replace function public.media_link_ok(mid uuid, sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from public.messages where id = mid and sender_id <> auth.uid())
    and (sid is null or (coalesce(public.my_role() in ('admin','teacher'), false)
      and not exists (select 1 from public.sessions where id = sid and teacher_id <> auth.uid() and not public.is_admin())))
$$;
drop policy if exists media_link_guard on public.media;
create policy media_link_guard on public.media as restrictive for insert to authenticated
  with check (public.media_link_ok(message_id, session_id));

-- Dosya mesajdan önce kaydedilir: mesaj gelince ekleri "değişti" say ki karşı tarafın yenilemesi kaçırmasın.
create or replace function public.touch_message_media() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.media set updated_at = now() where message_id = new.id;
  return new;
end $$;
drop trigger if exists touch_media on public.messages;
create trigger touch_media after insert on public.messages for each row execute function public.touch_message_media();

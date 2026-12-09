-- ADIM ADIM · Veli ↔ Müdür özel yazışması
-- Supabase > SQL Editor > bu dosyanın tamamını yapıştır > Run. Tekrar çalıştırmak zararsızdır.
--
-- channel = 'staff' ve staff_teacher_id IS NULL  →  veli ↔ müdür özel kanalı
-- channel = 'staff' ve staff_teacher_id = öğretmen  →  mevcut öğretmen ↔ müdür kanalı
-- channel IS NULL  →  veli ↔ öğretmen (to_teacher_id ile)

-- Görünürlük: veli kendi çocuğunun müdür kanalını görür; öğretmen yalnızca kendi staff kanalını görür.
create or replace function public.msg_visible(
  sid uuid, ch text, to_t uuid, staff_t uuid, s_role text, s_id uuid, arch boolean
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.can_see_student(sid)
    and (public.my_role() = 'admin' or not arch)
    and case
      when public.my_role() = 'admin' then true

      -- Veli / öğretmen normal (veli) konuşması
      when ch is null then
        case
          when public.my_role() = 'teacher' then
            coalesce(to_t, case when s_role = 'teacher' then s_id end) is null
            or coalesce(to_t, case when s_role = 'teacher' then s_id end) = auth.uid()
          when public.my_role() = 'parent' then true
          else true
        end

      -- Özel kanal (staff)
      when ch = 'staff' then
        case
          -- Müdür kanalı (staff_teacher_id boş): yalnızca veli (kendi çocuğu) ve admin
          when staff_t is null then
            public.my_role() = 'parent'
          -- Öğretmen ↔ müdür: ilgili öğretmen
          else
            public.my_role() = 'teacher'
            and (staff_t = auth.uid() or s_id = auth.uid())
        end

      else false
    end
$$;

-- INSERT politikası: veli de staff kanalına (yalnızca müdür = staff_t null) yazabilsin
drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages for insert to authenticated
  with check (
    sender_id = auth.uid()
    and public.can_see_student(student_id)
    and (
      channel is null
      or (
        channel = 'staff'
        and (
          public.my_role() in ('admin', 'teacher')
          or (public.my_role() = 'parent' and staff_teacher_id is null)
        )
      )
    )
  );

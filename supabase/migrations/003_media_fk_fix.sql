-- ADIM ADIM · Fotoğraf/video yükleme düzeltmesi (bir kez çalıştırın)
-- Neden: Dosyalar, bağlı oldukları seans/mesajdan ÖNCE kaydedilir. Bu iki yabancı anahtar
--        sıralamayı bozup yüklemenin "foreign key" hatasıyla başarısız olmasına yol açar.
-- Güvenlik etkisi yok: erişimi yine RLS ve Storage kuralları denetler.
alter table public.media drop constraint if exists media_session_id_fkey;
alter table public.media drop constraint if exists media_message_id_fkey;

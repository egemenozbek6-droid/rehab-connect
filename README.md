# Adım Adım

Üçel Özel Eğitim ve Rehabilitasyon Merkezi için **veli · öğretmen · rehber · yönetici** uygulaması
(React + TypeScript + Vite, veri ve giriş için Supabase, yayın için Vercel).

## Roller
| Rol | Yapabildikleri |
| --- | --- |
| **Veli** | Yalnızca kendi çocuğunun seansları, ev çalışmaları, randevuları, fotoğraf/videoları; çocuğun öğretmenlerinden seçtiğine mesaj |
| **Öğretmen** | Kendi öğrencileri: seans girişi, randevu/devam takibi, genel bilgi formunu görme, veliyle mesajlaşma |
| **Rehber** | Tüm öğrenciler: rehberlik kayıtları, ön değerlendirme, genel bilgi formu, veli-öğretmen konuşmalarını görme |
| **Yönetici** | Her şey: öğrenci/öğretmen yönetimi, öğretmen devri, duyuru, raporlar, şifre sıfırlama, etkinlik günlüğü |

Yetkiler **sunucuda** (Supabase RLS) uygulanır; ekrandaki gizleme tek başına güvenlik sayılmaz.

## Kurulum (yeni bir Supabase projesi için)
1. Supabase'te proje açın (bölge: Frankfurt) ve `supabase/migrations/` altındaki SQL dosyalarını **numara sırasıyla** (`001` → `007`) SQL Editor'de çalıştırın:
   - `001_initial_schema.sql` — temel tablolar, indeksler ve RLS kuralları
   - `002_admin_set_password.sql` — yönetici şifre sıfırlama RPC'si
   - `003_media_fk_fix.sql` — medya yükleme sıralama düzeltmesi
   - `004_fast_sync_changes_since.sql` — tek istekli artımlı yenileme (`changes_since`)
   - `005_parent_principal_messages.sql` — veli ↔ müdür özel yazışma kuralları
   - `006_staff_direct_messages.sql` — personel arası özel mesajlaşma (`direct_messages`)
   - `007_bug_reports.sql` — sorun / istek bildirimleri
2. Authentication > Users'tan yönetici hesabını açın (Auto Confirm), `profiles` satırını `001_initial_schema.sql` sonundaki örnekle ekleyin.
3. Hesap açma Edge Function'ını (`supabase/functions/create-account`) dağıtın.
4. Vercel'e bağlayın. Ortam değişkenleri: `VITE_SUPABASE_URL`, `VITE_SUPABASE_KEY` (publishable anahtar).
5. `npm install && npm run dev` ile yerelde çalıştırılır.

> **Uyarı:** `supabase/scripts/pilot_oncesi_temizlik.sql` tüm test verilerini silen yıkıcı bir betiktir; yalnızca gerçek veri girmeden önce ve yedek alındıktan sonra çalıştırılmalıdır.

## Önemli notlar
- Hesaplar uygulama içindeki Yeni Kayıt ekranı veya Supabase panelinden açılır; **demo hesap yoktur**.
- Fotoğraf/videolar özel Storage kovasında (`media`) tutulur. Video sınırı 60 sn / 45 MB.
- `service_role` / `secret` anahtarı kod deposuna **asla** konmaz.
- Çocuk verisi ve görüntüsü özel nitelikli kişisel veridir; velilerden aydınlatma ve açık rıza alınmalıdır (KVKK).

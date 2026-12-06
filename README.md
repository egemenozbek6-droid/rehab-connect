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
1. Supabase'te proje açın (bölge: Frankfurt) ve `supabase/schema.sql` dosyasını SQL Editor'de çalıştırın.
2. Sırayla çalıştırın: `supabase/admin_set_password.sql`, ardından (varsa) hızlı yenileme SQL'i ve `supabase/media_fk_fix.sql`.
3. Authentication > Users'tan yönetici hesabını açın (Auto Confirm), `profiles` satırını schema.sql sonundaki örnekle ekleyin.
4. Vercel'e bağlayın. İsteğe bağlı ortam değişkenleri: `VITE_SUPABASE_URL`, `VITE_SUPABASE_KEY` (publishable anahtar).
5. `npm install && npm run dev` ile yerelde çalıştırılır.

## Önemli notlar
- Hesaplar şimdilik Supabase panelinden açılır; **demo hesap yoktur**.
- Fotoğraf/videolar özel Storage kovasında (`media`) tutulur. Video sınırı 60 sn / 45 MB.
- `service_role` / `secret` anahtarı kod deposuna **asla** konmaz.
- Çocuk verisi ve görüntüsü özel nitelikli kişisel veridir; velilerden aydınlatma ve açık rıza alınmalıdır (KVKK).

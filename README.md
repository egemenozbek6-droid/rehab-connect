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
1. Supabase'te proje açın (bölge: Frankfurt) ve `supabase/migrations/` altındaki SQL dosyalarını **bu sırayla** SQL Editor'de çalıştırın:
   - `001_initial_schema.sql` — temel tablolar, indeksler ve RLS kuralları
   - `002_admin_set_password.sql` — yönetici şifre sıfırlama RPC'si
   - `003_media_fk_fix.sql` — medya yükleme sıralama düzeltmesi
   - `003b_updated_at_sync_columns.sql` — `updated_at` sütunları (004 ve 006'dan ÖNCE; çalışan veritabanında zararsız)
   - `004_fast_sync_changes_since.sql` — tek istekli artımlı yenileme (`changes_since`)
   - `005_parent_principal_messages.sql` — veli ↔ müdür özel yazışma kuralları
   - `006_staff_direct_messages.sql` — personel arası özel mesajlaşma (`direct_messages`)
   - `007_bug_reports.sql` — sorun / istek bildirimleri
   - `008_kvkk_consents_requests.sql` — KVKK onay kayıtları ve ilgili kişi başvuruları
   - `009_push_notifications.sql` — anlık bildirim abonelikleri
   - `010_bug_reports_fix.sql` — sorun/istek güncelleme düzeltmesi
   - `011_appointment_parent_response.sql` — velinin randevuya "geleceğiz / gelemeyeceğiz" cevabı
   - `012_appointment_confirmation.sql` — iptal sebebi, 2 saat kilidi ve sunucu tarafı kurallar
   - `013_ram_reports.sql` — RAM raporu süre takibi (`student_ram_reports`) + randevu tarihi/saati değişince veli cevabının sıfırlanması
   - `014_student_categories.sql` — öğrencinin aldığı dersler (`students.categories`); seans formunda kategori listesi bununla daralır
   - `015_security_hardening.sql` — mesajda rol taklidi engeli, ek gizliliği, sunucuda yazılan günlük kimliği
   - `016_appointment_deadline.sql` — veli randevuya en geç 24 saat kala cevap verir; sebep sorulmaz
2. Authentication > Users'tan yönetici hesabını açın (Auto Confirm), `profiles` satırını `001_initial_schema.sql` sonundaki örnekle ekleyin.
3. Hesap açma Edge Function'ını (`supabase/functions/create-account`) dağıtın.
4. Vercel'e bağlayın. Ortam değişkenleri: `VITE_SUPABASE_URL`, `VITE_SUPABASE_KEY` (publishable anahtar).
5. `npm install && npm run dev` ile yerelde çalıştırılır.

> **Uyarı:** `supabase/scripts/pilot_oncesi_temizlik.sql` tüm test verilerini silen yıkıcı bir betiktir; yalnızca gerçek veri girmeden önce ve yedek alındıktan sonra çalıştırılmalıdır.

## Önemli notlar
- Hesaplar uygulama içindeki Yeni Kayıt ekranı veya Supabase panelinden açılır; **demo hesap yoktur**.
- Fotoğraf/videolar özel Storage kovasında (`media`) tutulur. Video sınırı 60 sn / 45 MB.
- `service_role` / `secret` anahtarı kod deposuna **asla** konmaz.
- Çocuk verisi ve görüntüsü özel nitelikli kişisel veridir; KVKK akışı uygulamaya gömülüdür (aşağıya bakın).


## KVKK (aydınlatma, açık rıza, başvurular)
- Metinler: `src/privacy/text/*.md` (veli aydınlatma, fotoğraf/video açık rıza, gelişim-sağlık açık rıza [kapalı], personel aydınlatma, personel taahhüdü).
- **Tek ayar dosyası:** `src/privacy/legalConfig.ts` → kurum unvanı/adres/KEP, pilot tarihleri, `REVIEWED`, `YURT_DISI_TAMAM`, `LEGAL_FLAGS.pilot` ve belge sürümleri. Metni değiştirirseniz ilgili sürümü artırın; kullanıcıdan yeniden onay istenir.
- Girişten sonra eksik onay varsa uygulama yerine onay ekranı çıkar. Veli: aydınlatma (rıza değil, bilgilendirme) + çocuk başına fotoğraf/video izni (evet/hayır ayrı). Personel: aydınlatma + gizlilik taahhüdü.
- Onay kayıtları `consent_records` tablosunda **yalnızca eklenir** (değiştirilemez/silinemez); geri çekme yeni bir "izin yok" satırıdır. Kâğıt formla alınan onaylar Yönetici → KVKK / Gizlilik ekranından işlenir.
- Fotoğraf/video: izni olmayan (veya karar vermemiş) çocuk için personelin dosya ekleme alanı kapanır. Aynı kuralı veritabanında zorunlu kılmak için velilerin çoğu onay verdikten sonra `supabase/scripts/opsiyonel_medya_izni_zorunlu.sql` çalıştırın.
- Velilerin başvuruları (bilgi, düzeltme, silme, itiraz, izin geri çekme) Profil → Gizlilik ve haklarım'dan gelir; yönetici ekranında 30 günlük son yanıt tarihiyle izlenir.
- **Canlıdan önce hukuk danışmanı:** metinlerin onayı, VERBİS/envanter yükümlülüğü, Saklama ve İmha Politikası, yurt dışı aktarım (standart sözleşme + Kurula bildirim) ve çocuk görüntüsü için ayrıca açık rıza gerekip gerekmediği (`ozelRiza` bayrağı).

## Bildirimler (Web Push)
1. VAPID anahtarı üretin: `npx web-push generate-vapid-keys`
2. Vercel ortam değişkeni: `VITE_VAPID_PUBLIC_KEY` = public anahtar (yeniden dağıtın).
3. `supabase secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:kurum@ornek.com PUSH_WEBHOOK_SECRET=<uzun rastgele metin>`
4. `supabase functions deploy push-notify --no-verify-jwt`
5. Database > Webhooks'u etkinleştirin; Extensions'ta `pg_cron` ve `pg_net`'i açın; `supabase/scripts/push_webhooks_ve_cron.sql` içindeki `PROJE_REF` ve `GIZLI_ANAHTAR`'ı doldurup çalıştırın (git'e yüklemeyin).
6. Kullanıcılar Profil → Bildirimler'den açar. iPhone'da uygulama önce ana ekrana eklenmelidir.
- Bildirimler geneldir (çocuğun adı/mesaj içeriği yok). Hatırlatmalar: cevapsız randevu (2 gün önce 18:30), randevudan ~1 saat önce, 1–2 gün önceki ev çalışması (17:00–20:00), pazar haftalık özet. Saat dilimi UTC+3.

## İki adımlı doğrulama (MFA)
Profil → İki adımlı doğrulama'dan (Google/Microsoft Authenticator). Yönetici ve rehber hesaplarında kurulu değilse üstte uyarı çıkar. Sunucuda zorunlu kılmak için **önce tüm yönetici/rehberler kurulum yaptıktan sonra** `supabase/scripts/opsiyonel_mfa_zorunlu.sql` çalıştırın.

## Henüz yapılmayanlar
- Sentry vb. otomatik hata izleme (uygulamadaki "Sorun / istek" bildirimi var); Supabase'te günlük yedek için Pro plan gerekir.
- Medya erişimi: dosyalar özel kovadan oturumlu istemciyle indirilir (kova kuralları RLS ile denetler); ayrıca imzalı bağlantı kullanılmıyor.

## Koyu tema
Profil → Görünüm: Açık / Koyu / Otomatik (cihaza kaydedilir, varsayılan Açık). `src/dark.css` index.css ve styles.css'teki açık renklerden otomatik üretilir: stilleri değiştirince `python3 scripts/gen-dark.py` ile yeniden üretin; elle ince ayarlar `scripts/gen-dark.py` içindeki `tail` bölümünde durur. Yazdırma/PDF her zaman açık renkli kalır.

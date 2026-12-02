# RehabConnect

Rehabilitasyon / özel eğitim merkezleri için **veli – öğretmen – yönetici** uygulaması (React + TypeScript + Vite).

## Roller

| Rol | Görebildikleri / yapabildikleri |
| --- | --- |
| **Veli** | Yalnızca kendi çocuğunun seansları, ev çalışmaları, fotoğraf/videoları; öğretmenle mesajlaşma |
| **Öğretmen** | Yalnızca kendine atanmış öğrenciler; seans girişi (en fazla 3 modül, ayda 8 seans), fotoğraf/video gönderimi, veliyle mesajlaşma |
| **Yönetici** | Her konuşma, her seans, her fotoğraf/video; kullanıcı/öğrenci yönetimi; duyuru; arşivleme ve etkinlik günlüğü |

## Özellikler

- E-posta + şifre ile giriş, rol bazlı görünürlük
- Fotoğraflar yüklenmeden önce küçültülür (en uzun kenar 1600 px), videolar en fazla 60 sn / 60 MB
- Medya, mesajlara ve seans bildirimlerine eklenir; yönetici tüm medyayı galeride filtreler, indirir, arşivler
- Okunmamış mesaj rozetleri, öğrenci bazlı konuşmalar
- Yönetici için etkinlik günlüğü (kim, ne zaman, ne yaptı) — silme yerine arşivleme
- Mobil tam ekran, masaüstünde telefon çerçevesi

## Çalıştırma

```bash
npm install
npm run dev      # geliştirme
npm run build    # üretim derlemesi
```

Demo hesapları (giriş ekranından tek tıkla doldurulur):

- Yönetici: `mudur@rehab.com` / `admin123`
- Öğretmen: `ayse.yilmaz@rehab.com` / `ogretmen123`
- Veli: `ayse.demir@mail.com` / `veli123`

## Veri nerede duruyor? (önemli)

Bu sürüm **yerel çalışır**: tüm veri ve medya, kullanılan cihazın tarayıcısında (IndexedDB) saklanır.

- Farklı cihazlar/kişiler birbirinin verisini **görmez**. Gerçek çok kullanıcılı kullanım için sunucu aşaması gerekir.
- Tarayıcı verisi temizlenirse kayıtlar silinir (uygulama kalıcı depolama ister ama garanti değildir).
- Rol kontrolleri şu an arayüz/istemci seviyesindedir; gerçek güvenlik sunucu tarafı yetkilendirme (ör. Supabase RLS) ile sağlanmalıdır.

## Sunucuya geçiş planı

Tüm veri erişimi `src/store.tsx` ve `src/lib/idb.ts` üzerinden geçer; ekranlar doğrudan veritabanına dokunmaz. Supabase'e geçişte:

1. `idb.ts` çağrıları Supabase tablolarına (`users`, `students`, `sessions`, `messages`, `media`, `audit`, `announcements`) taşınır
2. Medya dosyaları Supabase Storage'a yüklenir (`src/lib/useBlobUrl.ts` imzalı URL kullanır)
3. `login` Supabase Auth'a bağlanır, rol kontrolleri Row Level Security politikalarına taşınır
4. Çocuk verisi ve görselleri için KVKK aydınlatma/açık rıza metinleri eklenir

## Klasör yapısı

```
src/
  store.tsx          # durum, yetki kontrolü, işlemler, etkinlik günlüğü
  types.ts
  lib/               # idb, medya işleme, seed verisi, modül kataloğu, yardımcılar
  components/        # Header, Sheet, medya görüntüleme, seans kartı...
  screens/           # Login, Parent, Teacher, Admin, Messages, Profile
```

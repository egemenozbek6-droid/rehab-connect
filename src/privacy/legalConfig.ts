// KVKK metinlerinin ve onay akışının TEK ayar noktası.
// Canlıya çıkmadan önce: (1) INSTITUTION bilgilerini doldurun, (2) metinleri hukuk danışmanına onaylatın ve REVIEWED'ı true yapın,
// (3) yurt dışı aktarım güvencesini (standart sözleşme + Kurula bildirim) tamamlayıp YURT_DISI_TAMAM'ı true yapın.
// Metin değiştirirseniz ilgili belgenin sürümünü artırın: kullanıcılardan yeniden onay istenir.
import { APP_NAME } from '../lib/brand'

export type DocId = 'veli-aydinlatma' | 'veli-medya-riza' | 'veli-ozel-riza' | 'personel-aydinlatma' | 'personel-taahhut'

/** Her belgenin sürümü ayrı: yalnızca değişen belge için yeniden onay istenir. */
export const DOC_VERSIONS: Record<DocId, string> = {
  'veli-aydinlatma': '2026-12-v1',
  'veli-medya-riza': '2026-12-v1',
  'veli-ozel-riza': '2026-12-v1',
  'personel-aydinlatma': '2026-12-v1',
  'personel-taahhut': '2026-12-v1',
}
export const docVersion = (id: DocId) => `${id}@${DOC_VERSIONS[id]}`

/** Metinlerdeki <!--if:ad-->…<!--/if--> blokları için bayraklar. */
export const LEGAL_FLAGS: Record<string, boolean> = {
  /** Pilot dönemi: aydınlatma metinlerine "Pilot dönemi" bölümü eklenir. Genel kullanıma geçince false yapın ve sürümleri artırın. */
  pilot: true,
  /** Hukuk danışmanı çocuğun sağlık/gelişim verisi için AYRI açık rıza istenmesine karar verirse true. Varsayılan: false (kanuni sebeplere dayanır). */
  ozelRiza: false,
}

/** Hukuk danışmanı metinleri onayladı mı? false iken yöneticiye uyarı gösterilir. */
export const REVIEWED = false
/** Yurt dışı aktarım için standart sözleşme imzalanıp 5 iş günü içinde Kurula bildirildi mi? */
export const YURT_DISI_TAMAM = false

/** Köşeli parantezle başlayan değerler "doldurulmamış" sayılır ve yöneticiye uyarı çıkar. */
export const INSTITUTION: Record<string, string> = {
  KURUM_UNVANI: '[KURUMUN TİCARİ UNVANI]',
  KURUM_ADRES: '[KURUM ADRESİ]',
  KURUM_TELEFON: '[TELEFON]',
  KURUM_EPOSTA: '[KVKK İLETİŞİM E-POSTASI]',
  KURUM_KEP: '[KEP ADRESİ]',
  PILOT_BASLANGIC: '[PİLOT BAŞLANGIÇ TARİHİ]',
  PILOT_BITIS: '[PİLOT BİTİŞ TARİHİ]',
  YURT_DISI_ACIKLAMA:
    "**Yurt dışına aktarım:** Uygulamanın veritabanı ve dosya depolama hizmeti Avrupa Birliği'nde (Almanya – Frankfurt) bulunan sunucularda barındırılmaktadır; yayın altyapısı ise yurt dışında yerleşik hizmet sağlayıcılar tarafından sunulmaktadır. Bu nedenle verileriniz KVKK m.9 kapsamında yurt dışına aktarılmış sayılır. Aktarım, KVKK m.9'da öngörülen uygun güvencelerden biri (Kişisel Verileri Koruma Kurulu tarafından ilan edilen standart sözleşme) sağlanarak ve Kurula gerekli bildirim yapılarak gerçekleştirilir.",
}

export const unfilledPlaceholders = () =>
  Object.entries(INSTITUTION).filter(([key, v]) => v.startsWith('[') && !(key.startsWith('PILOT_') && !LEGAL_FLAGS.pilot)).map(([key]) => key)

export const PARENT_SUMMARY = [
  '🧒 Çocuğunuzun ders, gelişim ve rehberlik kayıtlarını yalnızca ilgili öğretmen, rehber ve kurum yönetimi görür.',
  '🔒 Veriler şifreli bağlantı ve yetki kontrolüyle korunur; diğer velilere asla gösterilmez.',
  '📷 Fotoğraf ve video yalnızca sizin ayrıca vereceğiniz izinle çekilir ve yüklenir. İzin vermemeniz hizmeti etkilemez.',
  '⚖️ Verilerinizi öğrenme, düzeltme, silme ve izninizi geri çekme hakkınız var: Profil → Gizlilik ve haklarım.',
]
export const STAFF_SUMMARY = [
  '🔒 Çocukların bilgileri gizli ve özel nitelikli kişisel verilerdir; yalnızca yetkili olduğunuz öğrenciler için, görev amacıyla kullanılır.',
  '📵 Bilgi, fotoğraf ve videolar uygulama dışında paylaşılmaz (WhatsApp, sosyal medya, e-posta vb.).',
  '📝 Uygulamadaki işlemleriniz güvenlik amacıyla kaydedilir.',
]

export const appName = APP_NAME

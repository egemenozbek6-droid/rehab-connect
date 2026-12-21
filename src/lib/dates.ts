export const monthKeyOf = (iso: string) => {
  const d = new Date(iso)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}
export const currentMonthKey = () => monthKeyOf(new Date().toISOString())
export const MONTHLY_SESSION_LIMIT = 8
export const MAX_MODULES_PER_SESSION = 3

export const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('tr-TR', { day: '2-digit', month: 'short', year: 'numeric' })
export const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })
export const fmtDateTime = (iso: string) => `${fmtDate(iso)} ${fmtTime(iso)}`
export const fmtDay = (iso: string) => {
  const d = new Date(iso)
  const today = new Date()
  const yesterday = new Date()
  yesterday.setDate(today.getDate() - 1)
  if (d.toDateString() === today.toDateString()) return 'Bugün'
  if (d.toDateString() === yesterday.toDateString()) return 'Dün'
  return fmtDate(iso)
}
export const fmtDuration = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`

/** Yerel saatle YYYY-AA-GG */
export const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

// ---- Randevu saati kuralları (Türkiye UTC+3, yaz saati yok; cihaz saat diliminden bağımsız) ----
/** Seansa bu kadar dakikadan az kaldıysa veli uygulamadan iptal edemez. */
export const APPT_LOCK_MIN = 24 * 60
/** Seansa bu kadar dakika kala hâlâ yanıt yoksa "teyitsiz" sayılır. */
export const APPT_UNCONFIRMED_MIN = 240
/** Onay kartı: önümüzdeki bu kadar saat içindeki yanıtsız seanslar için zorunlu çıkar. */
export const APPT_GATE_HOURS = 72
export const apptStartMs = (date: string, time: string) => new Date(`${date}T${time}:00+03:00`).getTime()

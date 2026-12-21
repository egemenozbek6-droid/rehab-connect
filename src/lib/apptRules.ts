// Veli seans onayı kuralları (saf fonksiyonlar: ekranlar, onay kartı ve Dikkat paneli aynısını kullanır).
// Sunucudaki karşılığı: supabase/migrations/012_appointment_confirmation.sql ve 016_appointment_deadline.sql (24 saat kilidi sunucuda da zorlanır).
import { APPT_GATE_HOURS, APPT_LOCK_MIN, APPT_UNCONFIRMED_MIN, apptStartMs } from './dates'
import type { Appointment, CancelReason } from '../types'

export const CANCEL_REASONS: { value: CancelReason; label: string; icon: string }[] = [
  { value: 'illness', label: 'Hastalık', icon: '🤒' },
  { value: 'transport', label: 'Ulaşım', icon: '🚌' },
  { value: 'personal', label: 'Kişisel', icon: '👤' },
  { value: 'other', label: 'Diğer', icon: '📝' },
]
export const cancelReasonLabel = (r?: CancelReason) => CANCEL_REASONS.find(x => x.value === r)?.label ?? ''

/** Seansa kalan dakika (geçmişse negatif). */
export const minutesUntil = (a: Pick<Appointment, 'date' | 'time'>, now = Date.now()) => Math.floor((apptStartMs(a.date, a.time) - now) / 60_000)

/** Cevap süresi doldu mu? (seansa 24 saatten az kaldı ya da başladı) */
export const isResponseLocked = (a: Pick<Appointment, 'date' | 'time'>, now = Date.now()) => minutesUntil(a, now) < APPT_LOCK_MIN

const live = (a: Appointment) => a.status === 'planned' && !a.archived

/** Veli onay kartında sorulacaklar: süresi henüz dolmamış, önümüzdeki 72 saat içindeki yanıtsız planlı seanslar. */
export const pendingForGate = (list: Appointment[], now = Date.now()) =>
  list
    .filter(a => live(a) && !a.parentResponse && !isResponseLocked(a, now) && minutesUntil(a, now) <= APPT_GATE_HOURS * 60)
    .sort((a, b) => apptStartMs(a.date, a.time) - apptStartMs(b.date, b.time))

/** Teyitsiz: seansa 4 saat veya daha az kaldı, hâlâ yanıt yok. */
export const isUnconfirmed = (a: Appointment, now = Date.now()) => live(a) && !a.parentResponse && minutesUntil(a, now) > 0 && minutesUntil(a, now) <= APPT_UNCONFIRMED_MIN

/** Takvim ayında (YYYY-AA) "gelemeyeceğiz" diyen randevular, öğrenci başına. */
export function cancelsByStudent(list: Appointment[], month: string) {
  const map = new Map<string, Appointment[]>()
  for (const a of list) {
    if (a.archived || a.parentResponse !== 'not_coming' || a.date.slice(0, 7) !== month) continue
    map.set(a.studentId, [...(map.get(a.studentId) ?? []), a])
  }
  return map
}
export const REPEAT_CANCEL_THRESHOLD = 2

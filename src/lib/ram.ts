// RAM raporu süre kuralları (saf fonksiyonlar). Sunucudaki karşılığı: supabase/functions/push-notify (ramStage).
// Aşamalar: süresi dolmuş (<0 gün), 15 gün içinde (0–15), 45 gün içinde (16–45).
import { moduleCatalog } from './catalog'
import type { RamReport, Student } from '../types'

export type RamStage = 'expired' | 'd15' | 'd45'
export const RAM_WARN_DAYS = 45
export const RAM_URGENT_DAYS = 15

const DAY = 86_400_000
const dayNum = (iso: string) => Math.floor(Date.parse(iso.slice(0, 10) + 'T00:00:00Z') / DAY)
const todayNum = (now = Date.now()) => dayNum(new Date(now + 3 * 3_600_000).toISOString()) // Türkiye UTC+3

/** Bitişe kalan gün (bugün bitiyorsa 0, dünden bitmişse -1). */
export const ramDaysLeft = (endDate: string, now = Date.now()) => dayNum(endDate) - todayNum(now)

export const ramStage = (daysLeft: number): RamStage | null => (daysLeft < 0 ? 'expired' : daysLeft <= RAM_URGENT_DAYS ? 'd15' : daysLeft <= RAM_WARN_DAYS ? 'd45' : null)

export const ramLabel = (daysLeft: number) =>
  daysLeft < 0 ? `${-daysLeft} gün önce doldu` : daysLeft === 0 ? 'bugün bitiyor' : `${daysLeft} gün kaldı`

const fmt = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`
export const fmtRamDate = fmt

export type RamItem = { student: Student; report: RamReport; daysLeft: number; stage: RamStage }

/** Dikkat gerektiren RAM raporları: önce süresi dolanlar, sonra en yakın bitiş. */
export function ramAttention(reports: RamReport[], students: Student[], now = Date.now()): RamItem[] {
  const byId = new Map(students.filter(s => !s.archived).map(s => [s.id, s]))
  const out: RamItem[] = []
  for (const report of reports) {
    const student = byId.get(report.studentId)
    if (!student) continue
    const daysLeft = ramDaysLeft(report.endDate, now)
    const stage = ramStage(daysLeft)
    if (stage) out.push({ student, report, daysLeft, stage })
  }
  return out.sort((a, b) => a.daysLeft - b.daysLeft)
}

export const ramLine = (i: RamItem) => `${i.student.name} · bitiş ${fmt(i.report.endDate)} · ${ramLabel(i.daysLeft)}`

// ───────────── Tarih ve modül ayrıştırma (Excel/CSV içe aktarma) ─────────────
const validYmd = (y: number, m: number, d: number) => {
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null
  const dt = new Date(Date.UTC(y, m - 1, d))
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

/** "31.12.2026", "31/12/2026", "2026-12-31" ya da Excel seri numarası (46387) → "2026-12-31". Okunamazsa null. Boş → ''. */
export function parseRamDate(raw: string): string | null {
  const v = raw.trim()
  if (!v) return ''
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/.exec(v)
  if (m) return validYmd(+m[1], +m[2], +m[3])
  m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})(?:\s.*)?$/.exec(v)
  if (m) return validYmd(+m[3], +m[2], +m[1])
  if (/^\d{5}(\.\d+)?$/.test(v)) {
    // Excel seri numarası (1900 sistemi): 25569 = 1970-01-01
    const dt = new Date(Math.round((Math.floor(Number(v)) - 25569) * DAY))
    return validYmd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate())
  }
  return null
}

const key = (t: string) => t.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').replace(/[^a-z0-9]/g, '')
export const catalogModules = Array.from(new Set(moduleCatalog.flatMap(c => c.modules)))
const canonical = new Map(catalogModules.map(m => [key(m), m]))

/** Modül listesi ("Matematik | Sosyal Beceriler"): ayırıcı | veya ; veya satır sonu (modül adlarında virgül olduğu için virgül ayırıcı DEĞİL). */
export function parseRamModules(raw: string): string[] {
  const parts = raw.split(/[|;\n]/).map(x => x.trim()).filter(Boolean)
  return Array.from(new Set(parts.map(p => canonical.get(key(p)) ?? p.slice(0, 80)))).slice(0, 30)
}

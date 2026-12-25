import { useStore } from '../store'
import { isLimited, teachersOf } from '../lib/access'
import { MONTHLY_SESSION_LIMIT, currentMonthKey, monthKeyOf, ymd } from '../lib/dates'
import { REPEAT_CANCEL_THRESHOLD, cancelReasonLabel, cancelsByStudent, isUnconfirmed, minutesUntil } from '../lib/apptRules'
import { useNow } from '../lib/useNow'
import { ramAttention, ramLine } from '../lib/ram'
import { studentCategories } from '../lib/categories'
import type { Appointment, RamReport, Student } from '../types'

export function Block({ icon, title, items, empty }: { icon: string; title: string; items: string[]; empty: string }) {
  return (
    <details className={'card attn' + (items.length === 0 ? ' attn-empty' : '')} open={items.length > 0 && items.length <= 3}>
      <summary className="card-title">{icon} {title} <span className={'badge ' + (items.length ? 'badge-orange' : 'badge-green')}>{items.length ? items.length : '✓'}</span></summary>
      {items.length === 0 ? <div className="card-sub">{empty}</div> : (
        <>
          {items.slice(0, 10).map((t, i) => <div key={i} className="card-sub">• {t}</div>)}
          {items.length > 10 && <div className="card-sub">… ve {items.length - 10} kayıt daha</div>}
        </>
      )}
    </details>
  )
}

/** Müdür için "dikkat gerektirenler" ve öğretmen aylık özeti. */
export function AttentionPanel() {
  const { users, students, sessions, messages, audit, lastLogins, appointments, userById, ramReports } = useStore()
  const now = useNow(60_000)
  const month = currentMonthKey()
  const active = students.filter(s => !s.archived)
  const monthly = sessions.filter(s => !s.archived && monthKeyOf(s.createdAt) === month)
  const name = (id: string) => userById(id)?.name ?? '—'

  const noSession = active.filter(s => !monthly.some(x => x.studentId === s.id)).map(s => s.name)

  const nearLimit: string[] = []
  for (const s of active.filter(isLimited)) {
    for (const t of teachersOf(s)) {
      const c = monthly.filter(x => x.studentId === s.id && x.teacherId === t).length
      if (c >= MONTHLY_SESSION_LIMIT - 1) nearLimit.push(`${s.name} · ${name(t)}: ${c}/${MONTHLY_SESSION_LIMIT}`)
    }
  }

  const hwIssue = active.filter(s => {
    const last = sessions.filter(x => x.studentId === s.id && !x.archived && x.homework).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 3)
    return last.filter(x => x.homeworkStatus === 'not_done').length >= 2
  }).map(s => s.name)

  const since = ymd(new Date(Date.now() - 30 * 86_400_000))
  const absent = active
    .map(s => ({ s, n: appointments.filter(a => a.studentId === s.id && a.status === 'absent' && a.date >= since).length }))
    .filter(x => x.n >= 2)
    .sort((a, b) => b.n - a.n)
    .map(x => `${x.s.name}: son 30 günde ${x.n} kez gelmedi`)

  // 3 haftadır gelmeyen: son seans / "geldi" işaretli randevudan bu yana 21+ gün (yüklenen dönem içinde kaydı olanlar)
  const DAYS21 = 21 * 86_400_000
  const away = active
    .map(s => {
      const times = [
        ...sessions.filter(x => x.studentId === s.id && !x.archived).map(x => new Date(x.createdAt).getTime()),
        ...appointments.filter(x => x.studentId === s.id && x.status === 'attended').map(x => new Date(x.date + 'T12:00:00').getTime()),
      ]
      return { s, last: times.length ? Math.max(...times) : 0 }
    })
    .filter(x => x.last > 0 && Date.now() - x.last > DAYS21)
    .sort((a, b) => a.last - b.last)
    .map(x => `${x.s.name} · son ders ${Math.floor((Date.now() - x.last) / 86_400_000)} gün önce`)

  // 48 saattir cevapsız veli mesajı: konuşmadaki son mesaj veliden ve 48 saatten eski
  const unanswered: string[] = []
  for (const s of active) {
    for (const ch of [undefined, 'staff'] as const) {
      const thread = messages.filter(m => m.studentId === s.id && !m.archived && m.channel === ch && (ch !== 'staff' || !m.staffTeacherId)).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      const last = thread[thread.length - 1]
      if (last && last.senderRole === 'parent' && Date.now() - new Date(last.createdAt).getTime() > 48 * 3_600_000) {
        const hours = Math.floor((Date.now() - new Date(last.createdAt).getTime()) / 3_600_000)
        unanswered.push(`${userById(s.parentId)?.name ?? 'Veli'} (${s.name})${ch ? ' · müdüre yazdı' : ''} · ${hours >= 72 ? Math.floor(hours / 24) + ' gündür' : hours + ' saattir'} cevapsız`)
      }
    }
  }

  // Yaklaşan 7 günde "gelemeyeceğiz" diyenler
  const today = ymd(new Date())
  const weekEnd = ymd(new Date(Date.now() + 7 * 86_400_000))
  const notComing = appointments
    .filter(a => a.status === 'planned' && a.parentResponse === 'not_coming' && a.date >= today && a.date <= weekEnd)
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
    .map(a => `${active.find(s => s.id === a.studentId)?.name ?? '—'} · ${a.date.slice(8)}.${a.date.slice(5, 7)} ${a.time} · ${name(a.teacherId)}`)

  // Cevap süresi doldu ve veli yanıtlamadı (Takvim → "Teyitsiz" filtresiyle aynı kural)
  const unconfirmed = appointments
    .filter(a => isUnconfirmed(a, now))
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
    .map(a => `${active.find(s => s.id === a.studentId)?.name ?? '—'} · ${dayShort(a)} · ${name(a.teacherId)} · ${Math.max(Math.ceil(minutesUntil(a, now) / 60), 0)} saat kaldı`)
  const repeatCancel = repeatCancelItems(appointments, active)
  const ram = ramBlocks(ramReports, students, now)

  const lastLogin = (id: string) => lastLogins ? lastLogins[id] : audit.find(a => a.category === 'giris' && a.actorId === id && a.action.startsWith('Giri'))?.at
  const inactive = users
    .filter(u => u.role === 'parent' && !u.archived && active.some(s => s.parentId === u.id))
    .map(u => ({ u, at: lastLogin(u.id) }))
    .filter(x => !x.at || Date.now() - new Date(x.at).getTime() > 14 * 86_400_000)
    .map(x => `${x.u.name}${x.at ? ` · son giriş ${Math.floor((Date.now() - new Date(x.at).getTime()) / 86_400_000)} gün önce` : ' · hiç giriş yapmadı'}`)

  // Dolu maddeler üstte; sorunsuz olanlar altta sönük ve sıkıştırılmış görünür.
  const blocks = [
    ...ram,
    noCategoryBlock(students),
    { icon: '💬', title: '48 saattir cevapsız veli mesajı', items: unanswered, empty: 'Cevap bekleyen veli mesajı yok.' },
    { icon: '⏳', title: 'Teyitsiz seanslar (24 saatten az kaldı, yanıt yok)', items: unconfirmed, empty: 'Yaklaşan seansların hepsi yanıtlanmış.' },
    { icon: '🔁', title: 'Bu ay 2+ kez iptal eden öğrenciler', items: repeatCancel, empty: 'Bu ay sık iptal eden yok.' },
    { icon: '🙋', title: 'Gelemeyeceğini bildirenler (7 gün)', items: notComing, empty: 'Gelemeyeceğini bildiren yok.' },
    { icon: '🕒', title: '3 haftadır derse gelmeyenler', items: away, empty: 'Herkes son 3 haftada derse gelmiş.' },
    { icon: '📭', title: 'Bu ay hiç seansı girilmemiş', items: noSession, empty: 'Herkesin bu ay en az bir seansı var.' },
    { icon: '⏳', title: 'Aylık hakkı dolmak üzere (resmi)', items: nearLimit, empty: 'Hakkı dolmak üzere olan yok.' },
    { icon: '🏠', title: 'Ev çalışması sürekli yapılamıyor', items: hwIssue, empty: 'Sorunlu görünen yok.' },
    { icon: '🚫', title: 'Devamsızlığı fazla olanlar (30 gün, 2+ kez gelmedi)', items: absent, empty: 'Devamsızlığı fazla olan yok.' },
    { icon: '📵', title: '14 gündür giriş yapmayan veliler', items: inactive, empty: 'Tüm veliler yakın zamanda girmiş.' },
  ].sort((a, b) => Number(b.items.length > 0) - Number(a.items.length > 0))

  return (
    <>
      <h3 className="section-heading">⚠️ Dikkat gerektirenler</h3>
      {blocks.map(b => <Block key={b.title} {...b} />)}
    </>
  )
}

/** RAM raporu süre takibi (müdür ve rehber): süresi dolanlar, 15 gün ve 45 gün içinde bitenler. */
function ramBlocks(reports: RamReport[], students: Student[], now: number) {
  const items = ramAttention(reports, students, now)
  const of = (stage: string) => items.filter(i => i.stage === stage).map(ramLine)
  return [
    { icon: '📑', title: 'RAM raporu süresi dolmuş', items: of('expired'), empty: 'Süresi dolmuş RAM raporu yok.' },
    { icon: '📑', title: 'RAM raporu 15 gün içinde bitiyor', items: of('d15'), empty: '15 gün içinde bitecek rapor yok.' },
    { icon: '📑', title: 'RAM raporu 45 gün içinde bitiyor', items: of('d45'), empty: '45 gün içinde bitecek rapor yok.' },
  ]
}

/** Aldığı dersi (kategori) tanımlanmamış öğrenciler: seans formunda tüm kategoriler görünür. */
const noCategoryBlock = (students: Student[]) => ({
  icon: '🏷️',
  title: 'Aldığı dersler tanımlanmamış öğrenciler',
  items: students.filter(s => !s.archived && studentCategories(s).length === 0).map(s => s.name),
  empty: 'Tüm öğrencilerin dersleri tanımlı.',
})

const dayShort = (a: Appointment) => `${a.date.slice(8)}.${a.date.slice(5, 7)} ${a.time}`

/** Takvim ayında 2+ kez "gelemeyeceğiz" diyen öğrenciler (yönetici ve rehberlik görür). */
function repeatCancelItems(appointments: Appointment[], active: Student[]) {
  const out: string[] = []
  for (const [sid, list] of cancelsByStudent(appointments, ymd(new Date()).slice(0, 7))) {
    if (list.length < REPEAT_CANCEL_THRESHOLD) continue
    const s = active.find(x => x.id === sid)
    if (!s) continue
    const reasons = [...new Set(list.map(a => cancelReasonLabel(a.cancelReason)).filter(Boolean))].join(', ')
    out.push(`${s.name}: bu ay ${list.length} kez iptal (${list.map(dayShort).join(', ')})${reasons ? ` · ${reasons}` : ''}`)
  }
  return out
}

/** Rehberlik paneli: aynı öğrenci bu ay 2+ kez iptal ettiyse burada görünür (yöneticide AttentionPanel'in içinde). */
export function CounselorAttention() {
  const { students, appointments, ramReports } = useStore()
  const now = useNow(60_000)
  const items = repeatCancelItems(appointments, students.filter(s => !s.archived))
  const ram = ramBlocks(ramReports, students, now).sort((a, b) => Number(b.items.length > 0) - Number(a.items.length > 0))
  return (
    <>
      <h3 className="section-heading">⚠️ Dikkat gerektirenler</h3>
      {ram.map(b => <Block key={b.title} {...b} />)}
      <Block {...noCategoryBlock(students)} />
      <Block icon="🔁" title="Bu ay 2+ kez iptal eden öğrenciler" items={items} empty="Bu ay sık iptal eden yok." />
    </>
  )
}

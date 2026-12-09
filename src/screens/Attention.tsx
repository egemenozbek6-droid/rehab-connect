import { useStore } from '../store'
import { isLimited, teachersOf } from '../lib/access'
import { MONTHLY_SESSION_LIMIT, currentMonthKey, monthKeyOf, ymd } from '../lib/dates'

function Block({ icon, title, items, empty }: { icon: string; title: string; items: string[]; empty: string }) {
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
  const { users, students, sessions, audit, lastLogins, appointments, userById } = useStore()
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

  const lastLogin = (id: string) => lastLogins ? lastLogins[id] : audit.find(a => a.category === 'giris' && a.actorId === id && a.action.startsWith('Giri'))?.at
  const inactive = users
    .filter(u => u.role === 'parent' && !u.archived && active.some(s => s.parentId === u.id))
    .map(u => ({ u, at: lastLogin(u.id) }))
    .filter(x => !x.at || Date.now() - new Date(x.at).getTime() > 14 * 86_400_000)
    .map(x => `${x.u.name}${x.at ? ` · son giriş ${Math.floor((Date.now() - new Date(x.at).getTime()) / 86_400_000)} gün önce` : ' · hiç giriş yapmadı'}`)

  // Dolu maddeler üstte; sorunsuz olanlar altta sönük ve sıkıştırılmış görünür.
  const blocks = [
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

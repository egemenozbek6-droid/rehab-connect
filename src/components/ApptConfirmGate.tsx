// Zorunlu seans onay kartı (yalnızca veli): cevap süresi açık, yanıtsız yakın bir seans varsa ekranı kaplar.
// Tek çıkış "Geleceğiz" ya da "Gelmeyeceğiz". Seansa 24 saat kalınca kart artık çıkmaz.
import { useState } from 'react'
import { useStore } from '../store'
import { useToast } from '../lib/toastContext'
import { fmtDate } from '../lib/dates'
import { minutesUntil, pendingForGate } from '../lib/apptRules'
import { useNow } from '../lib/useNow'
import type { Appointment } from '../types'

function GateCard({ a, position, total }: { a: Appointment; position: number; total: number }) {
  const { students, userById, respondAppt } = useStore()
  const toast = useToast()
  const now = useNow(30_000)
  const [busy, setBusy] = useState(false)
  const mins = minutesUntil(a, now) - 24 * 60 // cevap için kalan süre
  const student = students.find(s => s.id === a.studentId)
  const teacher = userById(a.teacherId)?.name
  const day = new Date(a.date + 'T12:00:00').toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' })
  const left = mins >= 60 ? `${Math.floor(mins / 60)} saat ${mins % 60} dk` : `${Math.max(mins, 0)} dk`

  const send = async (response: 'coming' | 'not_coming') => {
    setBusy(true)
    try {
      await respondAppt(a.id, response)
      toast(response === 'coming' ? 'Teşekkürler, sizi bekliyoruz.' : 'Haber verdiğiniz için teşekkürler. Kurum bilgilendirildi.')
    } catch (e) { toast(e instanceof Error ? e.message : 'Kaydedilemedi.', 'error') } finally { setBusy(false) }
  }

  return (
    <div className="gate-overlay">
      <div className="gate-card" role="alertdialog" aria-modal="true" aria-labelledby="gate-title">
        <div className="card-sub">{total > 1 ? `Yanıt bekleyen randevu ${position}/${total}` : 'Yanıt bekleyen randevu'}</div>
        <h2 id="gate-title" style={{ fontSize: 20, margin: '4px 0' }}>{student?.name ?? 'Randevu'}</h2>
        <p className="big-text" style={{ margin: '0 0 4px' }}>{day} · {a.time}</p>
        <div className="card-sub">{teacher ? `${teacher} · ` : ''}{fmtDate(a.date + 'T12:00:00')} · cevap için kalan: {left}</div>

        <div className="choice-row" style={{ marginTop: 14 }}>
          <button type="button" autoFocus disabled={busy} className="choice yes" style={{ padding: '16px 6px', fontSize: 16 }} onClick={() => void send('coming')}>✅ Geleceğiz</button>
          <button type="button" disabled={busy} className="choice no" style={{ padding: '16px 6px', fontSize: 16 }} onClick={() => void send('not_coming')}>❌ Gelmeyeceğiz</button>
        </div>
      </div>
    </div>
  )
}

export function ApptConfirmGate() {
  const { me, students, appointments } = useStore()
  const now = useNow(30_000)
  if (me?.role !== 'parent') return null
  const mine = new Set(students.filter(s => !s.archived && s.parentId === me.id).map(s => s.id))
  const pending = pendingForGate(appointments.filter(a => mine.has(a.studentId)), now)
  const current = pending[0]
  if (!current) return null
  return <GateCard key={current.id} a={current} position={1} total={pending.length} />
}

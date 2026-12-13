// Zorunlu seans onay kartı (yalnızca veli): önümüzdeki 24 saat içinde yanıtlanmamış planlı seans varsa
// uygulama açılınca ekranı kaplar. Kapatma düğmesi YOK; tek çıkış bir cevap vermektir.
// İstisna: seansa 2 saatten az kaldıysa (iptal zaten uygulamadan yapılamaz) kart "Geliyoruz" + "Kurumu arayın" ile
// birlikte kapatılabilir; gerçekten gelemeyecek veli uygulamada mahsur kalmaz.
import { useState } from 'react'
import { useStore } from '../store'
import { useToast } from '../lib/toastContext'
import { fmtDate } from '../lib/dates'
import { isCancelLocked, minutesUntil, pendingForGate } from '../lib/apptRules'
import { CancelReasonPicker, LockedNotice } from './ApptRespond'
import { useNow } from '../lib/useNow'
import type { Appointment, CancelReason } from '../types'

function GateCard({ a, position, total, onDismiss }: { a: Appointment; position: number; total: number; onDismiss: () => void }) {
  const { students, userById, respondAppt } = useStore()
  const toast = useToast()
  const now = useNow(30_000)
  const [step, setStep] = useState<'ask' | 'reason'>('ask')
  const [busy, setBusy] = useState(false)
  const locked = isCancelLocked(a, now)
  const mins = minutesUntil(a, now)
  const student = students.find(s => s.id === a.studentId)
  const teacher = userById(a.teacherId)?.name
  const day = new Date(a.date + 'T12:00:00').toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' })
  const left = mins >= 60 ? `${Math.floor(mins / 60)} saat ${mins % 60} dk` : `${Math.max(mins, 0)} dk`

  const send = async (response: 'coming' | 'not_coming', reason?: CancelReason, note?: string) => {
    setBusy(true)
    try {
      await respondAppt(a.id, response, { reason, note })
      toast(response === 'coming' ? 'Teşekkürler, sizi bekliyoruz.' : 'Haber verdiğiniz için teşekkürler. Kurum bilgilendirildi.')
    } catch (e) { toast(e instanceof Error ? e.message : 'Kaydedilemedi.', 'error') } finally { setBusy(false) }
  }

  return (
    <div className="gate-overlay">
      <div className="gate-card" role="alertdialog" aria-modal="true" aria-labelledby="gate-title">
        <div className="card-sub">{total > 1 ? `Yanıt bekleyen randevu ${position}/${total}` : 'Yanıt bekleyen randevu'}</div>
        <h2 id="gate-title" style={{ fontSize: 20, margin: '4px 0' }}>{student?.name ?? 'Randevu'}</h2>
        <p className="big-text" style={{ margin: '0 0 4px' }}>{day} · {a.time}</p>
        <div className="card-sub">{teacher ? `${teacher} · ` : ''}{fmtDate(a.date + 'T12:00:00')} · kalan süre: {left}</div>

        {step === 'ask' && (
          <>
            <div className="choice-row" style={{ marginTop: 14 }}>
              <button type="button" autoFocus disabled={busy} className="choice yes" style={{ padding: '16px 6px', fontSize: 16 }} onClick={() => void send('coming')}>✅ Geliyoruz</button>
              {!locked && <button type="button" disabled={busy} className="choice no" style={{ padding: '16px 6px', fontSize: 16 }} onClick={() => setStep('reason')}>❌ Gelemeyeceğiz</button>}
            </div>
            {locked && (
              <>
                <LockedNotice />
                <button type="button" className="btn btn-outline" style={{ marginTop: 10 }} onClick={onDismiss}>Şimdilik kapat</button>
              </>
            )}
          </>
        )}
        {step === 'reason' && !locked && <CancelReasonPicker busy={busy} onPick={(r, n) => void send('not_coming', r, n)} onBack={() => setStep('ask')} />}
        {step === 'reason' && locked && <LockedNotice />}
      </div>
    </div>
  )
}

export function ApptConfirmGate() {
  const { me, students, appointments } = useStore()
  const now = useNow(30_000)
  const [dismissed, setDismissed] = useState<string[]>([])
  if (me?.role !== 'parent') return null
  const mine = new Set(students.filter(s => !s.archived && s.parentId === me.id).map(s => s.id))
  const pending = pendingForGate(appointments.filter(a => mine.has(a.studentId)), now)
  // 2 saatten az kalanlar kapatılabilir; diğerleri yalnızca cevapla kapanır.
  const current = pending.find(a => !dismissed.includes(a.id))
  if (!current) return null
  return <GateCard key={current.id} a={current} position={pending.indexOf(current) + 1} total={pending.length} onDismiss={() => setDismissed(d => [...d, current.id])} />
}

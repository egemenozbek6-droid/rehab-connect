import { telHref } from '../lib/institution'
import { useState } from 'react'
import { useStore } from '../store'
import { useToast } from '../lib/toastContext'
import { Empty, Header, Segmented } from '../components/ui'
import { LockedNotice } from '../components/ApptRespond'
import { useNow } from '../lib/useNow'
import { cancelReasonLabel, isResponseLocked, isUnconfirmed, minutesUntil } from '../lib/apptRules'
import { teachersOf } from '../lib/access'
import { ymd } from '../lib/dates'
import type { Appointment, ApptStatus } from '../types'

export const APPT_LABEL: Record<ApptStatus, string> = { planned: 'Planlı', attended: 'Geldi', absent: 'Gelmedi', excused: 'Mazeretli', cancelled: 'İptal' }
const APPT_BADGE: Record<ApptStatus, string> = { planned: 'badge-blue', attended: 'badge-green', absent: 'badge-red', excused: 'badge-orange', cancelled: 'badge-gray' }
const BUTTONS: { status: ApptStatus; icon: string }[] = [{ status: 'attended', icon: '✅' }, { status: 'absent', icon: '❌' }, { status: 'excused', icon: '📝' }, { status: 'cancelled', icon: '🚫' }]

/** Veli: planlı randevuya cevap (Geleceğiz / Gelemeyeceğiz + sebep). Personel: cevabı rozet olarak görür. */
function ApptResponse({ a }: { a: Appointment }) {
  const { me, respondAppt } = useStore()
  const toast = useToast()
  const now = useNow(30_000)
  const [busy, setBusy] = useState(false)
  if (a.status !== 'planned') return null
  if (me?.role !== 'parent') {
    if (a.parentResponse === 'coming') return <div className="card-sub resp-yes" style={{ marginTop: 6 }}>✅ Veli onayladı (geliyor)</div>
    if (a.parentResponse === 'not_coming') return <div className="card-sub resp-no" style={{ marginTop: 6 }}>⚠️ Veli gelemeyeceğini bildirdi{a.cancelReason ? ` · ${cancelReasonLabel(a.cancelReason)}` : ''}{a.cancelNote ? ` — “${a.cancelNote}”` : ''}</div>
    return minutesUntil(a, now) > 0 ? <div className="card-sub" style={{ marginTop: 6 }}>⏳ Veli henüz yanıtlamadı</div> : null
  }
  if (minutesUntil(a, now) <= 0) return null
  const locked = isResponseLocked(a, now)
  const send = async (r: 'coming' | 'not_coming') => {
    setBusy(true)
    try { await respondAppt(a.id, r); toast(r === 'coming' ? 'Teşekkürler, sizi bekliyoruz.' : 'Haber verdiğiniz için teşekkürler. Kurum bilgilendirildi.') }
    catch (e) { toast(e instanceof Error ? e.message : 'Kaydedilemedi.', 'error') } finally { setBusy(false) }
  }
  return (
    <>
      {!locked && (
        <div className="choice-row" role="group" aria-label="Randevuya cevap">
          <button type="button" disabled={busy} className={'choice yes' + (a.parentResponse === 'coming' ? ' active' : '')} onClick={() => a.parentResponse !== 'coming' && void send('coming')}>✅ Geleceğiz</button>
          <button type="button" disabled={busy} className={'choice no' + (a.parentResponse === 'not_coming' ? ' active' : '')} onClick={() => a.parentResponse !== 'not_coming' && void send('not_coming')}>❌ Gelmeyeceğiz</button>
        </div>
      )}
      {a.parentResponse && <div className={'card-sub ' + (a.parentResponse === 'coming' ? 'resp-yes' : 'resp-no')} style={{ marginTop: 6 }}>Cevabınız: {a.parentResponse === 'coming' ? 'Geleceğiz' : 'Gelmeyeceğiz'}</div>}
      {locked && a.parentResponse !== 'not_coming' && <LockedNotice />}
    </>
  )
}

const mondayOf = (d: Date) => { const x = new Date(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); x.setHours(12, 0, 0, 0); return x }
const dayLabel = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' })

function AddForm({ onDone }: { onDone: () => void }) {
  const { me, students, userById, addAppointment } = useStore()
  const toast = useToast()
  const [studentId, setStudentId] = useState(students[0]?.id ?? '')
  const student = students.find(s => s.id === studentId)
  const [teacherId, setTeacherId] = useState('')
  const [date, setDate] = useState(ymd(new Date()))
  const [time, setTime] = useState('10:00')
  const [repeat, setRepeat] = useState(1)
  const [busy, setBusy] = useState(false)
  const teachers = student ? teachersOf(student) : []
  const effectiveTeacher = me?.role === 'teacher' ? me.id : teachers.includes(teacherId) ? teacherId : teachers[0] ?? ''

  const save = async () => {
    setBusy(true)
    try {
      await addAppointment({ studentId, teacherId: effectiveTeacher, date, time, repeatWeeks: repeat })
      toast(repeat > 1 ? `${repeat} haftalık randevu eklendi.` : 'Randevu eklendi.')
      onDone()
    } catch (e) { toast(e instanceof Error ? e.message : 'Eklenemedi.', 'error') } finally { setBusy(false) }
  }

  return (
    <div className="card">
      <div className="card-title">Yeni randevu</div>
      <label className="label" htmlFor="ap-s">Öğrenci</label>
      <select id="ap-s" className="input" value={studentId} onChange={e => setStudentId(e.target.value)}>{students.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
      {me?.role === 'admin' && (
        <>
          <label className="label" htmlFor="ap-t">Öğretmen</label>
          <select id="ap-t" className="input" value={effectiveTeacher} onChange={e => setTeacherId(e.target.value)}>{teachers.map(id => <option key={id} value={id}>{userById(id)?.name ?? id}</option>)}</select>
        </>
      )}
      <label className="label" htmlFor="ap-d">Tarih</label>
      <input id="ap-d" className="input" type="date" value={date} onChange={e => setDate(e.target.value)} />
      <label className="label" htmlFor="ap-h">Saat</label>
      <input id="ap-h" className="input" type="time" value={time} onChange={e => setTime(e.target.value)} />
      <label className="label" htmlFor="ap-r">Tekrar</label>
      <select id="ap-r" className="input" value={repeat} onChange={e => setRepeat(Number(e.target.value))}>
        <option value={1}>Sadece bir kez</option><option value={4}>Her hafta, 4 hafta</option><option value={8}>Her hafta, 8 hafta</option><option value={12}>Her hafta, 12 hafta</option>
      </select>
      <button className="btn btn-primary" disabled={busy || !studentId || !effectiveTeacher || !date || !time} onClick={save}>{busy ? 'Ekleniyor…' : 'Randevu ekle'}</button>
    </div>
  )
}

export function CalendarScreen() {
  const { me, students, appointments, userById, setApptStatus } = useStore()
  const toast = useToast()
  const [week, setWeek] = useState(() => mondayOf(new Date()))
  const [teacherFilter, setTeacherFilter] = useState('all')
  const [adding, setAdding] = useState(false)
  const [view, setView] = useState<'all' | 'unconfirmed'>('all')
  const now = useNow(60_000)
  if (!me) return null

  const canEdit = me.role === 'admin' || me.role === 'teacher'
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(week); d.setDate(d.getDate() + i); return ymd(d) })
  const sName = (id: string) => students.find(s => s.id === id)?.name ?? userById(id)?.name ?? '—'
  const teacherIds = [...new Set(appointments.map(a => a.teacherId))]
  const byTeacher = (a: Appointment) => teacherFilter === 'all' || a.teacherId === teacherFilter
  // Teyitsiz: cevap süresi doldu, veli yanıtlamadı (hafta seçiciden bağımsız, yalnızca yönetici)
  const unconfirmed = me.role === 'admin' ? appointments.filter(a => isUnconfirmed(a, now) && byTeacher(a)) : []
  const showUnconfirmed = view === 'unconfirmed' && me.role === 'admin'
  const inWeek = showUnconfirmed ? unconfirmed : appointments.filter(a => a.date >= days[0] && a.date <= days[6] && byTeacher(a))
  const shownDays = showUnconfirmed ? [...new Set(unconfirmed.map(a => a.date))].sort() : days
  const n = (st: ApptStatus) => inWeek.filter(a => a.status === st).length
  const move = (delta: number) => setWeek(w => { const d = new Date(w); d.setDate(d.getDate() + delta); return d })
  const mark = async (id: string, status: ApptStatus) => { try { await setApptStatus(id, status) } catch (e) { toast(e instanceof Error ? e.message : 'Kaydedilemedi.', 'error') } }

  return (
    <>
      <Header title={me.role === 'parent' ? 'Randevularımız' : 'Randevu Takvimi'} role={me.role} />
      <div className="content">
        <div className="quick" style={{ gridTemplateColumns: '1fr 2fr 1fr' }}>
          <button onClick={() => move(-7)} aria-label="Önceki hafta"><span>‹</span>Önceki</button>
          <button onClick={() => setWeek(mondayOf(new Date()))}><span>📅</span>{dayLabel(days[0]).replace(/^[^ ]+ /, '')} – {dayLabel(days[6]).replace(/^[^ ]+ /, '')}</button>
          <button onClick={() => move(7)} aria-label="Sonraki hafta"><span>›</span>Sonraki</button>
        </div>
        {canEdit && <button className="btn btn-primary" style={{ marginBottom: 10 }} onClick={() => setAdding(a => !a)}>{adding ? 'Formu kapat' : '➕ Randevu ekle'}</button>}
        {adding && <AddForm onDone={() => setAdding(false)} />}
        {me.role === 'admin' && <Segmented value={view} onChange={setView} options={[{ value: 'all', label: 'Tüm randevular' }, { value: 'unconfirmed', label: `⏳ Teyitsiz (${unconfirmed.length})` }]} />}
        {(me.role === 'admin' || me.role === 'counselor') && (
          <select className="input" aria-label="Öğretmene göre" value={teacherFilter} onChange={e => setTeacherFilter(e.target.value)}>
            <option value="all">Tüm öğretmenler</option>
            {teacherIds.map(id => <option key={id} value={id}>{userById(id)?.name ?? id}</option>)}
          </select>
        )}
        {showUnconfirmed && <div className="card-sub" style={{ marginBottom: 8 }}>Seansa 24 saatten az kaldı ve veli yanıtlamadı: {inWeek.length} randevu. Velileri arayıp teyit alabilirsiniz.</div>}
        {!showUnconfirmed && <div className="card-sub" style={{ marginBottom: 8 }}>Bu hafta: {inWeek.length} randevu · {n('attended')} geldi · {n('absent')} gelmedi · {n('excused')} mazeretli · {n('cancelled')} iptal</div>}
        {inWeek.length === 0 && (showUnconfirmed ? <Empty icon="✅" title="Teyitsiz randevu yok" hint="Yaklaşan seansların hepsi yanıtlanmış." /> : <Empty icon="📅" title="Bu hafta randevu yok" hint={canEdit ? 'Yukarıdan randevu ekleyebilirsiniz.' : 'Öğretmen randevu eklediğinde burada görünür.'} />)}
        {shownDays.map(day => {
          const list = inWeek.filter(a => a.date === day).sort((a, b) => a.time.localeCompare(b.time))
          if (list.length === 0) return null
          return (
            <div key={day}>
              <h3 className="section-heading">{dayLabel(day)}{day === ymd(new Date()) ? ' · bugün' : ''}</h3>
              {list.map(a => (
                <div className="card" key={a.id}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div><div className="card-title">{a.time} · {sName(a.studentId)}</div>{me.role !== 'teacher' && <div className="card-sub">{userById(a.teacherId)?.name ?? '—'}</div>}</div>
                    <span className={'badge ' + APPT_BADGE[a.status]} style={{ marginLeft: 'auto' }}>{APPT_LABEL[a.status]}</span>
                  </div>
                  <ApptResponse a={a} />
                  {showUnconfirmed && (() => {
                    const parent = userById(students.find(x => x.id === a.studentId)?.parentId ?? '')
                    return parent?.phone
                      ? <a className="btn btn-outline btn-sm" style={{ marginTop: 8, textDecoration: 'none' }} href={telHref(parent.phone)}>📞 {parent.name} · {parent.phone}</a>
                      : <div className="card-sub" style={{ marginTop: 6 }}>{parent?.name ?? 'Veli'}: telefon kayıtlı değil</div>
                  })()}
                  {canEdit && (
                    <div className="btn-row" style={{ marginTop: 8 }}>
                      {BUTTONS.map(b => <button key={b.status} className={'btn btn-sm ' + (a.status === b.status ? 'btn-primary' : 'btn-outline')} onClick={() => mark(a.id, b.status)}>{b.icon} {APPT_LABEL[b.status]}</button>)}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )
        })}
      </div>
    </>
  )
}

/** Veli ana sayfası için: çocuğun yaklaşan randevuları. */
export function UpcomingAppointments({ studentId, onAll }: { studentId: string; onAll: () => void }) {
  const { appointments, userById } = useStore()
  const today = ymd(new Date())
  const next = appointments.filter(a => a.studentId === studentId && a.status === 'planned' && a.date >= today).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).slice(0, 3)
  return (
    <div className="card">
      <div className="card-title">📅 Yaklaşan randevular</div>
      {next.length === 0 && <div className="card-sub">Planlı randevu yok.</div>}
      {next.map(a => (
        <div key={a.id} style={{ marginBottom: 10 }}>
          <div className="card-sub big-text" style={{ fontSize: 16, marginBottom: 0 }}>{dayLabel(a.date)} · {a.time} · {userById(a.teacherId)?.name ?? ''}</div>
          <ApptResponse a={a} />
        </div>
      ))}
      <button className="btn btn-outline" style={{ marginTop: 8 }} onClick={onAll}>Tüm randevular</button>
    </div>
  )
}

/** Öğretmen devri: bir öğretmenin tüm öğrencilerini ve ileri tarihli randevularını başka öğretmene aktarır. */
export function TransferScreen({ onBack }: { onBack: () => void }) {
  const { users, students, appointments, transferTeacher } = useStore()
  const toast = useToast()
  const teachers = users.filter(u => u.role === 'teacher' && !u.archived)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [picked, setPicked] = useState<string[]>([])
  const candidates = students.filter(s => !s.archived && from && teachersOf(s).includes(from))
  const moving = candidates.filter(s => picked.includes(s.id))
  const future = appointments.filter(a => a.teacherId === from && a.status === 'planned' && a.date >= ymd(new Date()) && moving.some(s => s.id === a.studentId))

  const setFromAndReset = (id: string) => {
    setFrom(id)
    setConfirm(false)
    const ids = students.filter(s => !s.archived && id && teachersOf(s).includes(id)).map(s => s.id)
    setPicked(ids) // varsayılan: hepsi seçili; istenmeyenler kaldırılır
  }

  const toggle = (id: string) => {
    setConfirm(false)
    setPicked(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])
  }

  const allSelected = candidates.length > 0 && candidates.every(s => picked.includes(s.id))
  const toggleAll = () => {
    setConfirm(false)
    setPicked(allSelected ? [] : candidates.map(s => s.id))
  }

  const run = async () => {
    try {
      const r = await transferTeacher(from, to, picked)
      toast(`Devir tamamlandı: ${r.students} öğrenci, ${r.appointments} randevu.`)
      setFrom(''); setTo(''); setConfirm(false); setPicked([])
    } catch (e) { toast(e instanceof Error ? e.message : 'Devir yapılamadı.', 'error') }
  }
  return (
    <>
      <Header title="Öğretmen Devri" role="admin" onBack={onBack} />
      <div className="content">
        <div className="card-sub" style={{ marginBottom: 8 }}>
          İstediğiniz öğrencileri seçip başka öğretmene aktarın. Geçmiş seanslar eski öğretmenin adıyla kalır; seçilen öğrencilerin ileri randevuları da taşınır.
        </div>
        <label className="label" htmlFor="tf">Devreden öğretmen</label>
        <select id="tf" className="input" value={from} onChange={e => setFromAndReset(e.target.value)}>
          <option value="">Seçin…</option>
          {teachers.map(t => <option key={t.id} value={t.id}>{t.name}{t.title ? ` · ${t.title}` : ''}</option>)}
        </select>
        <label className="label" htmlFor="tt">Devralan öğretmen</label>
        <select id="tt" className="input" value={to} onChange={e => { setTo(e.target.value); setConfirm(false) }}>
          <option value="">Seçin…</option>
          {teachers.filter(t => t.id !== from).map(t => <option key={t.id} value={t.id}>{t.name}{t.title ? ` · ${t.title}` : ''}</option>)}
        </select>
        {from && (
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <div className="card-title" style={{ margin: 0 }}>{moving.length}/{candidates.length} öğrenci seçili · {future.length} randevu</div>
              <button type="button" className="btn btn-outline btn-sm" onClick={toggleAll}>{allSelected ? 'Hiçbiri' : 'Tümü'}</button>
            </div>
            {candidates.length === 0 && <div className="card-sub">Bu öğretmene atanmış aktif öğrenci yok.</div>}
            {candidates.map(s => (
              <label key={s.id} className="check-line" style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '6px 0' }}>
                <input type="checkbox" checked={picked.includes(s.id)} onChange={() => toggle(s.id)} />
                <span>{s.name}</span>
              </label>
            ))}
          </div>
        )}
        {!confirm
          ? <button className="btn btn-primary" disabled={!from || !to || moving.length === 0} onClick={() => setConfirm(true)}>Devret</button>
          : <button className="btn btn-primary" onClick={() => void run()}>Evet, {moving.length} öğrenciyi devret</button>}
      </div>
    </>
  )
}

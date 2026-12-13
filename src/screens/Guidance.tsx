import { useMemo, useState } from 'react'
import { useStore } from '../store'
import { CounselorAttention } from './Attention'
import { Quick, Tiles, DashHero, todayLabel } from '../components/Dash'
import { Avatar, Empty, Field, Header, Segmented, Sheet } from '../components/ui'
import { fmtDate, currentMonthKey, monthKeyOf } from '../lib/dates'
import { useToast } from '../lib/toastContext'
import type { GuidanceKind, GuidanceNote } from '../types'

export const guidanceKinds: { value: GuidanceKind; label: string; icon: string; hint: string }[] = [
  { value: 'aile', label: 'Aile görüşmesi', icon: '👪', hint: 'Veli ile yapılan görüşme, aile eğitimi/danışmanlık' },
  { value: 'degerlendirme', label: 'Gelişim değerlendirmesi', icon: '📈', hint: 'Gelişim ölçeği, ölçme-değerlendirme sonucu' },
  { value: 'bep', label: 'BEP değerlendirmesi', icon: '🎯', hint: 'Bireyselleştirilmiş eğitim programı hedefleri/toplantısı' },
  { value: 'okul', label: 'Okul / kurum iş birliği', icon: '🏫', hint: 'Okul rehberlik servisi, RAM, doktor ile iletişim' },
  { value: 'yonlendirme', label: 'Yönlendirme', icon: '🧭', hint: 'Başka kuruma/uzmana yönlendirme' },
  { value: 'diger', label: 'Diğer', icon: '📝', hint: 'Diğer rehberlik notları' },
]
const kindOf = (k: GuidanceKind) => guidanceKinds.find(x => x.value === k) ?? guidanceKinds[5]
const todayIso = () => new Date().toLocaleDateString('sv-SE')

export function GuidanceForm({ studentId, onClose }: { studentId?: string; onClose: () => void }) {
  const { students, addGuidance, userById } = useStore()
  const toast = useToast()
  const [q, setQ] = useState('')
  const [sid, setSid] = useState(studentId ?? '')
  const [kind, setKind] = useState<GuidanceKind>('aile')
  const [note, setNote] = useState('')
  const [followUp, setFollowUp] = useState('')
  const [toParent, setToParent] = useState(false)
  const [toTeachers, setToTeachers] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const matches = useMemo(() => {
    const term = q.trim().toLocaleLowerCase('tr-TR')
    return students.filter(s => !s.archived && (!term || `${s.name} ${userById(s.parentId)?.name ?? ''}`.toLocaleLowerCase('tr-TR').includes(term))).slice(0, 8)
  }, [students, q, userById])
  const picked = students.find(s => s.id === sid)

  const submit = async () => {
    setBusy(true); setError('')
    try {
      await addGuidance({ studentId: sid, kind, note, followUpDate: followUp || undefined, sharedWithParent: toParent, sharedWithTeachers: toTeachers })
      toast('Rehberlik kaydı eklendi.')
      onClose()
    } catch (e) { setError(e instanceof Error ? e.message : 'Kaydedilemedi.') } finally { setBusy(false) }
  }

  return (
    <Sheet title="Yeni rehberlik kaydı" onClose={onClose}>
      {!studentId && (picked ? (
        <div className="card"><div className="student-row"><Avatar name={picked.name} /><div className="student-row-main"><div className="card-title">{picked.name}</div></div><button className="btn btn-outline btn-sm" onClick={() => setSid('')}>Değiştir</button></div></div>
      ) : (
        <>
          <Field label="Öğrenci ara"><input className="input" value={q} onChange={e => setQ(e.target.value)} placeholder="Öğrenci veya veli adı…" autoFocus /></Field>
          {matches.map(s => (
            <button className="thread-row" key={s.id} onClick={() => setSid(s.id)}><Avatar name={s.name} /><div className="thread-row-main"><strong>{s.name}</strong><small className="thread-row-people">Veli: {userById(s.parentId)?.name ?? '—'}</small></div></button>
          ))}
        </>
      ))}
      {(studentId || picked) && (
        <>
          <Field label="Kayıt türü">
            <select className="input" value={kind} onChange={e => setKind(e.target.value as GuidanceKind)}>{guidanceKinds.map(k => <option key={k.value} value={k.value}>{k.icon} {k.label}</option>)}</select>
          </Field>
          <p className="card-sub" style={{ marginTop: -6, marginBottom: 10 }}>{kindOf(kind).hint}</p>
          <Field label="Not"><textarea className="input" rows={5} value={note} onChange={e => setNote(e.target.value)} placeholder="Görüşme / değerlendirme özeti…" /></Field>
          <Field label="Takip tarihi (isteğe bağlı)"><input className="input" type="date" min={todayIso()} value={followUp} onChange={e => setFollowUp(e.target.value)} /></Field>
          <label className="check-line"><input type="checkbox" checked={toTeachers} onChange={e => setToTeachers(e.target.checked)} /> Öğrencinin öğretmenleriyle paylaş</label>
          <label className="check-line"><input type="checkbox" checked={toParent} onChange={e => setToParent(e.target.checked)} /> Veliyle paylaş (veli uygulamasında görünür)</label>
          <p className="card-sub">İşaretlemezseniz kayıt yalnızca rehber ve yönetici tarafından görülür.</p>
          {error && <p className="form-warning" role="alert">{error}</p>}
          <button className="btn btn-primary" disabled={busy || !sid || !note.trim()} onClick={submit}>{busy ? 'Kaydediliyor…' : 'Kaydet'}</button>
        </>
      )}
    </Sheet>
  )
}

export function GuidanceItem({ g, studentName, canManage }: { g: GuidanceNote; studentName?: string; canManage: boolean }) {
  const { completeGuidance, setArchived } = useStore()
  const toast = useToast()
  const k = kindOf(g.kind)
  const overdue = g.followUpDate && !g.followUpDone && g.followUpDate < todayIso()
  const act = async (fn: () => Promise<void>) => { try { await fn() } catch (e) { toast(e instanceof Error ? e.message : 'İşlem başarısız.', 'error') } }
  return (
    <div className={'card' + (g.archived ? ' is-archived' : '')}>
      <div className="card-sub">{k.icon} <strong>{k.label}</strong>{studentName ? ` · ${studentName}` : ''} · {fmtDate(g.createdAt)} · {g.authorName}</div>
      <p style={{ whiteSpace: 'pre-wrap', margin: '6px 0', overflowWrap: 'anywhere' }}>{g.note}</p>
      <div className="chips" style={{ justifyContent: 'flex-start', marginBottom: 0 }}>
        {g.followUpDate && <span className={'badge ' + (g.followUpDone ? 'badge-green' : overdue ? 'badge-orange' : 'badge-blue')}>{g.followUpDone ? '✓ Takip tamam' : `${overdue ? '⚠ Gecikti · ' : 'Takip · '}${fmtDate(g.followUpDate)}`}</span>}
        {g.sharedWithTeachers && <span className="badge badge-blue">Öğretmenle paylaşıldı</span>}
        {g.sharedWithParent && <span className="badge badge-green">Veliyle paylaşıldı</span>}
        {!g.sharedWithTeachers && !g.sharedWithParent && <span className="badge badge-orange">🔒 Sadece rehber/yönetici</span>}
      </div>
      {canManage && (
        <div className="btn-row" style={{ marginTop: 8 }}>
          {g.followUpDate && !g.followUpDone && <button className="btn btn-primary btn-sm" onClick={() => act(() => completeGuidance(g.id))}>Takibi tamamla</button>}
          <button className="btn btn-outline btn-sm" onClick={() => act(() => setArchived('guidance', g.id, !g.archived))}>{g.archived ? 'Geri al' : 'Arşivle'}</button>
        </div>
      )}
    </div>
  )
}

/** Bir öğrencinin rehberlik kayıtları (arşiv ekranında kullanılır). */
export function GuidanceList({ studentId }: { studentId: string }) {
  const { me, guidance } = useStore()
  const [adding, setAdding] = useState(false)
  const canManage = me?.role === 'counselor' || me?.role === 'admin'
  const list = guidance.filter(g => g.studentId === studentId)
  return (
    <>
      <h3 className="section-heading">📝 Rehberlik kayıtları ({list.length})</h3>
      {canManage && <button className="btn btn-outline btn-sm" style={{ marginBottom: 10 }} onClick={() => setAdding(true)}>+ Kayıt ekle</button>}
      {list.length === 0 && <p className="card-sub">Bu öğrenci için kayıt yok.</p>}
      {list.map(g => <GuidanceItem key={g.id} g={g} canManage={canManage} />)}
      {adding && <GuidanceForm studentId={studentId} onClose={() => setAdding(false)} />}
    </>
  )
}

/** Rehber "Kayıtlar" sekmesi: tüm kayıtlar, tür ve takip filtresi. */
export function GuidanceScreen() {
  const { me, guidance, students } = useStore()
  const [adding, setAdding] = useState(false)
  const [filter, setFilter] = useState<'all' | 'follow' | GuidanceKind>('all')
  const [q, setQ] = useState('')
  const nameOf = (id: string) => students.find(s => s.id === id)?.name ?? '—'
  const term = q.trim().toLocaleLowerCase('tr-TR')
  const list = guidance.filter(g => (filter === 'all' || (filter === 'follow' ? g.followUpDate && !g.followUpDone : g.kind === filter)) && (!term || `${nameOf(g.studentId)} ${g.note}`.toLocaleLowerCase('tr-TR').includes(term)))
  if (!me) return null
  const canManage = me.role === 'counselor' || me.role === 'admin'
  return (
    <>
      <Header title="Rehberlik Kayıtları" role={me.role} />
      <div className="content">
        {canManage && <button className="btn btn-primary" style={{ marginBottom: 12 }} onClick={() => setAdding(true)}>+ Yeni kayıt</button>}
        <input className="input" type="search" placeholder="Öğrenci veya notta ara…" value={q} onChange={e => setQ(e.target.value)} />
        <div className="chips" style={{ justifyContent: 'flex-start' }}>
          <button className={'chip' + (filter === 'all' ? ' active' : '')} onClick={() => setFilter('all')}>Tümü</button>
          <button className={'chip' + (filter === 'follow' ? ' active' : '')} onClick={() => setFilter('follow')}>⏰ Takip bekleyen</button>
          {guidanceKinds.map(k => <button key={k.value} className={'chip' + (filter === k.value ? ' active' : '')} onClick={() => setFilter(k.value)}>{k.icon} {k.label}</button>)}
        </div>
        {list.length === 0 && <Empty icon="📝" title="Kayıt bulunamadı" hint="Aile görüşmesi, BEP ve değerlendirme notlarını buraya ekleyin." />}
        {list.slice(0, 60).map(g => <GuidanceItem key={g.id} g={g} studentName={nameOf(g.studentId)} canManage={canManage} />)}
        {list.length > 60 && <p className="card-sub">İlk 60 kayıt gösteriliyor, aramayı daraltın.</p>}
      </div>
      {adding && <GuidanceForm onClose={() => setAdding(false)} />}
    </>
  )
}

export function CounselorHome({ onGo }: { onGo: (tab: 'archive' | 'guidance' | 'messages' | 'report' | 'calendar' | 'files' | 'register') => void }) {
  const { me, students, guidance, sessions, unreadCount } = useStore()
  const [adding, setAdding] = useState(false)
  const [view, setView] = useState<'follow' | 'nonote'>('follow')
  const active = students.filter(s => !s.archived)
  const thisMonth = guidance.filter(g => monthKeyOf(g.createdAt) === currentMonthKey())
  const follow = guidance.filter(g => g.followUpDate && !g.followUpDone).sort((a, b) => (a.followUpDate ?? '').localeCompare(b.followUpDate ?? ''))
  const overdue = follow.filter(g => (g.followUpDate ?? '') < todayIso())
  const noted = new Set(guidance.map(g => g.studentId))
  const noNote = active.filter(s => !noted.has(s.id))
  const nameOf = (id: string) => students.find(s => s.id === id)?.name ?? '—'
  if (!me) return null
  return (
    <>
      <Header title="Panel" role="counselor" />
      <div className="content">
        <DashHero title={`Merhaba, ${me.name.split(' ')[0]} 👋`} subtitle={`${todayLabel()} · Bu ay ${sessions.filter(s => monthKeyOf(s.createdAt) === currentMonthKey()).length} seans girildi`} />
        <Tiles items={[
          { icon: '🧒', label: 'Öğrenci', value: active.length },
          { icon: '📝', label: 'Bu ay kayıt', value: thisMonth.length },
          { icon: '⏰', label: 'Takip bekleyen', value: follow.length },
          { icon: '⚠️', label: 'Geciken takip', value: overdue.length },
        ]} />
        <Quick items={[
          { icon: '➕', label: 'Yeni kayıt', onClick: () => setAdding(true) },
          { icon: '🗂️', label: 'Öğrenciler', onClick: () => onGo('archive') },
          { icon: '💬', label: 'Mesajlar', onClick: () => onGo('messages'), badge: unreadCount() },
          { icon: '📄', label: 'Rapor', onClick: () => onGo('report') },
          { icon: '📅', label: 'Takvim', onClick: () => onGo('calendar') },
          { icon: '📋', label: 'Öğrenci dosyası', onClick: () => onGo('files') },
          { icon: '🆕', label: 'Öğrenci kaydı', onClick: () => onGo('register') },
        ]} />
        <CounselorAttention />
        <Segmented value={view} onChange={setView} options={[{ value: 'follow', label: `Takip (${follow.length})` }, { value: 'nonote', label: `Kaydı olmayan (${noNote.length})` }]} />
        {view === 'follow' && (follow.length === 0 ? <Empty icon="✅" title="Bekleyen takip yok" /> : follow.slice(0, 10).map(g => <GuidanceItem key={g.id} g={g} studentName={nameOf(g.studentId)} canManage />))}
        {view === 'nonote' && (
          <div className="card">
            <p className="card-sub" style={{ marginBottom: 8 }}>Hiç rehberlik kaydı girilmemiş öğrenciler (ilk 15):</p>
            {noNote.slice(0, 15).map(s => <div className="list-item" key={s.id}><span>{s.name}</span></div>)}
            {noNote.length === 0 && <p className="card-sub">Her öğrencinin en az bir kaydı var.</p>}
          </div>
        )}
      </div>
      {adding && <GuidanceForm onClose={() => setAdding(false)} />}
    </>
  )
}

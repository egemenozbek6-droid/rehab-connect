import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../store'
import { Lightbox, MediaThumb } from '../components/MediaViews'
import { SessionCard } from '../components/SessionCard'
import { Avatar, Empty, Field, Header, Segmented, Sheet, roleName } from '../components/ui'
import { currentMonthKey, fmtDateTime, monthKeyOf } from '../lib/dates'
import { storageEstimate } from '../lib/idb'
import { formatSize } from '../lib/media'
import { useToast } from '../lib/toastContext'
import type { AuditCategory, Media, Student, User } from '../types'

const categoryLabel: Record<AuditCategory, string> = { giris: 'Giriş', mesaj: 'Mesaj', seans: 'Seans', medya: 'Medya', yonetim: 'Yönetim' }

export function AdminHome({ onAudit, onGallery }: { onAudit: () => void; onGallery: () => void }) {
  const { users, students, sessions, media, audit, announce } = useStore()
  const toast = useToast()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)

  const stats = useMemo(() => {
    const activeMedia = media.filter(m => !m.archived)
    return {
      teachers: users.filter(u => u.role === 'teacher' && !u.archived).length,
      parents: users.filter(u => u.role === 'parent' && !u.archived).length,
      students: students.filter(s => !s.archived).length,
      sessionsThisMonth: sessions.filter(s => !s.archived && monthKeyOf(s.createdAt) === currentMonthKey()).length,
      media: activeMedia.length,
      mediaSize: media.reduce((sum, m) => sum + m.size, 0),
    }
  }, [users, students, sessions, media])

  const send = async () => {
    setBusy(true)
    try {
      await announce(text)
      setText('')
      toast('Duyuru tüm veli ve öğretmenlere yayınlandı.')
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Duyuru gönderilemedi.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Header title="Yönetici Paneli" role="admin" />
      <div className="content">
        <div className="stat-grid">
          <div className="stat"><strong>{stats.teachers}</strong><span>Öğretmen</span></div>
          <div className="stat"><strong>{stats.parents}</strong><span>Veli</span></div>
          <div className="stat"><strong>{stats.students}</strong><span>Öğrenci</span></div>
          <div className="stat"><strong>{stats.sessionsThisMonth}</strong><span>Bu ay seans</span></div>
        </div>
        <button className="audit-entry" onClick={onGallery}>
          <span className="audit-entry-icon">🖼️</span>
          <span><strong>Medya arşivi</strong><small>{stats.media} dosya · {formatSize(stats.mediaSize)}</small></span>
        </button>

        <h3 className="section-heading">Duyuru yayınla</h3>
        <div className="card">
          <textarea className="input" rows={2} placeholder="Tüm veli ve öğretmenlere görünecek duyuru…" value={text} onChange={event => setText(event.target.value)} />
          <button className="btn btn-primary" disabled={busy || !text.trim()} onClick={send}>{busy ? 'Yayınlanıyor…' : 'Duyuruyu yayınla'}</button>
        </div>

        <h3 className="section-heading">Son aktiviteler</h3>
        <div className="card activity">
          {audit.filter(a => a.category !== 'giris').slice(0, 8).map(entry => (
            <div className="activity-row" key={entry.id}>
              <span className={'dot dot-' + entry.category} aria-hidden="true" />
              <div>
                <strong>{entry.action}</strong>
                <small>{entry.actorName} · {fmtDateTime(entry.at)}</small>
                {entry.detail && <p>{entry.detail}</p>}
              </div>
            </div>
          ))}
        </div>
        <button className="btn btn-outline" onClick={onAudit}>Tüm aktiviteleri gör</button>
      </div>
    </>
  )
}

export function AdminGallery() {
  const { media, students, userById } = useStore()
  const [studentId, setStudentId] = useState('')
  const [kind, setKind] = useState<'' | 'image' | 'video'>('')
  const [showArchived, setShowArchived] = useState(false)
  const [open, setOpen] = useState<Media | null>(null)
  const [usage, setUsage] = useState<{ usage: number; quota: number } | null>(null)

  useEffect(() => {
    void storageEstimate().then(setUsage)
  }, [media.length])

  const filtered = media.filter(m => (!studentId || m.studentId === studentId) && (!kind || m.kind === kind) && (showArchived || !m.archived))
  const nameOf = (id: string) => students.find(s => s.id === id)?.name ?? '—'
  const total = media.reduce((sum, m) => sum + m.size, 0)

  return (
    <>
      <Header title="Medya Arşivi" role="admin" />
      <div className="content">
        <div className="session-limit" role="note">
          <strong>{media.length} dosya · {formatSize(total)}</strong>
          <span>
            Veriler bu cihazın tarayıcısında saklanıyor.{usage ? ` Cihaz depolama kullanımı: ${formatSize(usage.usage)} / ${formatSize(usage.quota)}.` : ''} Çok kullanıcılı ve yedekli depolama için sunucu aşamasına geçilmeli.
          </span>
        </div>
        <div className="filters">
          <select className="input" value={studentId} onChange={event => setStudentId(event.target.value)} aria-label="Öğrenci filtresi">
            <option value="">Tüm öğrenciler</option>
            {students.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <select className="input" value={kind} onChange={event => setKind(event.target.value as '' | 'image' | 'video')} aria-label="Tür filtresi">
            <option value="">Fotoğraf + video</option>
            <option value="image">Yalnızca fotoğraf</option>
            <option value="video">Yalnızca video</option>
          </select>
        </div>
        <label className="check-line"><input type="checkbox" checked={showArchived} onChange={event => setShowArchived(event.target.checked)} /> Arşivlenenleri de göster</label>

        {filtered.length === 0 && <Empty icon="🖼️" title="Medya bulunamadı" hint="Öğretmen ve veliler fotoğraf veya video gönderdikçe burada toplanır." />}
        <div className="gallery">
          {filtered.map(item => (
            <figure className="gallery-item" key={item.id}>
              <MediaThumb media={item} onOpen={setOpen} />
              <figcaption>
                <strong>{nameOf(item.studentId)}</strong>
                <span>{item.senderName} ({roleName(userById(item.senderId)?.role ?? 'system')})</span>
                <span>{fmtDateTime(item.createdAt)}</span>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
      {open && <Lightbox media={open} onClose={() => setOpen(null)} />}
    </>
  )
}

type ManageTab = 'students' | 'teachers' | 'parents'

export function AdminManage() {
  const { users, students, monthlyCount, setArchived, userById } = useStore()
  const toast = useToast()
  const [tab, setTab] = useState<ManageTab>('students')
  const [form, setForm] = useState<{ kind: ManageTab; id?: string } | null>(null)

  const archive = async (kind: 'user' | 'student', id: string, archived: boolean) => {
    try {
      await setArchived(kind, id, archived)
      toast(archived ? 'Arşivlendi. Geri almak için listeden açabilirsiniz.' : 'Geri alındı.')
    } catch (error) {
      toast(error instanceof Error ? error.message : 'İşlem başarısız.', 'error')
    }
  }

  const teachers = users.filter(u => u.role === 'teacher')
  const parents = users.filter(u => u.role === 'parent')

  return (
    <>
      <Header title="Yönetim" role="admin" />
      <div className="content">
        <Segmented value={tab} onChange={setTab} options={[{ value: 'students', label: 'Öğrenciler' }, { value: 'teachers', label: 'Öğretmenler' }, { value: 'parents', label: 'Veliler' }]} />
        <button className="btn btn-primary" style={{ marginBottom: 12 }} onClick={() => setForm({ kind: tab })}>
          + {tab === 'students' ? 'Yeni öğrenci' : tab === 'teachers' ? 'Yeni öğretmen' : 'Yeni veli'}
        </button>

        {tab === 'students' && students.map(student => (
          <div className={'card' + (student.archived ? ' is-archived' : '')} key={student.id}>
            <div className="student-row">
              <Avatar name={student.name} />
              <div className="student-row-main">
                <div className="card-title">{student.name} · {student.age} yaş</div>
                <div className="card-sub">Veli: {userById(student.parentId)?.name ?? '—'} · Öğretmen: {userById(student.teacherId)?.name ?? '—'}</div>
                <div className="card-sub">Bu ay {monthlyCount(student.id)} seans{student.archived ? ' · arşivli' : ''}</div>
              </div>
            </div>
            <div className="btn-row" style={{ marginTop: 10 }}>
              <button className="btn btn-outline btn-sm" onClick={() => setForm({ kind: 'students', id: student.id })}>Düzenle</button>
              <button className="btn btn-outline btn-sm" onClick={() => archive('student', student.id, !student.archived)}>{student.archived ? 'Geri al' : 'Arşivle'}</button>
            </div>
          </div>
        ))}

        {tab === 'teachers' && teachers.map(user => (
          <UserRow key={user.id} user={user} subtitle={`${user.title ?? 'Öğretmen'} · ${students.filter(s => s.teacherId === user.id && !s.archived).length} öğrenci`} onEdit={() => setForm({ kind: 'teachers', id: user.id })} onArchive={() => archive('user', user.id, !user.archived)} />
        ))}

        {tab === 'parents' && parents.map(user => (
          <UserRow key={user.id} user={user} subtitle={`Çocuk: ${students.filter(s => s.parentId === user.id).map(s => s.name).join(', ') || 'bağlı değil'}`} onEdit={() => setForm({ kind: 'parents', id: user.id })} onArchive={() => archive('user', user.id, !user.archived)} />
        ))}
      </div>

      {form && form.kind === 'students' && <StudentForm existing={students.find(s => s.id === form.id)} onClose={() => setForm(null)} />}
      {form && form.kind !== 'students' && <UserForm role={form.kind === 'teachers' ? 'teacher' : 'parent'} existing={users.find(u => u.id === form.id)} onClose={() => setForm(null)} />}
    </>
  )
}

function UserRow({ user, subtitle, onEdit, onArchive }: { user: User; subtitle: string; onEdit: () => void; onArchive: () => void }) {
  return (
    <div className={'card' + (user.archived ? ' is-archived' : '')}>
      <div className="student-row">
        <Avatar name={user.name} />
        <div className="student-row-main">
          <div className="card-title">{user.name}</div>
          <div className="card-sub">{subtitle}</div>
          <div className="card-sub">{user.email}{user.phone ? ` · ${user.phone}` : ''}{user.archived ? ' · arşivli' : ''}</div>
        </div>
      </div>
      <div className="btn-row" style={{ marginTop: 10 }}>
        <button className="btn btn-outline btn-sm" onClick={onEdit}>Düzenle</button>
        <button className="btn btn-outline btn-sm" onClick={onArchive}>{user.archived ? 'Geri al' : 'Arşivle'}</button>
      </div>
    </div>
  )
}

function UserForm({ role, existing, onClose }: { role: 'teacher' | 'parent'; existing?: User; onClose: () => void }) {
  const { saveUser } = useStore()
  const toast = useToast()
  const [name, setName] = useState(existing?.name ?? '')
  const [email, setEmail] = useState(existing?.email ?? '')
  const [phone, setPhone] = useState(existing?.phone ?? '')
  const [title, setTitle] = useState(existing?.title ?? '')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    setBusy(true)
    setError('')
    try {
      await saveUser({ id: existing?.id, role, name, email, phone, title, password: password || undefined })
      toast(existing ? 'Kullanıcı güncellendi.' : 'Kullanıcı eklendi.')
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kaydedilemedi.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet title={`${existing ? 'Düzenle' : 'Yeni'} ${role === 'teacher' ? 'öğretmen' : 'veli'}`} onClose={onClose}>
      <Field label="Ad soyad"><input className="input" value={name} onChange={event => setName(event.target.value)} autoFocus /></Field>
      <Field label="E-posta"><input className="input" type="email" value={email} onChange={event => setEmail(event.target.value)} /></Field>
      <Field label="Telefon"><input className="input" type="tel" value={phone} onChange={event => setPhone(event.target.value)} /></Field>
      {role === 'teacher' && <Field label="Unvan"><input className="input" value={title} onChange={event => setTitle(event.target.value)} placeholder="Fizyoterapist, Dil terapisti…" /></Field>}
      <Field label={existing ? 'Yeni şifre (boşsa değişmez)' : 'Şifre (en az 6 karakter)'}><input className="input" type="text" value={password} onChange={event => setPassword(event.target.value)} autoComplete="off" /></Field>
      {error && <p className="form-warning" role="alert">{error}</p>}
      <button className="btn btn-primary" disabled={busy} onClick={submit}>{busy ? 'Kaydediliyor…' : 'Kaydet'}</button>
    </Sheet>
  )
}

function StudentForm({ existing, onClose }: { existing?: Student; onClose: () => void }) {
  const { users, saveStudent } = useStore()
  const toast = useToast()
  const parents = users.filter(u => u.role === 'parent' && (!u.archived || u.id === existing?.parentId))
  const teachers = users.filter(u => u.role === 'teacher' && (!u.archived || u.id === existing?.teacherId))
  const [name, setName] = useState(existing?.name ?? '')
  const [age, setAge] = useState(String(existing?.age ?? ''))
  const [parentId, setParentId] = useState(existing?.parentId ?? parents[0]?.id ?? '')
  const [teacherId, setTeacherId] = useState(existing?.teacherId ?? teachers[0]?.id ?? '')
  const [teacherId2, setTeacherId2] = useState(existing?.teacherIds?.[0] ?? '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    setBusy(true)
    setError('')
    try {
      await saveStudent({ id: existing?.id, name, age: Number(age), parentId, teacherId, teacherIds: teacherId2 ? [teacherId2] : [] })
      toast(existing ? 'Öğrenci güncellendi.' : 'Öğrenci eklendi.')
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kaydedilemedi.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet title={existing ? 'Öğrenciyi düzenle' : 'Yeni öğrenci'} onClose={onClose}>
      {(parents.length === 0 || teachers.length === 0) && <p className="form-warning">Öğrenci eklemeden önce en az bir veli ve bir öğretmen tanımlayın.</p>}
      <Field label="Ad soyad"><input className="input" value={name} onChange={event => setName(event.target.value)} autoFocus /></Field>
      <Field label="Yaş"><input className="input" type="number" inputMode="numeric" min={0} max={30} value={age} onChange={event => setAge(event.target.value)} /></Field>
      <Field label="Veli">
        <select className="input" value={parentId} onChange={event => setParentId(event.target.value)}>{parents.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
      </Field>
      <Field label="Öğretmen">
        <select className="input" value={teacherId} onChange={event => setTeacherId(event.target.value)}>{teachers.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
      </Field>
      <Field label="2. öğretmen (başka branş, isteğe bağlı)">
        <select className="input" value={teacherId2} onChange={event => setTeacherId2(event.target.value)}><option value="">— Yok —</option>{teachers.filter(t => t.id !== teacherId).map(t => <option key={t.id} value={t.id}>{t.name}{t.title ? ` · ${t.title}` : ''}</option>)}</select>
      </Field>
      {error && <p className="form-warning" role="alert">{error}</p>}
      <button className="btn btn-primary" disabled={busy || parents.length === 0 || teachers.length === 0} onClick={submit}>{busy ? 'Kaydediliyor…' : 'Kaydet'}</button>
    </Sheet>
  )
}

export function AdminAudit({ onBack }: { onBack: () => void }) {
  const { audit, sessions, media, students, userById, setArchived } = useStore()
  const toast = useToast()
  const [view, setView] = useState<'log' | 'sessions'>('log')
  const [category, setCategory] = useState<'' | AuditCategory>('')

  const entries = audit.filter(a => !category || a.category === category)

  return (
    <>
      <Header title="Tüm Aktiviteler" role="admin" onBack={onBack} />
      <div className="content">
        <Segmented value={view} onChange={setView} options={[{ value: 'log', label: 'Etkinlik günlüğü' }, { value: 'sessions', label: 'Seans kayıtları' }]} />

        {view === 'log' && (
          <>
            <div className="chips">
              <button className={'chip' + (!category ? ' active' : '')} onClick={() => setCategory('')}>Tümü</button>
              {(Object.keys(categoryLabel) as AuditCategory[]).map(key => (
                <button key={key} className={'chip' + (category === key ? ' active' : '')} onClick={() => setCategory(key)}>{categoryLabel[key]}</button>
              ))}
            </div>
            {entries.length === 0 && <Empty icon="🗂️" title="Kayıt yok" />}
            <div className="card activity">
              {entries.slice(0, 200).map(entry => (
                <div className="activity-row" key={entry.id}>
                  <span className={'dot dot-' + entry.category} aria-hidden="true" />
                  <div>
                    <strong>{entry.action}</strong>
                    <small>{entry.actorName} ({roleName(entry.actorRole)}) · {fmtDateTime(entry.at)}</small>
                    {entry.detail && <p>{entry.detail}</p>}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {view === 'sessions' && (
          <>
            {sessions.length === 0 && <Empty icon="📚" title="Seans kaydı yok" />}
            {sessions.map(session => (
              <SessionCard key={session.id} session={session} studentName={students.find(s => s.id === session.studentId)?.name} teacherName={userById(session.teacherId)?.name ?? '—'} media={media.filter(m => m.sessionId === session.id)}>
                <div className="btn-row" style={{ marginTop: 10 }}>
                  <button className="btn btn-outline btn-sm" onClick={async () => {
                    try { await setArchived('session', session.id, !session.archived) } catch (error) { toast(error instanceof Error ? error.message : 'İşlem başarısız.', 'error') }
                  }}>{session.archived ? 'Geri al' : 'Arşivle'}</button>
                </div>
              </SessionCard>
            ))}
          </>
        )}
      </div>
    </>
  )
}

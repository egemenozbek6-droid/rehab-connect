import { isPhoneAccount, loginName } from '../lib/phoneLogin'
import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../store'
import { Lightbox, MediaThumb } from '../components/MediaViews'
import { SessionCard } from '../components/SessionCard'
import { Avatar, Empty, Field, Header, Segmented, Sheet, roleName } from '../components/ui'
import { isLimited, teachersOf } from '../lib/access'
import { ImportSheet } from './Import'
import { AttentionPanel } from './Attention'
import { currentMonthKey, fmtDateTime, monthKeyOf } from '../lib/dates'
import { storageEstimate } from '../lib/idb'
import { formatSize } from '../lib/media'
import { useToast } from '../lib/toastContext'
import type { AuditCategory, Media, Student, User } from '../types'

const categoryLabel: Record<AuditCategory, string> = { giris: 'Giriş', mesaj: 'Mesaj', seans: 'Seans', medya: 'Medya', yonetim: 'Yönetim', rehberlik: 'Rehberlik' }

export function AdminHome({ onAudit, onGallery, onGo }: { onAudit: () => void; onGallery: () => void; onGo: (tab: 'archive' | 'messages' | 'manage' | 'report' | 'calendar' | 'transfer' | 'register' | 'files' | 'bugs') => void }) {
  const { me, users, students, sessions, media, audit, announce } = useStore()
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

  const teacherSummary = useMemo(() => {
    const activeTeachers = users.filter(u => u.role === 'teacher' && !u.archived)
    const thisMonth = sessions.filter(s => !s.archived && monthKeyOf(s.createdAt) === currentMonthKey())
    return activeTeachers
      .map(t => ({
        teacher: t,
        studentCount: students.filter(s => !s.archived && teachersOf(s).includes(t.id)).length,
        sessionCount: thisMonth.filter(s => s.teacherId === t.id).length,
      }))
      .sort((a, b) => b.sessionCount - a.sessionCount)
  }, [users, students, sessions])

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

  const today = new Date().toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' })
  const maxCount = Math.max(1, ...teacherSummary.map(t => t.sessionCount))

  return (
    <>
      <Header title="Yönetici Paneli" role="admin" />
      <div className="content">
        <div className="dash-hero">
          <h2>Merhaba, {me?.name.split(' ')[0] ?? 'Müdür'} 👋</h2>
          <p>{today} · Bu ay {stats.sessionsThisMonth} seans girildi</p>
        </div>

        <div className="tiles">
          <div className="tile tile-a"><span>👩‍🏫 Öğretmen</span><strong>{stats.teachers}</strong></div>
          <div className="tile tile-b"><span>🧒 Öğrenci</span><strong>{stats.students}</strong></div>
          <div className="tile tile-c"><span>👪 Veli</span><strong>{stats.parents}</strong></div>
          <div className="tile tile-d"><span>📚 Bu ay seans</span><strong>{stats.sessionsThisMonth}</strong></div>
        </div>

        <div className="quick">
          <button onClick={() => onGo('register')}><span>➕</span>Yeni kayıt</button>
          <button onClick={() => onGo('archive')}><span>🧒</span>Öğrenciler</button>
          <button onClick={() => onGo('messages')}><span>💬</span>Mesajlar</button>
          <button onClick={() => onGo('report')}><span>📄</span>Rapor</button>
        </div>

        <div className="quick" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
          <button onClick={() => onGo('messages')}><span>✏️</span>Mesaj yaz</button>
          <button onClick={() => onGo('calendar')}><span>📅</span>Takvim</button>
          <button onClick={() => onGo('transfer')}><span>🔁</span>Öğretmen devri</button>
          <button onClick={() => onGo('files')}><span>📋</span>Öğrenci dosyası</button>
        </div>
        <AttentionPanel />

        <h3 className="section-heading">👩‍🏫 Bu ay öğretmen seans özeti</h3>
        <div className="card activity">
          {teacherSummary.length === 0 && <p className="card-sub" style={{ padding: '8px 0' }}>Kayıtlı öğretmen yok.</p>}
          {teacherSummary.map(({ teacher, studentCount, sessionCount }) => (
            <div className="list-item" key={teacher.id} style={{ display: 'block' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{teacher.name}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{teacher.title ?? 'Öğretmen'} · {studentCount} öğrenci</div>
                </div>
                <span className="badge badge-blue" style={{ marginLeft: 'auto' }}>{sessionCount} seans</span>
              </div>
              <div className="bar"><i style={{ width: `${Math.round((sessionCount / maxCount) * 100)}%` }} /></div>
            </div>
          ))}
        </div>

        <details className="card">
          <summary className="card-title">📢 Duyuru yayınla</summary>
          <textarea className="input" rows={2} placeholder="Tüm veli ve öğretmenlere görünecek duyuru" value={text} onChange={event => setText(event.target.value)} />
          <button className="btn btn-primary" disabled={busy || !text.trim()} onClick={send}>{busy ? 'Yayınlanıyor…' : 'Duyuruyu yayınla'}</button>
        </details>

        <button className="audit-entry" onClick={onGallery}>
          <span className="audit-entry-icon">🖼️</span>
          <span><strong>Medya arşivi</strong><small>{stats.media} dosya · {formatSize(stats.mediaSize)}</small></span>
        </button>

        <button className="audit-entry" onClick={() => onGo('bugs')}>
          <span className="audit-entry-icon">🐛</span>
          <span><strong>Sorun bildirimleri</strong><small>Pilot geri bildirimleri ve hata kayıtları</small></span>
        </button>

        <h3 className="section-heading">Son aktiviteler</h3>
        <div className="card activity">
          {audit.filter(a => a.category !== 'giris').slice(0, 5).map(entry => (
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

type ManageTab = 'students' | 'teachers' | 'counselors' | 'parents' | 'admins'

export function AdminManage() {
  const { users, students, monthlyCount, setArchived, userById } = useStore()
  const toast = useToast()
  const [tab, setTab] = useState<ManageTab>('students')
  const [limit, setLimit] = useState(50)
  const [q, setQ] = useState('')
  const [importing, setImporting] = useState(false)
  const [teacherF, setTeacherF] = useState('all')
  const [kindF, setKindF] = useState<'all' | 'official' | 'private'>('all')
  const [form, setForm] = useState<{ kind: ManageTab; id?: string } | null>(null)

  const archive = async (kind: 'user' | 'student', id: string, archived: boolean) => {
    try {
      await setArchived(kind, id, archived)
      toast(archived ? 'Arşivlendi. Geri almak için listeden açabilirsiniz.' : 'Geri alındı.')
    } catch (error) {
      toast(error instanceof Error ? error.message : 'İşlem başarısız.', 'error')
    }
  }

  const norm = (s: string) => s.toLocaleLowerCase('tr-TR')
  const term = norm(q.trim())

  const teachers = users.filter(u => u.role === 'teacher' && (!term || norm(`${u.name} ${u.title ?? ''}`).includes(term)))
  const counselors = users.filter(u => u.role === 'counselor' && (!term || norm(u.name).includes(term)))
  const parents = users.filter(u => u.role === 'parent' && (!term || norm(u.name).includes(term)))
  const admins = users.filter(u => u.role === 'admin' && (!term || norm(u.name).includes(term)))
  const allFiltered = students
    .filter(s => teacherF === 'all' || teachersOf(s).includes(teacherF))
    .filter(s => kindF === 'all' || (kindF === 'private') === !isLimited(s))
    .filter(s => !term || norm(`${s.name} ${userById(s.parentId)?.name ?? ''}`).includes(term))
  const filteredStudents = allFiltered.slice(0, limit)

  const addButtonLabel = {
    students: 'Yeni öğrenci',
    teachers: 'Yeni öğretmen',
    counselors: 'Yeni rehber',
    parents: 'Yeni veli',
    admins: 'Yeni yönetici',
  }[tab]

  return (
    <>
      <Header title="Yönetim" role="admin" />
      <div className="content">
        <Segmented
          value={tab}
          onChange={next => { setTab(next); setQ('') }}
          options={[
            { value: 'students', label: 'Öğrenci' },
            { value: 'teachers', label: 'Öğretmen' },
            { value: 'counselors', label: 'Rehber' },
            { value: 'parents', label: 'Veli' },
            { value: 'admins', label: 'Yönetici' },
          ]}
        />
        <input className="input" type="search" placeholder="İsim ara…" value={q} onChange={e => setQ(e.target.value)} />
        {tab === 'students' ? (
          <button className="btn btn-primary" style={{ marginBottom: 12 }} onClick={() => setForm({ kind: tab })}>
            + {addButtonLabel}
          </button>
        ) : (
          <p className="card-sub" style={{ marginBottom: 12 }}>Yeni hesap açmak için Panel → <strong>Yeni kayıt</strong> (veli/öğrenci veya Personel sekmesi).</p>
        )}
        {tab === 'students' && (
          <>
            <button className="btn btn-outline" style={{ marginBottom: 12 }} onClick={() => setImporting(true)}>📥 Toplu yükle (Excel/CSV)</button>
            <div className="filters">
              <select className="input" aria-label="Öğretmene göre" value={teacherF} onChange={e => setTeacherF(e.target.value)}>
                <option value="all">Tüm öğretmenler</option>
                {users.filter(u => u.role === 'teacher').map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
              <select className="input" aria-label="Öğrenci türü" value={kindF} onChange={e => setKindF(e.target.value as 'all' | 'official' | 'private')}>
                <option value="all">Resmi + özel</option><option value="official">Resmi</option><option value="private">Özel</option>
              </select>
            </div>
            <p className="card-sub" style={{ marginBottom: 8 }}>{allFiltered.length} öğrenci listeleniyor</p>
          </>
        )}

        {tab === 'students' && allFiltered.length > limit && <button className="btn btn-outline" onClick={() => setLimit(l => l + 50)}>İlk {limit} öğrenci gösteriliyor · {allFiltered.length - limit} tane daha göster (ya da aramayı kullanın)</button>}
        {tab === 'students' && filteredStudents.map(student => {
          const allTeachers = teachersOf(student).map(id => userById(id)?.name).filter(Boolean).join(', ') || '—'
          return (
            <div className={'card' + (student.archived ? ' is-archived' : '')} key={student.id}>
              <div className="student-row">
                <Avatar name={student.name} />
                <div className="student-row-main">
                  <div className="card-title">{student.name} · {student.age} yaş <span className={'badge ' + (student.kind === 'private' ? 'badge-green' : 'badge-blue')}>{student.kind === 'private' ? 'Özel' : 'Resmi'}</span></div>
                  <div className="card-sub">Veli: {userById(student.parentId)?.name ?? '—'}</div>
                  <div className="card-sub">Öğretmenler: {allTeachers}</div>
                  <div className="card-sub">Bu ay toplam {monthlyCount(student.id)} seans{student.archived ? ' · arşivli' : ''}</div>
                </div>
              </div>
              <div className="btn-row" style={{ marginTop: 10 }}>
                <button className="btn btn-outline btn-sm" onClick={() => setForm({ kind: 'students', id: student.id })}>Düzenle</button>
                <button className="btn btn-outline btn-sm" onClick={() => archive('student', student.id, !student.archived)}>{student.archived ? 'Geri al' : 'Arşivle'}</button>
              </div>
            </div>
          )
        })}

        {tab === 'teachers' && teachers.map(user => (
          <UserRow
            key={user.id}
            user={user}
            subtitle={`${user.title ?? 'Öğretmen'} · ${students.filter(s => teachersOf(s).includes(user.id) && !s.archived).length} öğrenci`}
            onEdit={() => setForm({ kind: 'teachers', id: user.id })}
            onArchive={() => archive('user', user.id, !user.archived)}
          />
        ))}

        {tab === 'counselors' && counselors.map(user => (
          <UserRow
            key={user.id}
            user={user}
            subtitle={user.title ?? 'Rehber Öğretmen'}
            onEdit={() => setForm({ kind: 'counselors', id: user.id })}
            onArchive={() => archive('user', user.id, !user.archived)}
          />
        ))}

        {tab === 'admins' && admins.map(user => (
          <UserRow
            key={user.id}
            user={user}
            subtitle={user.title ?? 'Yönetici'}
            onEdit={() => setForm({ kind: 'admins', id: user.id })}
            onArchive={() => archive('user', user.id, !user.archived)}
          />
        ))}

        {tab === 'parents' && parents.map(user => (
          <UserRow
            key={user.id}
            user={user}
            subtitle={`Çocuk: ${students.filter(s => s.parentId === user.id).map(s => s.name).join(', ') || 'bağlı değil'}`}
            onEdit={() => setForm({ kind: 'parents', id: user.id })}
            onArchive={() => archive('user', user.id, !user.archived)}
          />
        ))}
      </div>

      {importing && <ImportSheet onClose={() => setImporting(false)} />}
      {form && form.kind === 'students' && <StudentForm existing={students.find(s => s.id === form.id)} onClose={() => setForm(null)} />}
      {form && form.kind !== 'students' && (
        <UserForm
          role={form.kind === 'teachers' ? 'teacher' : form.kind === 'counselors' ? 'counselor' : form.kind === 'admins' ? 'admin' : 'parent'}
          existing={users.find(u => u.id === form.id)}
          onClose={() => setForm(null)}
        />
      )}
    </>
  )
}

function UserRow({ user, subtitle, onEdit, onArchive }: { user: User; subtitle: string; onEdit: () => void; onArchive: () => void }) {
  const [pwOpen, setPwOpen] = useState(false)
  return (
    <div className={'card' + (user.archived ? ' is-archived' : '')}>
      <div className="student-row">
        <Avatar name={user.name} />
        <div className="student-row-main">
          <div className="card-title">{user.name}</div>
          <div className="card-sub">{subtitle}</div>
          <div className="card-sub">{loginName(user.email)}{user.phone && !isPhoneAccount(user.email) ? ` · ${user.phone}` : ''}{user.archived ? ' · arşivli' : ''}</div>
        </div>
      </div>
      <div className="btn-row" style={{ marginTop: 10 }}>
        <button className="btn btn-outline btn-sm" onClick={onEdit}>Düzenle</button>
        <button className="btn btn-outline btn-sm" onClick={() => setPwOpen(true)}>🔑 Şifre</button>
        <button className="btn btn-outline btn-sm" onClick={onArchive}>{user.archived ? 'Geri al' : 'Arşivle'}</button>
      </div>
      {pwOpen && <PasswordSheet user={user} onClose={() => setPwOpen(false)} />}
    </div>
  )
}

const makePassword = () => {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789'
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), b => alphabet[b % alphabet.length]).join('')
}

/** Yönetici başka bir kullanıcının şifresini sıfırlar (şifresini unutan velinin/öğretmenin ilk başvurusu). */
function PasswordSheet({ user, onClose }: { user: User; onClose: () => void }) {
  const { adminSetPassword } = useStore()
  const toast = useToast()
  const [pw, setPw] = useState(makePassword)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const run = async () => {
    setBusy(true)
    try { await adminSetPassword(user.id, pw); setDone(true) } catch (e) { toast(e instanceof Error ? e.message : 'Şifre ayarlanamadı.', 'error') } finally { setBusy(false) }
  }
  return (
    <Sheet title={`${user.name} · şifre sıfırla`} onClose={onClose}>
      {!done ? (
        <>
          <p className="card-sub" style={{ marginBottom: 10 }}>Yeni şifreyi kullanıcıya siz iletirsiniz; kullanıcı girdikten sonra Profil'den kendi şifresini değiştirebilir.</p>
          <Field label="Yeni şifre (en az 6 karakter)"><input className="input" value={pw} onChange={e => setPw(e.target.value)} autoComplete="off" /></Field>
          <div className="btn-row">
            <button className="btn btn-outline btn-sm" onClick={() => setPw(makePassword())}>🎲 Başka öner</button>
            <button className="btn btn-primary btn-sm" disabled={busy || pw.length < 6} onClick={run}>{busy ? 'Ayarlanıyor…' : 'Şifreyi ayarla'}</button>
          </div>
        </>
      ) : (
        <>
          <div className="card" style={{ textAlign: 'center' }}>
            <div className="card-sub">{loginName(user.email)}</div>
            <div className="card-title" style={{ fontSize: 24, letterSpacing: 2 }}>{pw}</div>
          </div>
          <p className="card-sub" style={{ margin: '8px 0 12px' }}>Şifre ayarlandı. Bu ekran kapandıktan sonra şifre bir daha görüntülenemez.</p>
          <div className="btn-row">
            <button className="btn btn-outline btn-sm" onClick={() => { void navigator.clipboard?.writeText(pw); toast('Şifre kopyalandı.') }}>Kopyala</button>
            <button className="btn btn-primary btn-sm" onClick={onClose}>Tamam</button>
          </div>
        </>
      )}
    </Sheet>
  )
}

function UserForm({ role, existing, onClose }: { role: 'teacher' | 'counselor' | 'parent' | 'admin'; existing?: User; onClose: () => void }) {
  const { saveUser, changeEmail } = useStore()
  const toast = useToast()
  const [name, setName] = useState(existing?.name ?? '')
  const phoneOnly = !!existing && isPhoneAccount(existing.email)
  const [email, setEmail] = useState(phoneOnly ? '' : existing?.email ?? '')
  const [phone, setPhone] = useState(existing?.phone ?? '')
  const [title, setTitle] = useState(existing?.title ?? (role === 'counselor' ? 'Rehber Öğretmen' : ''))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const roleTitle = { teacher: 'öğretmen', counselor: 'rehber', parent: 'veli', admin: 'yönetici' }[role]

  const submit = async () => {
    setBusy(true)
    setError('')
    try {
      const typed = email.trim().toLowerCase()
      if (existing && typed && typed !== existing.email.toLowerCase()) await changeEmail(existing.id, typed) // giriş adresi sunucuda değişir
      await saveUser({ id: existing?.id, role, name, email: typed || existing?.email || '', phone, title })
      toast(existing ? 'Kullanıcı güncellendi.' : 'Kullanıcı eklendi.')
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kaydedilemedi.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet title={`${existing ? 'Düzenle' : 'Yeni'} ${roleTitle}`} onClose={onClose}>
      <Field label="Ad soyad"><input className="input" value={name} onChange={event => setName(event.target.value)} autoFocus /></Field>
      <Field label={phoneOnly ? 'E-posta (şu an telefonla giriyor; yazarsanız giriş e-postayla olur)' : 'E-posta (giriş adresi)'}><input className="input" type="email" value={email} onChange={event => setEmail(event.target.value)} placeholder={phoneOnly ? 'boş bırakırsanız telefonla girmeye devam eder' : ''} /></Field>
      <Field label="Telefon"><input className="input" type="tel" value={phone} onChange={event => setPhone(event.target.value)} /></Field>
      {(role === 'teacher' || role === 'counselor') && (
        <Field label="Unvan">
          <input className="input" value={title} onChange={event => setTitle(event.target.value)} placeholder={role === 'counselor' ? 'Rehber Öğretmen / Psikolog' : 'Fizyoterapist, Dil terapisti…'} />
        </Field>
      )}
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
  const [kind, setKind] = useState<'official' | 'private'>(existing?.kind ?? 'official')
  const [teacherId2, setTeacherId2] = useState(existing?.teacherIds?.[0] ?? '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    setBusy(true)
    setError('')
    try {
      await saveStudent({ id: existing?.id, name, age: Number(age), parentId, teacherId, teacherIds: teacherId2 ? [teacherId2] : [], kind })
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
      <Field label="1. Öğretmen (Ana Branş)">
        <select className="input" value={teacherId} onChange={event => setTeacherId(event.target.value)}>{teachers.map(t => <option key={t.id} value={t.id}>{t.name}{t.title ? ` · ${t.title}` : ''}</option>)}</select>
      </Field>
      <Field label="2. Öğretmen (İkinci Branş, isteğe bağlı)">
        <select className="input" value={teacherId2} onChange={event => setTeacherId2(event.target.value)}>
          <option value="">— Yok —</option>
          {teachers.filter(t => t.id !== teacherId).map(t => <option key={t.id} value={t.id}>{t.name}{t.title ? ` · ${t.title}` : ''}</option>)}
        </select>
      </Field>
      <Field label="Öğrenci türü">
        <select className="input" value={kind} onChange={event => setKind(event.target.value as 'official' | 'private')}>
          <option value="official">Resmi (RAM raporlu · ayda 8 seans sınırı)</option>
          <option value="private">Özel (seans sınırı yok)</option>
        </select>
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

import { useState } from 'react'
import { CategoryPicker } from '../../components/CategoryPicker'
import { useStore } from '../../store'
import { Avatar, Field, Sheet } from '../../components/ui'
import { isPhoneAccount, loginName } from '../../lib/phoneLogin'
import { useToast } from '../../lib/toastContext'
import { APP_NAME } from '../../lib/brand'
import type { Student, User } from '../../types'

const makePassword = () => {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789'
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), b => alphabet[b % alphabet.length]).join('')
}

/** Yönetici başka bir kullanıcının şifresini sıfırlar (şifresini unutan velinin/öğretmenin ilk başvurusu). */
function PasswordSheet({ user, onClose }: { user: User; onClose: () => void }) {
  const { adminSetPassword } = useStore()
  const toast = useToast()
  const [pw, setPw] = useState(makePassword)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const run = async (next?: string) => {
    const value = next ?? pw
    setPw(value)
    setBusy(true)
    try { await adminSetPassword(user.id, value); setDone(true) } catch (e) { toast(e instanceof Error ? e.message : 'Şifre ayarlanamadı.', 'error') } finally { setBusy(false) }
  }
  return (
    <Sheet title={`${user.name} · şifre sıfırla`} onClose={onClose}>
      {!done ? (
        <>
          <button className="btn btn-primary" disabled={busy} style={{ marginBottom: 10 }} onClick={() => void run(makePassword())}>{busy ? 'Ayarlanıyor…' : '⚡ Tek dokunuşla yeni şifre üret'}</button>
          <p className="card-sub" style={{ marginBottom: 10 }}>Yeni şifreyi kullanıcıya siz iletirsiniz; kullanıcı girdikten sonra Profil'den kendi şifresini değiştirebilir.</p>
          <Field label="Yeni şifre (en az 6 karakter)"><input className="input" value={pw} onChange={e => setPw(e.target.value)} autoComplete="off" /></Field>
          <div className="btn-row">
            <button className="btn btn-outline btn-sm" onClick={() => setPw(makePassword())}>🎲 Başka öner</button>
            <button className="btn btn-primary btn-sm" disabled={busy || pw.length < 6} onClick={() => void run()}>{busy ? 'Ayarlanıyor…' : 'Şifreyi ayarla'}</button>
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
            <button className="btn btn-outline btn-sm" onClick={() => { void navigator.clipboard?.writeText(`${APP_NAME} giriş bilgileriniz\nKullanıcı adı: ${loginName(user.email)}\nGeçici şifre: ${pw}\nGirişten sonra Profil bölümünden şifrenizi değiştirebilirsiniz.\n${window.location.origin}`); toast('Mesaj kopyalandı.') }}>Mesaj olarak kopyala</button>
            <button className="btn btn-primary btn-sm" onClick={onClose}>Tamam</button>
          </div>
        </>
      )}
    </Sheet>
  )
}

export function UserRow({ user, subtitle, onEdit, onArchive }: { user: User; subtitle: string; onEdit: () => void; onArchive: () => void }) {
  const [pwOpen, setPwOpen] = useState(false)
  return (
    <div className={'card' + (user.archived ? ' is-archived' : '')}>
      <div className="student-row">
        <Avatar name={user.name} />
        <div className="student-row-main">
          <div className="card-title">{user.name}</div>
          <div className="card-sub">{subtitle}</div>
          <div className="card-sub">{loginName(user.email)}{user.phone && !isPhoneAccount(user.email) ? ` · ${user.phone}` : ''}{user.archived ? ' · hesap kapalı' : ''}</div>
        </div>
      </div>
      <div className="btn-row" style={{ marginTop: 10 }}>
        <button className="btn btn-outline btn-sm" onClick={onEdit}>Düzenle</button>
        <button className="btn btn-outline btn-sm" onClick={() => setPwOpen(true)}>🔑 Yeni şifre</button>
        <button className="btn btn-outline btn-sm" onClick={onArchive}>{user.archived ? 'Geri aç' : 'Hesabı kapat'}</button>
      </div>
      {pwOpen && <PasswordSheet user={user} onClose={() => setPwOpen(false)} />}
    </div>
  )
}

export function UserForm({ role, existing, onClose }: { role: 'teacher' | 'counselor' | 'parent' | 'admin'; existing?: User; onClose: () => void }) {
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

export function StudentForm({ existing, onClose }: { existing?: Student; onClose: () => void }) {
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
  const [cats, setCats] = useState<string[]>(existing?.categories ?? [])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    setBusy(true)
    setError('')
    try {
      await saveStudent({ id: existing?.id, name, age: Number(age), parentId, teacherId, teacherIds: teacherId2 ? [teacherId2] : [], kind, categories: cats })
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
      <Field label="Aldığı dersler (seans formunda yalnızca bunlar görünür)"><CategoryPicker value={cats} onChange={setCats} /></Field>
      {error && <p className="form-warning" role="alert">{error}</p>}
      <button className="btn btn-primary" disabled={busy || parents.length === 0 || teachers.length === 0} onClick={submit}>{busy ? 'Kaydediliyor…' : 'Kaydet'}</button>
    </Sheet>
  )
}

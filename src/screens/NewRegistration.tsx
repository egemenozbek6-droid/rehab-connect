import { useState } from 'react'
import { useStore } from '../store'
import { supabase } from '../lib/supabase'
import { useToast } from '../lib/toastContext'
import { Header, Segmented } from '../components/ui'
import { APP_NAME } from '../lib/brand'
import { ImportSheet } from './Import'
import { CategoryPicker } from '../components/CategoryPicker'

type Result = { who: string; student?: string; username: string; password: string; staff?: boolean }
type Mode = 'new' | 'sibling' | 'staff'

async function call(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('create-account', { body })
  if (error) {
    let message = 'İşlem yapılamadı. Bağlantıyı kontrol edin.'
    try { const j = await (error as { context?: Response }).context?.json(); if (j?.error) message = j.error } catch { /* varsayılan mesaj */ }
    throw new Error(message)
  }
  if (data?.error) throw new Error(data.error)
  return data as { parentId?: string; username?: string; password?: string }
}

export function RegistrationScreen({ onBack }: { onBack: () => void }) {
  const { me, users, reloadAll } = useStore()
  const [importing, setImporting] = useState(false)
  const toast = useToast()
  const [mode, setMode] = useState<Mode>('new')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<Result | null>(null)
  const [f, setF] = useState({ parentName: '', phone: '', email: '', studentName: '', age: '', kind: 'official', teacher1: '', teacher2: '', parentId: '', staffRole: 'teacher', staffName: '', staffEmail: '', title: '' })
  const [cats, setCats] = useState<string[]>([])
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF(v => ({ ...v, [k]: e.target.value }))
  if (!me) return null
  const teachers = users.filter(u => u.role === 'teacher' && !u.archived)
  const parents = users.filter(u => u.role === 'parent' && !u.archived)
  const isAdmin = me.role === 'admin'
  const student = { name: f.studentName, age: Number(f.age), kind: f.kind, teacherId: f.teacher1, teacherIds: f.teacher2 ? [f.teacher2] : [], categories: cats }

  const submit = async () => {
    setBusy(true)
    try {
      if (mode === 'new') {
        const r = await call({ action: 'createParent', name: f.parentName, phone: f.phone, email: f.email, student })
        setResult({ who: f.parentName, student: f.studentName, username: r.username ?? '', password: r.password ?? '' })
      } else if (mode === 'sibling') {
        await call({ action: 'addStudent', parentId: f.parentId, student })
        toast('Öğrenci eklendi.')
        setF(v => ({ ...v, studentName: '', age: '' }))
        setCats([])
      } else {
        const r = await call({ action: 'createStaff', role: f.staffRole, name: f.staffName, email: f.staffEmail, title: f.title })
        setResult({ who: f.staffName, username: r.username ?? '', password: r.password ?? '', staff: true })
      }
      await reloadAll()
    } catch (e) { toast(e instanceof Error ? e.message : 'İşlem başarısız.', 'error') } finally { setBusy(false) }
  }

  if (result) {
    return (
      <>
        <div className="no-print"><Header title="Kayıt tamamlandı" role={me.role} onBack={onBack} /></div>
        <div className="content">
          <div className="card report-sheet">
            <h2>{APP_NAME} · Giriş Bilgileri</h2>
            <p><strong>{result.who}</strong>{result.student ? ` · Öğrenci: ${result.student}` : ''}</p>
            <p>Site: <strong>{window.location.origin}</strong></p>
            <p>Kullanıcı adı: <strong style={{ fontSize: 20 }}>{result.username}</strong></p>
            <p>Şifre: <strong style={{ fontSize: 20, letterSpacing: 1 }}>{result.password}</strong></p>
            <p className="card-sub">İlk girişte Profil &gt; "Şifremi değiştir" ile kendi şifrenizi belirleyin. Bu kağıdı kimseyle paylaşmayın.</p>
          </div>
          <div className="no-print btn-row">
            <button className="btn btn-primary" onClick={() => window.print()}>🖨️ Yazdır</button>
            <button className="btn btn-outline" onClick={() => { setResult(null); setF(v => ({ ...v, parentName: '', phone: '', email: '', studentName: '', age: '', staffName: '', staffEmail: '', title: '' })) }}>Yeni kayıt</button>
          </div>
          <div className="no-print card-sub" style={{ marginTop: 8 }}>Şifre yalnızca burada görünür. Yazdırmadan ya da not almadan sayfadan çıkmayın; unutulursa yönetici şifreyi sıfırlar.</div>
        </div>
      </>
    )
  }

  const ready = mode === 'new' ? f.parentName && (f.phone || f.email) && f.studentName && f.age && f.teacher1
    : mode === 'sibling' ? f.parentId && f.studentName && f.age && f.teacher1
    : f.staffName && f.staffEmail

  return (
    <>
      <Header title="Yeni Kayıt" role={me.role} onBack={onBack} />
      <div className="content">
        <button className="btn btn-outline" style={{ marginBottom: 12 }} onClick={() => setImporting(true)}>📥 Excel'den toplu yükle (çok sayıda aile)</button>
        <Segmented value={mode} onChange={setMode} options={[{ value: 'new', label: 'Yeni veli + öğrenci' }, { value: 'sibling', label: 'Kayıtlı veliye öğrenci' }, ...(isAdmin ? [{ value: 'staff' as const, label: 'Personel' }] : [])]} />
        {mode === 'new' && (
          <div className="card">
            <div className="card-title">Veli</div>
            <label className="label" htmlFor="r-pn">Ad soyad</label><input id="r-pn" className="input" value={f.parentName} onChange={set('parentName')} />
            <label className="label" htmlFor="r-ph">Telefon (giriş adı olur)</label><input id="r-ph" className="input" type="tel" inputMode="tel" placeholder="05xx xxx xx xx" value={f.phone} onChange={set('phone')} />
            <label className="label" htmlFor="r-em">E-posta (varsa, telefon yerine kullanılır)</label><input id="r-em" className="input" type="email" value={f.email} onChange={set('email')} />
          </div>
        )}
        {mode === 'sibling' && (
          <div className="card">
            <label className="label" htmlFor="r-par">Veli</label>
            <select id="r-par" className="input" value={f.parentId} onChange={set('parentId')}><option value="">Seçin…</option>{parents.map(p => <option key={p.id} value={p.id}>{p.name}{p.phone ? ` · ${p.phone}` : ''}</option>)}</select>
          </div>
        )}
        {mode !== 'staff' && (
          <div className="card">
            <div className="card-title">Öğrenci</div>
            <label className="label" htmlFor="r-sn">Ad soyad</label><input id="r-sn" className="input" value={f.studentName} onChange={set('studentName')} />
            <label className="label" htmlFor="r-ag">Yaş</label><input id="r-ag" className="input" type="number" inputMode="numeric" min={0} max={30} value={f.age} onChange={set('age')} />
            <label className="label" htmlFor="r-kd">Tür</label>
            <select id="r-kd" className="input" value={f.kind} onChange={set('kind')}><option value="official">Resmi (RAM raporlu · ayda 8 seans)</option><option value="private">Özel (sınır yok)</option></select>
            <label className="label" htmlFor="r-t1">Öğretmen</label>
            <select id="r-t1" className="input" value={f.teacher1} onChange={set('teacher1')}><option value="">Seçin…</option>{teachers.map(t => <option key={t.id} value={t.id}>{t.name}{t.title ? ` · ${t.title}` : ''}</option>)}</select>
            <label className="label" htmlFor="r-t2">2. öğretmen (başka branş, isteğe bağlı)</label>
            <select id="r-t2" className="input" value={f.teacher2} onChange={set('teacher2')}><option value="">— Yok —</option>{teachers.filter(t => t.id !== f.teacher1).map(t => <option key={t.id} value={t.id}>{t.name}{t.title ? ` · ${t.title}` : ''}</option>)}</select>
            <div className="label" style={{ marginTop: 8 }}>Aldığı dersler (öğretmen seans girerken yalnızca bunları görür)</div>
            <CategoryPicker value={cats} onChange={setCats} />
          </div>
        )}
        {mode === 'staff' && (
          <div className="card">
            <label className="label" htmlFor="r-sr">Rol</label>
            <select id="r-sr" className="input" value={f.staffRole} onChange={set('staffRole')}><option value="teacher">Öğretmen</option><option value="counselor">Rehber</option><option value="admin">Yönetici</option></select>
            <label className="label" htmlFor="r-sna">Ad soyad</label><input id="r-sna" className="input" value={f.staffName} onChange={set('staffName')} />
            <label className="label" htmlFor="r-sem">E-posta (giriş adı)</label><input id="r-sem" className="input" type="email" value={f.staffEmail} onChange={set('staffEmail')} />
            <label className="label" htmlFor="r-tt">Unvan / branş</label><input id="r-tt" className="input" placeholder="Dil ve Konuşma Terapisti" value={f.title} onChange={set('title')} />
          </div>
        )}
        <button className="btn btn-primary" disabled={busy || !ready} onClick={submit}>{busy ? 'Kaydediliyor…' : mode === 'sibling' ? 'Öğrenciyi ekle' : 'Kaydet ve giriş bilgilerini oluştur'}</button>
      </div>
      {importing && <ImportSheet onClose={() => setImporting(false)} />}
    </>
  )
}

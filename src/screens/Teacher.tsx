import { isLimited, teachersOf } from '../lib/access'
import { useState } from 'react'
import { useStore } from '../store'
import { AttachmentPicker } from '../components/MediaViews'
import { useMediaPermission } from '../privacy/PrivacyScreen'
import { Avatar, Empty, Header } from '../components/ui'
import { MAX_MODULES_PER_SESSION, MONTHLY_SESSION_LIMIT, currentMonthKey, monthKeyOf } from '../lib/dates'
import { DashHero, Quick, Tiles, todayLabel } from '../components/Dash'
import { GuidanceItem } from './Guidance'
import { moduleCatalog } from '../lib/catalog'
import { CATEGORY_NAMES, categoryShort, studentCategories } from '../lib/categories'
import { useAttachments } from '../lib/useAttachments'
import { useToast } from '../lib/toastContext'
import type { ModulePick } from '../types'
import { Announcements } from './Messages'

export function TeacherHome({ onSession, onMessage, onGo }: { onSession: (studentId: string) => void; onMessage: (studentId: string) => void; onGo: (tab: 'session' | 'messages' | 'report' | 'calendar' | 'files') => void }) {
  const { me, students, sessions, guidance, monthlyCount, unreadCount, userById } = useStore()
  const [q, setQ] = useState('')
  if (!me) return null
  const mineAll = students.filter(s => !s.archived && teachersOf(s).includes(me.id))
  const term = q.trim().toLocaleLowerCase('tr-TR')
  const mine = mineAll.filter(s => !term || `${s.name} ${userById(s.parentId)?.name ?? ''}`.toLocaleLowerCase('tr-TR').includes(term))
  const mySessions = sessions.filter(x => x.teacherId === me.id && !x.archived && monthKeyOf(x.createdAt) === currentMonthKey())
  const doneIds = new Set(mySessions.map(x => x.studentId))
  const missing = mineAll.filter(s => !doneIds.has(s.id))
  return (
    <>
      <Header title="Ana Sayfa" role="teacher" />
      <div className="content">
        <DashHero title={`Merhaba, ${me.name.split(' ')[0]} 👋`} subtitle={`${todayLabel()} · Bu ay ${mySessions.length} seans girdiniz`} />
        <Tiles items={[
          { icon: '🧒', label: 'Öğrencim', value: mineAll.length },
          { icon: '📚', label: 'Bu ay seans', value: mySessions.length },
          { icon: '📭', label: 'Seansı girilmemiş', value: missing.length },
          { icon: '💬', label: 'Okunmamış', value: unreadCount() },
        ]} />
        <Quick items={[
          { icon: '➕', label: 'Seans gir', onClick: () => onGo('session') },
          { icon: '💬', label: 'Mesajlar', onClick: () => onGo('messages'), badge: unreadCount() },
          { icon: '📄', label: 'Rapor', onClick: () => onGo('report') },
          { icon: '📅', label: 'Takvim', onClick: () => onGo('calendar') },
          { icon: '📋', label: 'Öğrenci dosyası', onClick: () => onGo('files') },
        ]} />
        <Announcements />
        {guidance.length > 0 && (
          <>
            <h3 className="section-heading">Rehberden notlar</h3>
            {guidance.slice(0, 3).map(g => <GuidanceItem key={g.id} g={g} studentName={mineAll.find(x => x.id === g.studentId)?.name} canManage={false} />)}
          </>
        )}
        {missing.length > 0 && (
          <div className="card">
            <div className="card-title">Bu ay seansı girilmemiş</div>
            <div className="card-sub">{missing.slice(0, 8).map(x => x.name).join(', ')}{missing.length > 8 ? ` … +${missing.length - 8}` : ''}</div>
          </div>
        )}
        <h3 className="section-heading">Öğrencilerim ({mine.length})</h3>
        {mineAll.length > 6 && <input className="input" type="search" placeholder="Öğrenci veya veli ara…" value={q} onChange={e => setQ(e.target.value)} />}
        {mine.length === 0 && <Empty icon="🧒" title="Size atanmış öğrenci yok" hint="Yönetici öğrenci atadığında burada görünür." />}
        {mine.map(student => {
          const count = monthlyCount(student.id, me.id)
          const last = sessions.find(s => s.studentId === student.id && s.teacherId === me.id)
          const unread = unreadCount(student.id)
          return (
            <div className="card" key={student.id}>
              <div className="student-row">
                <Avatar name={student.name} />
                <div className="student-row-main">
                  <div className="card-title">{student.name}</div>
                  <div className="card-sub">{student.age} yaş · Veli: {userById(student.parentId)?.name ?? '—'}</div>
                </div>
                {isLimited(student)
                  ? <span className={'badge ' + (count >= MONTHLY_SESSION_LIMIT ? 'badge-orange' : 'badge-blue')}>Resmi · {count}/{MONTHLY_SESSION_LIMIT}</span>
                  : <span className="badge badge-green">Özel · {count} seans</span>}
              </div>
              <div className="card-sub">{last ? `Son seansınız: ${new Date(last.createdAt).toLocaleDateString('tr-TR')}` : 'Henüz seans girilmedi'}</div>
              <div className="btn-row" style={{ marginTop: 10 }}>
                <button className="btn btn-primary btn-sm" disabled={isLimited(student) && count >= MONTHLY_SESSION_LIMIT} onClick={() => onSession(student.id)}>Seans gir</button>
                <button className="btn btn-outline btn-sm" onClick={() => onMessage(student.id)}>Mesaj{unread > 0 ? ` (${unread})` : ''}</button>
              </div>
            </div>
          )
        })}
      </div>
    </>
  )
}

const HOMEWORK_TEMPLATES = [
  'Her gün 10 dakika birlikte kitap okuyun.',
  'Çalışma sayfasını evde tamamlayın.',
  'Bugün çalıştığımız etkinliği günde 2 kez tekrar edin.',
  'Günlük konuşma: gün içinde yaşananları çocuğa anlattırın.',
  'İnce motor: boncuk dizme veya hamurla oyun (10 dk).',
  'Çocuğun yaptıklarını abartmadan takdir edin.',
]

export function TeacherSession({ initialStudentId }: { initialStudentId: string | null }) {
  const { me, students, sessions, monthlyCount, addSession } = useStore()
  const toast = useToast()
  const mine = students.filter(s => !s.archived && teachersOf(s).includes(me?.id ?? ''))
  const [studentId, setStudentId] = useState(initialStudentId && mine.some(s => s.id === initialStudentId) ? initialStudentId : (mine[0]?.id ?? ''))
  const [category, setCategory] = useState(moduleCatalog[0].category)
  const [picked, setPicked] = useState<ModulePick[]>([])
  const [showAllCats, setShowAllCats] = useState(false)
  const [progress, setProgress] = useState(70)
  const [developmentNote, setDevelopmentNote] = useState('')
  const [homework, setHomework] = useState('')
  const [lessonNote, setLessonNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [warning, setWarning] = useState('')
  const attachments = useAttachments()
  const mediaPerm = useMediaPermission(studentId)
  const tplKey = 'aa-hw-templates-' + (me?.id ?? '')
  const [myTemplates, setMyTemplates] = useState<string[]>(() => {
    try { const v = JSON.parse(localStorage.getItem(tplKey) ?? '[]'); return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [] } catch { return [] }
  })
  const saveTemplates = (list: string[]) => {
    setMyTemplates(list)
    try { localStorage.setItem(tplKey, JSON.stringify(list)) } catch { /* depolama kapalıysa yalnızca bu oturumda kalır */ }
  }

  if (!me) return null
  if (mine.length === 0) {
    return (
      <>
        <Header title="Seans Girişi" role="teacher" />
        <div className="content"><Empty icon="🧒" title="Size atanmış öğrenci yok" hint="Yönetici öğrenci atadığında seans girebilirsiniz." /></div>
      </>
    )
  }

  const used = studentId ? monthlyCount(studentId, me.id) : 0
  const limitReached = used >= MONTHLY_SESSION_LIMIT
  // Kategori listesi: öğrencinin aldığı derslerle sınırlı (tanımlıysa); tanımsızsa ya da "tümünü göster" denmişse hepsi.
  const selected = mine.find(s => s.id === studentId)
  const studentCats = studentCategories(selected)
  const restricted = studentCats.length > 0 && !showAllCats
  const categoryOptions = restricted ? studentCats : CATEGORY_NAMES
  const activeCategory = categoryOptions.includes(category) ? category : categoryOptions[0]
  const isPicked = (name: string) => picked.some(p => p.category === activeCategory && p.name === name)

  const toggle = (name: string, checked: boolean) => {
    setWarning('')
    if (!checked) {
      setPicked(list => list.filter(p => !(p.category === activeCategory && p.name === name)))
      return
    }
    if (picked.length >= MAX_MODULES_PER_SESSION) {
      setWarning(`Bir seansta en fazla ${MAX_MODULES_PER_SESSION} modül seçebilirsiniz.`)
      return
    }
    setPicked(list => [...list, { category: activeCategory, name }])
  }

  const lastSession = sessions.find(x => x.studentId === studentId && x.teacherId === me.id && !x.archived)
  const copyLast = () => {
    if (!lastSession) return
    setPicked(lastSession.modules.slice(0, MAX_MODULES_PER_SESSION))
    if (lastSession.modules[0]) setCategory(lastSession.modules[0].category)
    setProgress(lastSession.progress)
    setHomework(lastSession.homework)
    setWarning('')
    toast('Geçen seanstaki modüller, ilerleme ve ev çalışması getirildi. Notları bugüne göre yazın.')
  }
  const addTemplate = (text: string) => setHomework(cur => (cur.trim() ? cur.trim() + '\n' : '') + text)
  const canSaveTemplate = homework.trim().length >= 3 && homework.trim().length <= 200 && !myTemplates.includes(homework.trim()) && !HOMEWORK_TEMPLATES.includes(homework.trim())

  const save = async () => {
    setSaving(true)
    try {
      await addSession({ studentId, modules: picked, progress, homework, developmentNote, lessonNote, files: attachments.items })
      const name = students.find(s => s.id === studentId)?.name ?? 'Öğrenci'
      toast(`${name} için seans kaydedildi, veliye bildirildi.`)
      setPicked([])
      setHomework('')
      setLessonNote('')
      setDevelopmentNote('')
      attachments.clear()
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Seans kaydedilemedi.', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <Header title="Seans Girişi" role="teacher" />
      <div className="content">
        <div className="session-limit" role="note">
          <strong>Aylık seans sınırı (sizin branşınız)</strong>
          <span>Bu ay {used}/{MONTHLY_SESSION_LIMIT} seans. Her branştan ayda en fazla {MONTHLY_SESSION_LIMIT} seans girilebilir.</span>
        </div>
        <div className="card">
          <label className="label" htmlFor="student">Öğrenci</label>
          <select id="student" className="input" value={studentId} onChange={event => {
            const cats = studentCategories(mine.find(s => s.id === event.target.value))
            setStudentId(event.target.value)
            setWarning('')
            setShowAllCats(false)
            // Yeni öğrencinin almadığı kategorilerden seçilmiş modüller listede kalmasın
            if (cats.length) setPicked(list => list.filter(p => cats.includes(p.category)))
          }}>
            {mine.map(student => <option key={student.id} value={student.id}>{student.name}</option>)}
          </select>
          {lastSession && picked.length === 0 && (
            <button type="button" className="btn btn-outline" style={{ marginTop: 8 }} onClick={copyLast}>
              ⏪ Geçen seansı kopyala · {lastSession.modules.map(m => m.name).join(' + ').slice(0, 40)}
            </button>
          )}

          <label className="label" htmlFor="module-category">Kategori</label>
          <select id="module-category" className="input" value={activeCategory} onChange={event => setCategory(event.target.value)}>
            {categoryOptions.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
          {studentCats.length > 0 && (
            <div className="card-sub" style={{ marginTop: 4 }}>
              Aldığı dersler: {studentCats.map(categoryShort).join(' · ')}{' '}
              <button type="button" className="link-btn" onClick={() => setShowAllCats(v => !v)}>{showAllCats ? 'Yalnızca öğrencinin derslerini göster' : 'Listede aradığım yok → tüm kategorileri göster'}</button>
            </div>
          )}

          <div className="module-picker-heading">
            <span className="label">Alt modüller</span>
            <span className="selection-count">{picked.length} / {MAX_MODULES_PER_SESSION} seçili</span>
          </div>
          <div className="module-options">
            {moduleCatalog.find(group => group.category === activeCategory)?.modules.map(name => (
              <label className={'module-option ' + (isPicked(name) ? 'is-selected' : '')} key={name}>
                <input type="checkbox" checked={isPicked(name)} onChange={event => toggle(name, event.target.checked)} />
                <span>{name}</span>
              </label>
            ))}
          </div>
          {warning && <p className="form-warning" role="alert">{warning}</p>}
          {picked.length > 0 && (
            <div className="selected-module-list">
              <span>Bu seansta işlenecekler</span>
              {picked.map(p => <span className="selected-module" key={p.category + p.name}>{p.name}</span>)}
            </div>
          )}

          <label className="label" htmlFor="progress">İlerleme: %{progress}</label>
          <input id="progress" className="range" type="range" min={0} max={100} step={5} value={progress} onChange={event => setProgress(Number(event.target.value))} />

          <label className="label" htmlFor="dev-note">Gelişim notu</label>
          <textarea id="dev-note" className="input" rows={3} placeholder="Bugün neler yaptık, nasıl ilerledi…" value={developmentNote} onChange={event => setDevelopmentNote(event.target.value)} />

          <label className="label" htmlFor="homework">Ev çalışması</label>
          <div className="chips" style={{ justifyContent: 'flex-start', marginBottom: 6 }} aria-label="Ev çalışması şablonları">
            {[...myTemplates, ...HOMEWORK_TEMPLATES].map(t => (
              <span key={t} className="chip tpl-chip" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <button type="button" className="tpl-add" onClick={() => addTemplate(t)}>{t.length > 28 ? t.slice(0, 28) + '…' : t}</button>
                {myTemplates.includes(t) && <button type="button" className="tpl-del" aria-label="Şablonu sil" onClick={() => saveTemplates(myTemplates.filter(x => x !== t))}>✕</button>}
              </span>
            ))}
          </div>
          <textarea id="homework" className="input" rows={2} placeholder="Evde yapılacak çalışma…" value={homework} onChange={event => setHomework(event.target.value)} />

          {canSaveTemplate && <button type="button" className="link-btn" onClick={() => saveTemplates([homework.trim(), ...myTemplates].slice(0, 12))}>➕ Bu ev çalışmasını şablon olarak kaydet</button>}

          <label className="label" htmlFor="lesson-note">Seans notu (veliyle paylaşılır)</label>
          <textarea id="lesson-note" className="input" rows={3} placeholder="Seansa dair serbest not…" value={lessonNote} onChange={event => setLessonNote(event.target.value)} />

          <span className="label">Fotoğraf / video</span>
          {mediaPerm.allowed
            ? <AttachmentPicker items={attachments.items} busy={attachments.busy} errors={attachments.errors} onAdd={attachments.add} onRemove={attachments.remove} />
            : <p className="privacy-warn" role="note">📷 {mediaPerm.reason}</p>}

          {limitReached && <p className="form-warning" role="alert">Bu öğrenci bu ay sizin branşınızda {MONTHLY_SESSION_LIMIT} seans sınırına ulaştı.</p>}
          <div style={{ height: 72 }} aria-hidden="true" />
        </div>
      </div>
      <div className="sticky-action-bar">
        <button className="btn btn-primary" disabled={saving || attachments.busy || picked.length === 0 || limitReached} onClick={save}>
          {saving ? 'Kaydediliyor…' : 'Kaydet ve veliye bildir'}
        </button>
      </div>
    </>
  )
}

import { isPhoneAccount } from '../lib/phoneLogin'
import { useBackLayer } from '../lib/backLayer'
import { useState } from 'react'
import { useStore } from '../store'
import { useToast } from '../lib/toastContext'
import { Empty, Header, Segmented } from '../components/ui'
import { kindLabel, teachersOf } from '../lib/access'
import { fmtDate } from '../lib/dates'
import { moduleCatalog } from '../lib/catalog'
import { CategoryPicker } from '../components/CategoryPicker'
import { categoryShort, studentCategories } from '../lib/categories'
import { fmtRamDate, ramDaysLeft, ramLabel, ramStage } from '../lib/ram'
import type { RamReport, Student, StudentForm } from '../types'

type Field = { key: string; label: string; kind: 'text' | 'date' | 'tel' | 'area' | 'select'; options?: string[] }

const PROFILE_FIELDS: Field[] = [
  { key: 'birthDate', label: 'Doğum tarihi', kind: 'date' },
  { key: 'gender', label: 'Cinsiyet', kind: 'select', options: ['Kız', 'Erkek'] },
  { key: 'startDate', label: 'Kuruma başlama tarihi', kind: 'date' },
  { key: 'school', label: 'Okul / sınıf', kind: 'text' },
  { key: 'diagnosis', label: 'Tanı / RAM raporu bilgisi', kind: 'area' },
  { key: 'health', label: 'İlaç, alerji, sağlık notu', kind: 'area' },
  { key: 'address', label: 'Adres', kind: 'area' },
  { key: 'motherName', label: 'Anne adı soyadı', kind: 'text' },
  { key: 'motherPhone', label: 'Anne telefonu', kind: 'tel' },
  { key: 'fatherName', label: 'Baba adı soyadı', kind: 'text' },
  { key: 'fatherPhone', label: 'Baba telefonu', kind: 'tel' },
  { key: 'emergency', label: 'Acil durumda aranacak kişi ve telefon', kind: 'text' },
  { key: 'siblings', label: 'Kardeş bilgisi', kind: 'text' },
  { key: 'familyNote', label: 'Aile hakkında genel not', kind: 'area' },
]

const ASSESS_FIELDS: Field[] = [
  { key: 'date', label: 'Değerlendirme tarihi', kind: 'date' },
  { key: 'reason', label: 'Başvuru nedeni', kind: 'area' },
  { key: 'history', label: 'Gelişim öyküsü (doğum, oturma, yürüme, konuşma)', kind: 'area' },
  { key: 'language', label: 'Dil ve iletişim', kind: 'area' },
  { key: 'motor', label: 'Motor beceriler', kind: 'area' },
  { key: 'social', label: 'Sosyal-duygusal gelişim', kind: 'area' },
  { key: 'cognitive', label: 'Bilişsel / akademik beceriler', kind: 'area' },
  { key: 'selfCare', label: 'Özbakım becerileri', kind: 'area' },
  { key: 'behavior', label: 'Davranış gözlemi', kind: 'area' },
  { key: 'tools', label: 'Uygulanan test / ölçekler', kind: 'area' },
  { key: 'recommendation', label: 'Önerilen branş ve eğitim programı', kind: 'area' },
  { key: 'summary', label: 'Sonuç / genel değerlendirme', kind: 'area' },
]

const ramText = (r?: RamReport) => {
  if (!r) return ' · ⚪ RAM yok'
  const left = ramDaysLeft(r.endDate)
  return ` · ${ramStage(left) ? '⚠️' : '✅'} RAM: ${ramLabel(left)}`
}

function show(f: Field, v: string | undefined) {
  if (!v) return '—'
  return f.kind === 'date' ? fmtDate(v + 'T12:00:00') : v
}

function FormCard({ title, note, fields, record, canEdit, onSave }: { title: string; note?: string; fields: Field[]; record?: StudentForm; canEdit: boolean; onSave: (values: Record<string, string>) => Promise<void> }) {
  const toast = useToast()
  const [editing, setEditing] = useState(false)
  const [values, setValues] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const start = () => { setValues({ ...(record?.fields ?? {}) }); setEditing(true) }
  const save = async () => {
    setBusy(true)
    try { await onSave(values); setEditing(false); toast('Kaydedildi.') } catch (e) { toast(e instanceof Error ? e.message : 'Kaydedilemedi.', 'error') } finally { setBusy(false) }
  }
  return (
    <div className="card">
      <div className="card-title">{title}</div>
      {note && <div className="card-sub">{note}</div>}
      {!editing && fields.map(f => <div key={f.key} className="card-sub" style={{ marginTop: 6 }}><strong>{f.label}:</strong> {show(f, record?.fields[f.key])}</div>)}
      {!editing && record && <div className="card-sub" style={{ marginTop: 8 }}>Son güncelleme: {fmtDate(record.updatedAt)} · {record.updatedBy}</div>}
      {!editing && canEdit && <button className="btn btn-primary" style={{ marginTop: 10 }} onClick={start}>{record ? '✏️ Düzenle' : '➕ Formu doldur'}</button>}
      {editing && (
        <>
          {fields.map(f => (
            <div key={f.key}>
              <label className="label" htmlFor={'f-' + f.key}>{f.label}</label>
              {f.kind === 'area' ? <textarea id={'f-' + f.key} className="input" rows={3} value={values[f.key] ?? ''} onChange={e => setValues(v => ({ ...v, [f.key]: e.target.value }))} />
                : f.kind === 'select' ? <select id={'f-' + f.key} className="input" value={values[f.key] ?? ''} onChange={e => setValues(v => ({ ...v, [f.key]: e.target.value }))}><option value="">Seçin…</option>{f.options?.map(o => <option key={o}>{o}</option>)}</select>
                : <input id={'f-' + f.key} className="input" type={f.kind} value={values[f.key] ?? ''} onChange={e => setValues(v => ({ ...v, [f.key]: e.target.value }))} />}
            </div>
          ))}
          <div className="btn-row" style={{ marginTop: 10 }}>
            <button className="btn btn-primary" disabled={busy} onClick={save}>{busy ? 'Kaydediliyor…' : 'Kaydet'}</button>
            <button className="btn btn-outline" onClick={() => setEditing(false)}>Vazgeç</button>
          </div>
        </>
      )}
    </div>
  )
}

/** Öğrencinin aldığı dersler: öğretmenin seans formundaki kategori listesini belirler. */
function CategoryCard({ student }: { student: Student }) {
  const { setStudentCategories } = useStore()
  const toast = useToast()
  const current = studentCategories(student)
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState<string[]>(current)
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    try { await setStudentCategories(student.id, value); setEditing(false); toast('Öğrencinin dersleri kaydedildi.') } catch (e) { toast(e instanceof Error ? e.message : 'Kaydedilemedi.', 'error') } finally { setBusy(false) }
  }
  return (
    <div className="card">
      <div className="card-title">Aldığı dersler</div>
      <div className="card-sub">Öğretmen seans girerken kategori listesinde yalnızca bunlar görünür. Boşsa tüm kategoriler görünür.</div>
      {!editing ? (
        <>
          <div className="card-sub" style={{ marginTop: 6 }}>{current.length ? current.map(categoryShort).join(' · ') : '⚪ Tanımlanmamış (tüm kategoriler görünüyor)'}</div>
          <button className="btn btn-primary" style={{ marginTop: 10 }} onClick={() => { setValue(current); setEditing(true) }}>✏️ Düzenle</button>
        </>
      ) : (
        <>
          <CategoryPicker value={value} onChange={setValue} />
          <div className="btn-row" style={{ marginTop: 10 }}>
            <button className="btn btn-primary" disabled={busy} onClick={save}>{busy ? 'Kaydediliyor…' : 'Kaydet'}</button>
            <button className="btn btn-outline" onClick={() => setEditing(false)}>Vazgeç</button>
          </div>
        </>
      )}
    </div>
  )
}

const stageClass = { expired: 'badge-orange', d15: 'badge-orange', d45: 'badge-blue' } as const

/** RAM raporu: yalnızca bitiş tarihi zorunlu; başlangıç, eğitim modülleri ve kısa not opsiyonel. */
function RamCard({ studentId, report }: { studentId: string; report?: RamReport }) {
  const { saveRamReport, deleteRamReport } = useStore()
  const toast = useToast()
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [end, setEnd] = useState('')
  const [start, setStart] = useState('')
  const [note, setNote] = useState('')
  const [mods, setMods] = useState<string[]>([])
  const begin = () => { setEnd(report?.endDate ?? ''); setStart(report?.startDate ?? ''); setNote(report?.note ?? ''); setMods(report?.modules ?? []); setEditing(true) }
  const toggle = (m: string) => setMods(list => (list.includes(m) ? list.filter(x => x !== m) : [...list, m]))
  const run = async (fn: () => Promise<void>, ok: string) => {
    setBusy(true)
    try { await fn(); setEditing(false); toast(ok) } catch (e) { toast(e instanceof Error ? e.message : 'Kaydedilemedi.', 'error') } finally { setBusy(false) }
  }
  // Katalogdaki ve (Excel'den gelen) katalog dışı modüller birlikte listelenir
  const catalogNames = new Set(moduleCatalog.flatMap(c => c.modules))
  const extra = mods.filter(m => !catalogNames.has(m))
  const left = report ? ramDaysLeft(report.endDate) : null
  const stage = left === null ? null : ramStage(left)
  return (
    <div className="card">
      <div className="card-title">RAM raporu {stage && left !== null && <span className={'badge ' + stageClass[stage]}>{ramLabel(left)}</span>}</div>
      <div className="card-sub">Yalnızca bitiş tarihi zorunludur. Bitişe 45 ve 15 gün kala Dikkat panelinde görünür.</div>
      {!editing && (
        <>
          {report ? (
            <>
              <div className="card-sub" style={{ marginTop: 6 }}><strong>Bitiş tarihi:</strong> {fmtRamDate(report.endDate)}{left !== null && !stage ? ` · ${ramLabel(left)}` : ''}</div>
              <div className="card-sub" style={{ marginTop: 6 }}><strong>Başlangıç tarihi:</strong> {report.startDate ? fmtRamDate(report.startDate) : '—'}</div>
              <div className="card-sub" style={{ marginTop: 6 }}><strong>Eğitim modülleri:</strong> {report.modules.length ? report.modules.join(', ') : '—'}</div>
              <div className="card-sub" style={{ marginTop: 6 }}><strong>Not:</strong> {report.note || '—'}</div>
            </>
          ) : <div className="card-sub" style={{ marginTop: 6 }}>⚪ RAM raporu girilmemiş.</div>}
          <button className="btn btn-primary" style={{ marginTop: 10 }} onClick={begin}>{report ? '✏️ Düzenle' : '➕ RAM raporu ekle'}</button>
        </>
      )}
      {editing && (
        <>
          <label className="label" htmlFor="ram-end">Bitiş tarihi (zorunlu)</label>
          <input id="ram-end" className="input" type="date" value={end} onChange={e => setEnd(e.target.value)} />
          <label className="label" htmlFor="ram-start">Başlangıç tarihi (opsiyonel)</label>
          <input id="ram-start" className="input" type="date" value={start} onChange={e => setStart(e.target.value)} />
          <label className="label" htmlFor="ram-note">Kısa not (opsiyonel)</label>
          <input id="ram-note" className="input" maxLength={300} value={note} onChange={e => setNote(e.target.value)} />
          <div className="label" style={{ marginTop: 8 }}>Eğitim modülleri (opsiyonel)</div>
          {moduleCatalog.map(c => (
            <details key={c.category} style={{ marginTop: 4 }}>
              <summary className="card-sub">{c.category}{c.modules.some(m => mods.includes(m)) ? ' ✔' : ''}</summary>
              {c.modules.map(m => (
                <label key={m} className="card-sub" style={{ display: 'block', marginTop: 4 }}>
                  <input type="checkbox" checked={mods.includes(m)} onChange={() => toggle(m)} /> {m}
                </label>
              ))}
            </details>
          ))}
          {extra.length > 0 && (
            <div style={{ marginTop: 6 }}>
              <div className="card-sub">Diğer (Excel'den gelen):</div>
              {extra.map(m => (
                <label key={m} className="card-sub" style={{ display: 'block', marginTop: 4 }}>
                  <input type="checkbox" checked onChange={() => toggle(m)} /> {m}
                </label>
              ))}
            </div>
          )}
          <div className="btn-row" style={{ marginTop: 10 }}>
            <button className="btn btn-primary" disabled={busy || !end} onClick={() => run(() => saveRamReport(studentId, { endDate: end, startDate: start || undefined, modules: mods, note }), 'RAM raporu kaydedildi.')}>{busy ? 'Kaydediliyor…' : 'Kaydet'}</button>
            <button className="btn btn-outline" onClick={() => setEditing(false)}>Vazgeç</button>
            {report && <button className="btn btn-outline" disabled={busy} onClick={() => { if (window.confirm('RAM raporu kaydı silinsin mi?')) void run(() => deleteRamReport(studentId), 'RAM raporu silindi.') }}>🗑️ Sil</button>}
          </div>
        </>
      )}
    </div>
  )
}

/** Öğrenci dosyası: genel bilgi (öğretmen, müdür, rehber görür) ve ön değerlendirme (yalnızca müdür ve rehber). */
export function StudentFileScreen({ initialStudentId }: { initialStudentId: string | null }) {
  const { me, students, profiles, assessments, ramReports, userById, saveProfile, saveAssessment } = useStore()
  const [q, setQ] = useState('')
  const [id, setId] = useState<string | null>(initialStudentId)
  useBackLayer(!!id, () => setId(null))
  const [view, setView] = useState<'info' | 'ram' | 'assess'>('info')
  if (!me) return null
  const canEdit = me.role === 'admin' || me.role === 'counselor'
  const norm = (t: string) => t.toLocaleLowerCase('tr-TR')
  const student = students.find(s => s.id === id && !s.archived)

  if (student) {
    const parent = userById(student.parentId)
    const profile = profiles.find(p => p.studentId === student.id)
    const assess = assessments.find(a => a.studentId === student.id)
    return (
      <>
        <Header title={student.name} role={me.role} onBack={() => setId(null)} />
        <div className="content">
          <div className="card">
            <div className="card-sub">{kindLabel(student)} · {student.age} yaş</div>
            <div className="card-sub">Veli: {parent?.name ?? '—'}{parent?.phone ? ` · ${parent.phone}` : ''}{parent?.email && !isPhoneAccount(parent.email) ? ` · ${parent.email}` : ''}</div>
            <div className="card-sub">Öğretmenler: {teachersOf(student).map(t => userById(t)?.name).filter(Boolean).join(', ') || '—'}</div>
          </div>
          {canEdit && <CategoryCard key={student.id} student={student} />}
          {canEdit && <Segmented value={view} onChange={setView} options={[{ value: 'info', label: 'Genel bilgi' }, { value: 'ram', label: '📑 RAM' }, { value: 'assess', label: '🔒 Ön değerlendirme' }]} />}
          {canEdit && view === 'ram' ? <RamCard key={student.id} studentId={student.id} report={ramReports.find(r => r.studentId === student.id)} />
            : view === 'info' || !canEdit
            ? <FormCard title="Öğrenci ve aile genel bilgi formu" note={canEdit ? undefined : 'Bu form yalnızca görüntülenir; düzenlemeyi müdür ve rehberlik yapar.'} fields={PROFILE_FIELDS} record={profile} canEdit={canEdit} onSave={v => saveProfile(student.id, v)} />
            : <FormCard title="Rehberlik ön değerlendirmesi" note="Bu form yalnızca müdür ve rehberlik tarafından görülür; öğretmenler ve veli göremez." fields={ASSESS_FIELDS} record={assess} canEdit onSave={v => saveAssessment(student.id, v)} />}
        </div>
      </>
    )
  }

  const list = students.filter(s => !s.archived && norm(`${s.name} ${userById(s.parentId)?.name ?? ''}`).includes(norm(q.trim())))
  return (
    <>
      <Header title="Öğrenci Dosyası" role={me.role} />
      <div className="content">
        <input className="input" placeholder="Öğrenci veya veli ara…" value={q} onChange={e => setQ(e.target.value)} />
        {list.length === 0 && <Empty icon="📋" title="Öğrenci bulunamadı" hint="Aramayı değiştirin." />}
        {list.slice(0, 60).map(s => (
          <div key={s.id} className="card row-card" role="button" tabIndex={0} onClick={() => { setId(s.id); setView('info') }} onKeyDown={e => e.key === 'Enter' && (setId(s.id), setView('info'))}>
            <div className="card-title">{s.name}</div>
            <div className="card-sub">{profiles.some(p => p.studentId === s.id) ? '✅ Genel bilgi dolu' : '⚪ Genel bilgi boş'}{canEdit ? (assessments.some(a => a.studentId === s.id) ? ' · ✅ Ön değerlendirme var' : ' · ⚪ Ön değerlendirme yok') : ''}{canEdit ? ramText(ramReports.find(r => r.studentId === s.id)) : ''}</div>
          </div>
        ))}
        {list.length > 60 && <div className="card-sub">İlk 60 öğrenci gösteriliyor, aramayı daraltın.</div>}
      </div>
    </>
  )
}

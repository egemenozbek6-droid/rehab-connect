import { useEffect, useState } from 'react'
import { useBackLayer } from '../lib/backLayer'
import { useStore } from '../store'
import { Empty, Header, Segmented } from '../components/ui'
import { SessionCard } from '../components/SessionCard'
import { isLimited, kindLabel, teachersOf } from '../lib/access'
import { MONTHLY_SESSION_LIMIT, currentMonthKey, fmtDate, monthKeyOf } from '../lib/dates'
import { GuidanceList } from './Guidance'

export function ArchiveScreen({ onAddStudent }: { onAddStudent?: () => void }) {
  const { me, users, students, sessions, media, userById, loadStudentHistory } = useStore()
  const [teacherId, setTeacherId] = useState<string | null>(null)
  const [studentId, setStudentId] = useState<string | null>(null)
  useBackLayer(!!teacherId, () => { setTeacherId(null); setQ('') })
  useBackLayer(!!studentId, () => { setStudentId(null); setBranch('all') })
  useEffect(() => { if (studentId) void loadStudentHistory(studentId) }, [studentId, loadStudentHistory])
  const [branch, setBranch] = useState('all')
  const [q, setQ] = useState('')
  const [branchTitle, setBranchTitle] = useState('all')
  const [kindFilter, setKindFilter] = useState<'all' | 'official' | 'private'>('all')
  const [tab, setTab] = useState<'students' | 'teachers'>('students')
  const [teacherFilter, setTeacherFilter] = useState('all')
  const [onlyNoSession, setOnlyNoSession] = useState(false)
  const [shown, setShown] = useState(50)
  useEffect(() => setShown(50), [q, kindFilter, teacherFilter, branchTitle, onlyNoSession])
  if (!me) return null

  const norm = (t: string) => t.toLocaleLowerCase('tr-TR')
  const active = students.filter(s => !s.archived)
  const tName = (id: string) => userById(id)?.name ?? '—'
  const student = active.find(s => s.id === studentId)

  if (student) {
    const parent = userById(student.parentId)
    const list = sessions.filter(s => s.studentId === student.id && !s.archived && (branch === 'all' || s.teacherId === branch)).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    const allOfStudent = sessions.filter(s => s.studentId === student.id && !s.archived).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    const hwTotal = allOfStudent.filter(s => s.homework).length
    const hwDone = allOfStudent.filter(s => s.homeworkStatus === 'done').length
    return (
      <>
        <Header title={student.name} role={me.role} onBack={() => { setStudentId(null); setBranch('all') }} />
        <div className="content">
          <div className="card">
            <div className="card-sub">{kindLabel(student)} · Veli: {parent?.name ?? '—'}{parent?.phone ? ` (${parent.phone})` : ''}</div>
            {teachersOf(student).map(id => {
              const c = sessions.filter(x => x.studentId === student.id && x.teacherId === id && !x.archived && monthKeyOf(x.createdAt) === currentMonthKey()).length
              return <div key={id} className="card-sub">{userById(id)?.title ?? 'Öğretmen'} · {tName(id)}: bu ay {c}{isLimited(student) ? `/${MONTHLY_SESSION_LIMIT}` : ''} seans</div>
            })}
            <div className="card-sub">Son seans: {allOfStudent[0] ? fmtDate(allOfStudent[0].createdAt) : 'yok'}</div>
            {hwTotal > 0 && <div className="card-sub">Ev çalışması: {hwDone}/{hwTotal} yapıldı</div>}
            {allOfStudent.filter(x => x.homework).slice(0, 5).map(x => (
              <div key={x.id} className="card-sub">🏠 {fmtDate(x.createdAt)} · {x.homework.slice(0, 60)} — {x.homeworkStatus === 'done' ? '✅ Yapıldı' : x.homeworkStatus === 'not_done' ? '⏳ Yapılamadı' : 'veli yanıtı bekleniyor'}</div>
            ))}
          </div>
          <div className="chips">
            <button className={'btn ' + (branch === 'all' ? 'btn-primary' : 'btn-outline')} onClick={() => setBranch('all')}>Tümü</button>
            {teachersOf(student).map(id => (
              <button key={id} className={'btn ' + (branch === id ? 'btn-primary' : 'btn-outline')} onClick={() => setBranch(id)}>{userById(id)?.title ?? tName(id)} · {tName(id)}</button>
            ))}
          </div>
          {list.length === 0 && <Empty icon="📚" title="Seans kaydı yok" hint="Bu filtrede seans bulunmuyor." />}
          {list.map(s => <SessionCard key={s.id} session={s} teacherName={`${tName(s.teacherId)}${userById(s.teacherId)?.title ? ' · ' + userById(s.teacherId)?.title : ''}`} media={media.filter(m => m.sessionId === s.id)} />)}
          <GuidanceList studentId={student.id} />
        </div>
      </>
    )
  }

  if (teacherId) {
    const list = active.filter(s => teachersOf(s).includes(teacherId) && norm(s.name).includes(norm(q.trim())) && (kindFilter === 'all' || (s.kind === 'private' ? 'private' : 'official') === kindFilter))
    return (
      <>
        <Header title={tName(teacherId)} role={me.role} onBack={() => { setTeacherId(null); setQ('') }} />
        <div className="content">
          <input className="input" placeholder="Öğrenci ara…" value={q} onChange={e => setQ(e.target.value)} />
          <Segmented value={kindFilter} onChange={setKindFilter} options={[{ value: 'all', label: 'Hepsi' }, { value: 'official', label: 'Resmi' }, { value: 'private', label: 'Özel' }]} />
          {list.length === 0 && <Empty icon="🧒" title="Öğrenci yok" hint="Bu öğretmene bağlı öğrenci bulunamadı." />}
          {list.map(s => {
            const others = teachersOf(s).filter(id => id !== teacherId)
            const count = sessions.filter(x => x.studentId === s.id && x.teacherId === teacherId && !x.archived).length
            const p = userById(s.parentId)
            return (
              <div key={s.id} className="card row-card" role="button" tabIndex={0} onClick={() => { setStudentId(s.id); setBranch(teacherId) }} onKeyDown={e => e.key === 'Enter' && (setStudentId(s.id), setBranch(teacherId))}>
                <div className="card-title">{s.name}</div>
                <div className="card-sub">{kindLabel(s)} · {count} seans · Veli: {p?.name ?? '—'}{p?.phone ? ` (${p.phone})` : ''}</div>
                {others.length > 0 && <div className="card-sub">Diğer: {others.map(id => `${tName(id)} (${userById(id)?.title ?? 'öğretmen'})`).join(', ')}</div>}
              </div>
            )
          })}
        </div>
      </>
    )
  }

  const ids = new Set(active.flatMap(teachersOf))
  if (me.role === 'admin') users.filter(u => u.role === 'teacher' && !u.archived).forEach(u => ids.add(u.id))
  const titles = [...new Set([...ids].map(id => userById(id)?.title).filter((t): t is string => !!t))].sort((a, b) => a.localeCompare(b, 'tr'))

  const month = currentMonthKey()
  const teacherMonth = new Map<string, number>()
  const studentMonth = new Map<string, number>()
  const lastSession = new Map<string, string>()
  for (const x of sessions) {
    if (x.archived) continue
    if (monthKeyOf(x.createdAt) === month) {
      teacherMonth.set(x.teacherId, (teacherMonth.get(x.teacherId) ?? 0) + 1)
      studentMonth.set(x.studentId, (studentMonth.get(x.studentId) ?? 0) + 1)
    }
    const prev = lastSession.get(x.studentId)
    if (!prev || x.createdAt > prev) lastSession.set(x.studentId, x.createdAt)
  }
  const query = norm(q.trim())
  const titleMatch = (tid: string) => branchTitle === 'all' || userById(tid)?.title === branchTitle
  const sortedTeachers = [...ids].sort((a, b) => tName(a).localeCompare(tName(b), 'tr'))
  const teachers = sortedTeachers.filter(titleMatch).filter(id => norm(`${tName(id)} ${userById(id)?.title ?? ''}`).includes(query))
  const noSessionCount = active.filter(s => !studentMonth.get(s.id)).length
  const studentList = active
    .filter(s => kindFilter === 'all' || (s.kind === 'private' ? 'private' : 'official') === kindFilter)
    .filter(s => (teacherFilter === 'all' ? branchTitle === 'all' || teachersOf(s).some(titleMatch) : teachersOf(s).includes(teacherFilter)))
    .filter(s => !onlyNoSession || !studentMonth.get(s.id))
    .filter(s => {
      if (!query) return true
      const p = userById(s.parentId)
      return norm(`${s.name} ${p?.name ?? ''} ${p?.phone ?? ''} ${teachersOf(s).map(tName).join(' ')}`).includes(query)
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'tr'))
  const openStudent = (id: string) => { setStudentId(id); setBranch('all') }

  return (
    <>
      <Header title={tab === 'students' ? 'Öğrenciler' : 'Öğretmenler'} role={me.role} />
      <div className="content">
        {onAddStudent && (me.role === 'admin' || me.role === 'counselor') && (
          <button className="btn btn-primary" style={{ marginBottom: 12 }} onClick={onAddStudent}>
            ➕ Öğrenci ekle
          </button>
        )}
        <Segmented value={tab} onChange={setTab} options={[{ value: 'students', label: `🧒 Öğrenciler (${active.length})` }, { value: 'teachers', label: `👩‍🏫 Öğretmenler (${ids.size})` }]} />
        <input className="input" placeholder={tab === 'students' ? 'Öğrenci, veli, telefon veya öğretmen ara…' : 'Öğretmen veya branş ara…'} value={q} onChange={e => setQ(e.target.value)} />
        {titles.length > 1 && (
          <div className="chips" style={{ justifyContent: 'flex-start' }}>
            <button className={'chip' + (branchTitle === 'all' ? ' active' : '')} onClick={() => setBranchTitle('all')}>Tüm branşlar</button>
            {titles.map(t => <button key={t} className={'chip' + (branchTitle === t ? ' active' : '')} onClick={() => setBranchTitle(t)}>{t}</button>)}
          </div>
        )}

        {tab === 'students' && (
          <>
            <Segmented value={kindFilter} onChange={setKindFilter} options={[{ value: 'all', label: 'Hepsi' }, { value: 'official', label: 'Resmi' }, { value: 'private', label: 'Özel' }]} />
            <select className="input" aria-label="Öğretmene göre" value={teacherFilter} onChange={e => setTeacherFilter(e.target.value)}>
              <option value="all">Tüm öğretmenler</option>
              {sortedTeachers.filter(titleMatch).map(id => <option key={id} value={id}>{tName(id)}</option>)}
            </select>
            <div className="chips" style={{ justifyContent: 'flex-start' }}>
              <button className={'chip' + (onlyNoSession ? ' active' : '')} onClick={() => setOnlyNoSession(v => !v)}>⚠️ Bu ay seansı yok ({noSessionCount})</button>
            </div>
            <div className="card-sub" style={{ marginBottom: 8 }}>{studentList.length} öğrenci</div>
            {studentList.length === 0 && <Empty icon="🧒" title="Öğrenci bulunamadı" hint="Aramayı ya da filtreleri değiştirin." />}
            {studentList.slice(0, shown).map(s => {
              const last = lastSession.get(s.id)
              const count = studentMonth.get(s.id)
              const parent = userById(s.parentId)
              return (
                <div key={s.id} className="card row-card" role="button" tabIndex={0} onClick={() => openStudent(s.id)} onKeyDown={e => e.key === 'Enter' && openStudent(s.id)}>
                  <div className="card-title">{s.name} <span className={'badge ' + (s.kind === 'private' ? 'badge-green' : 'badge-blue')}>{s.kind === 'private' ? 'Özel' : 'Resmi'}</span></div>
                  <div className="card-sub">Veli: {parent?.name ?? '—'}{parent?.phone ? ` · 📞 ${parent.phone}` : ''}</div>
                  <div className="card-sub">{teachersOf(s).map(id => `${tName(id)}${userById(id)?.title ? ` (${userById(id)?.title})` : ''}`).join(', ') || 'öğretmen atanmamış'}</div>
                  <div className="card-sub">{count ? `Bu ay ${count} seans` : '⚠️ Bu ay seans yok'}{last ? ` · son seans ${fmtDate(last)}` : ''}</div>
                </div>
              )
            })}
            {studentList.length > shown && <button className="btn btn-outline" onClick={() => setShown(n => n + 50)}>Daha fazla göster ({studentList.length - shown} öğrenci daha)</button>}
          </>
        )}

        {tab === 'teachers' && (
          <>
            {teachers.length === 0 && <Empty icon="👩‍🏫" title="Öğretmen bulunamadı" hint="Aramayı değiştirin." />}
            {teachers.map(id => (
              <div key={id} className="card row-card" role="button" tabIndex={0} onClick={() => { setTeacherId(id); setQ('') }} onKeyDown={e => e.key === 'Enter' && (setTeacherId(id), setQ(''))}>
                <div className="card-title">{tName(id)}</div>
                <div className="card-sub">{userById(id)?.title ?? 'Öğretmen'} · {active.filter(s => teachersOf(s).includes(id)).length} öğrenci · bu ay {teacherMonth.get(id) ?? 0} seans</div>
              </div>
            ))}
          </>
        )}
      </div>
    </>
  )
}

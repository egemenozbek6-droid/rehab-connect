import { useEffect, useState } from 'react'
import { useStore } from '../store'
import { Empty, Header, Segmented } from '../components/ui'
import { SessionCard } from '../components/SessionCard'
import { isLimited, kindLabel, teachersOf } from '../lib/access'
import { MONTHLY_SESSION_LIMIT, currentMonthKey, fmtDate, monthKeyOf } from '../lib/dates'
import { GuidanceList } from './Guidance'

/** Öğretmen → öğrenci → seans arşivi (yönetici ve rehber için). */
export function ArchiveScreen() {
  const { me, users, students, sessions, media, userById, loadStudentHistory } = useStore()
  const [teacherId, setTeacherId] = useState<string | null>(null)
  const [studentId, setStudentId] = useState<string | null>(null)
  useEffect(() => { if (studentId) void loadStudentHistory(studentId) }, [studentId, loadStudentHistory])
  const [branch, setBranch] = useState('all')
  const [q, setQ] = useState('')
  const [branchTitle, setBranchTitle] = useState('all')
  const [kindFilter, setKindFilter] = useState<'all' | 'official' | 'private'>('all')
  if (!me) return null

  const norm = (t: string) => t.toLocaleLowerCase('tr-TR')
  const active = students.filter(s => !s.archived)
  const tName = (id: string) => userById(id)?.name ?? '—'
  const student = active.find(s => s.id === studentId)

  if (student) {
    const list = sessions.filter(s => s.studentId === student.id && !s.archived && (branch === 'all' || s.teacherId === branch)).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    const allOfStudent = sessions.filter(s => s.studentId === student.id && !s.archived).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    const hwTotal = allOfStudent.filter(s => s.homework).length
    const hwDone = allOfStudent.filter(s => s.homeworkStatus === 'done').length
    return (
      <>
        <Header title={student.name} role={me.role} onBack={() => { setStudentId(null); setBranch('all') }} />
        <div className="content">
          <div className="card">
            <div className="card-sub">{kindLabel(student)} · Veli: {tName(student.parentId)}</div>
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
            return (
              <div key={s.id} className="card row-card" role="button" tabIndex={0} onClick={() => { setStudentId(s.id); setBranch(teacherId) }} onKeyDown={e => e.key === 'Enter' && (setStudentId(s.id), setBranch(teacherId))}>
                <div className="card-title">{s.name}</div>
                <div className="card-sub">{kindLabel(s)} · {count} seans · Veli: {tName(s.parentId)}</div>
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
  const monthCount = new Map<string, number>()
  for (const x of sessions) if (!x.archived && monthKeyOf(x.createdAt) === currentMonthKey()) monthCount.set(x.teacherId, (monthCount.get(x.teacherId) ?? 0) + 1)
  const teachers = [...ids].filter(id => branchTitle === 'all' || userById(id)?.title === branchTitle).filter(id => norm(`${tName(id)} ${userById(id)?.title ?? ''}`).includes(norm(q.trim()))).sort((a, b) => tName(a).localeCompare(tName(b), 'tr'))
  return (
    <>
      <Header title="Öğretmenler" role={me.role} />
      <div className="content">
        <input className="input" placeholder="Öğrenci, veli, öğretmen veya branş ara…" value={q} onChange={e => setQ(e.target.value)} />
        {titles.length > 1 && (
          <div className="chips" style={{ justifyContent: 'flex-start' }}>
            <button className={'chip' + (branchTitle === 'all' ? ' active' : '')} onClick={() => setBranchTitle('all')}>Tüm branşlar</button>
            {titles.map(t => <button key={t} className={'chip' + (branchTitle === t ? ' active' : '')} onClick={() => setBranchTitle(t)}>{t}</button>)}
          </div>
        )}
        {q.trim().length >= 2 && active.filter(s => norm(`${s.name} ${tName(s.parentId)}`).includes(norm(q.trim()))).slice(0, 8).map(s => (
          <div key={s.id} className="card row-card" role="button" tabIndex={0} onClick={() => { setStudentId(s.id); setBranch('all') }} onKeyDown={e => e.key === 'Enter' && (setStudentId(s.id), setBranch('all'))}>
            <div className="card-title">🧒 {s.name}</div>
            <div className="card-sub">{kindLabel(s)} · Veli: {tName(s.parentId)} · {teachersOf(s).map(tName).join(', ')}</div>
          </div>
        ))}
        {teachers.length === 0 && <Empty icon="🗂️" title="Öğretmen bulunamadı" hint="Aramayı değiştirin." />}
        {teachers.map(id => (
          <div key={id} className="card row-card" role="button" tabIndex={0} onClick={() => { setTeacherId(id); setQ('') }} onKeyDown={e => e.key === 'Enter' && (setTeacherId(id), setQ(''))}>
            <div className="card-title">{tName(id)}</div>
            <div className="card-sub">{userById(id)?.title ?? 'Öğretmen'} · {active.filter(s => teachersOf(s).includes(id)).length} öğrenci · bu ay {monthCount.get(id) ?? 0} seans</div>
          </div>
        ))}
      </div>
    </>
  )
}

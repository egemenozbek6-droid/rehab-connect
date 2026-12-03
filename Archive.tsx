import { useState } from 'react'
import { useStore } from '../store'
import { Empty, Header } from '../components/ui'
import { SessionCard } from '../components/SessionCard'
import { teachersOf } from '../lib/access'

/** Öğretmen → öğrenci → seans arşivi (yönetici ve rehber için). */
export function ArchiveScreen() {
  const { me, users, students, sessions, media, userById } = useStore()
  const [teacherId, setTeacherId] = useState<string | null>(null)
  const [studentId, setStudentId] = useState<string | null>(null)
  const [branch, setBranch] = useState('all')
  const [q, setQ] = useState('')
  if (!me) return null

  const norm = (t: string) => t.toLocaleLowerCase('tr-TR')
  const active = students.filter(s => !s.archived)
  const tName = (id: string) => userById(id)?.name ?? '—'
  const student = active.find(s => s.id === studentId)

  if (student) {
    const list = sessions.filter(s => s.studentId === student.id && !s.archived && (branch === 'all' || s.teacherId === branch)).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    return (
      <>
        <Header title={student.name} role={me.role} onBack={() => { setStudentId(null); setBranch('all') }} />
        <div className="content">
          <div className="card"><div className="card-sub">Veli: {tName(student.parentId)}</div></div>
          <div className="chips">
            <button className={'btn ' + (branch === 'all' ? 'btn-primary' : 'btn-outline')} onClick={() => setBranch('all')}>Tümü</button>
            {teachersOf(student).map(id => (
              <button key={id} className={'btn ' + (branch === id ? 'btn-primary' : 'btn-outline')} onClick={() => setBranch(id)}>{userById(id)?.title ?? tName(id)} · {tName(id)}</button>
            ))}
          </div>
          {list.length === 0 && <Empty icon="📚" title="Seans kaydı yok" hint="Bu filtrede seans bulunmuyor." />}
          {list.map(s => <SessionCard key={s.id} session={s} teacherName={`${tName(s.teacherId)}${userById(s.teacherId)?.title ? ' · ' + userById(s.teacherId)?.title : ''}`} media={media.filter(m => m.sessionId === s.id)} />)}
        </div>
      </>
    )
  }

  if (teacherId) {
    const list = active.filter(s => teachersOf(s).includes(teacherId) && norm(s.name).includes(norm(q.trim())))
    return (
      <>
        <Header title={tName(teacherId)} role={me.role} onBack={() => { setTeacherId(null); setQ('') }} />
        <div className="content">
          <input className="input" placeholder="Öğrenci ara…" value={q} onChange={e => setQ(e.target.value)} />
          {list.length === 0 && <Empty icon="🧒" title="Öğrenci yok" hint="Bu öğretmene bağlı öğrenci bulunamadı." />}
          {list.map(s => {
            const others = teachersOf(s).filter(id => id !== teacherId)
            const count = sessions.filter(x => x.studentId === s.id && x.teacherId === teacherId && !x.archived).length
            return (
              <div key={s.id} className="card row-card" role="button" tabIndex={0} onClick={() => { setStudentId(s.id); setBranch(teacherId) }} onKeyDown={e => e.key === 'Enter' && (setStudentId(s.id), setBranch(teacherId))}>
                <div className="card-title">{s.name}</div>
                <div className="card-sub">{count} seans · Veli: {tName(s.parentId)}</div>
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
  const teachers = [...ids].filter(id => norm(`${tName(id)} ${userById(id)?.title ?? ''}`).includes(norm(q.trim()))).sort((a, b) => tName(a).localeCompare(tName(b), 'tr'))
  return (
    <>
      <Header title="Öğretmenler" role={me.role} />
      <div className="content">
        <input className="input" placeholder="Öğretmen veya branş ara…" value={q} onChange={e => setQ(e.target.value)} />
        {teachers.length === 0 && <Empty icon="🗂️" title="Öğretmen bulunamadı" hint="Aramayı değiştirin." />}
        {teachers.map(id => (
          <div key={id} className="card row-card" role="button" tabIndex={0} onClick={() => { setTeacherId(id); setQ('') }} onKeyDown={e => e.key === 'Enter' && (setTeacherId(id), setQ(''))}>
            <div className="card-title">{tName(id)}</div>
            <div className="card-sub">{userById(id)?.title ?? 'Öğretmen'} · {active.filter(s => teachersOf(s).includes(id)).length} öğrenci</div>
          </div>
        ))}
      </div>
    </>
  )
}

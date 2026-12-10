import { useState } from 'react'
import { useStore } from '../../store'
import { Avatar, Field, Sheet } from '../../components/ui'
import { teachersOf } from '../../lib/access'

export function NewMessageSheet({ onClose, onPick }: { onClose: () => void; onPick: (studentId: string, channel: 'parent' | 'staff') => void }) {
  const { me, students, userById } = useStore()
  const [q, setQ] = useState('')
  const term = q.trim().toLocaleLowerCase('tr-TR')
  const matches = students
    .filter(s => !s.archived && (!term || `${s.name} ${userById(s.parentId)?.name ?? ''} ${teachersOf(s).map(id => userById(id)?.name ?? '').join(' ')}`.toLocaleLowerCase('tr-TR').includes(term)))
    .slice(0, 12)
  const canStaff = me?.role === 'admin' || me?.role === 'teacher'
  return (
    <Sheet title="Yeni mesaj" onClose={onClose}>
      <Field label="Öğrenci, veli veya öğretmen ara">
        <input className="input" type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Örn. Ali Demir" autoFocus />
      </Field>
      {matches.length === 0 && <p className="card-sub">Eşleşen öğrenci yok.</p>}
      {matches.map(s => (
        <div className="card" key={s.id}>
          <div className="student-row">
            <Avatar name={s.name} />
            <div className="student-row-main">
              <div className="card-title">{s.name}</div>
              <div className="card-sub">Veli: {userById(s.parentId)?.name ?? '—'} · Öğretmen: {teachersOf(s).map(id => userById(id)?.name).filter(Boolean).join(', ') || '—'}</div>
            </div>
          </div>
          <div className="btn-row" style={{ marginTop: 8 }}>
            <button className="btn btn-primary btn-sm" onClick={() => onPick(s.id, 'parent')}>💬 Veli ile</button>
            {canStaff && <button className="btn btn-outline btn-sm" onClick={() => onPick(s.id, 'staff')}>🔒 {me?.role === 'admin' ? 'Öğretmenle özel' : 'Yönetimle özel'}</button>}
          </div>
        </div>
      ))}
    </Sheet>
  )
}

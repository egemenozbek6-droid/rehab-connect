import { useState } from 'react'
import { useStore } from '../../store'
import { Avatar, Header, Segmented } from '../../components/ui'
import { isLimited, teachersOf } from '../../lib/access'
import { useToast } from '../../lib/toastContext'
import { ImportSheet } from '../Import'
import { StudentForm, UserForm, UserRow } from './AdminForms'
import { CloseAccountSheet } from './CloseAccountSheet'
import type { User } from '../../types'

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
  const [closing, setClosing] = useState<User | null>(null)

  const archive = async (kind: 'user' | 'student', id: string, archived: boolean, opts?: { withStudents?: boolean }) => {
    try {
      await setArchived(kind, id, archived, opts)
      toast(archived ? (kind === 'user' ? 'Hesap kapatıldı. Geri açmak için listeden "Geri aç"a basın.' : 'Arşivlendi. Geri almak için listeden açabilirsiniz.') : kind === 'user' ? 'Hesap geri açıldı.' : 'Geri alındı.')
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
      <Header title="Kişiler ve hesaplar" role="admin" />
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
                <button className="btn btn-outline btn-sm" onClick={() => { if (student.archived || window.confirm(`${student.name} arşivlensin mi? Kayıtları silinmez, listeden kalkar; istediğiniz zaman geri alabilirsiniz.`)) void archive('student', student.id, !student.archived) }}>{student.archived ? 'Geri al' : 'Arşivle'}</button>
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
            onArchive={() => setClosing(user)}
          />
        ))}

        {tab === 'counselors' && counselors.map(user => (
          <UserRow
            key={user.id}
            user={user}
            subtitle={user.title ?? 'Rehber Öğretmen'}
            onEdit={() => setForm({ kind: 'counselors', id: user.id })}
            onArchive={() => setClosing(user)}
          />
        ))}

        {tab === 'admins' && admins.map(user => (
          <UserRow
            key={user.id}
            user={user}
            subtitle={user.title ?? 'Yönetici'}
            onEdit={() => setForm({ kind: 'admins', id: user.id })}
            onArchive={() => setClosing(user)}
          />
        ))}

        {tab === 'parents' && parents.map(user => (
          <UserRow
            key={user.id}
            user={user}
            subtitle={`Çocuk: ${students.filter(s => s.parentId === user.id).map(s => s.name).join(', ') || 'bağlı değil'}`}
            onEdit={() => setForm({ kind: 'parents', id: user.id })}
            onArchive={() => setClosing(user)}
          />
        ))}
      </div>

      {closing && (
        <CloseAccountSheet
          user={closing}
          onClose={() => setClosing(null)}
          onConfirm={async withStudents => { await archive('user', closing.id, !closing.archived, { withStudents }); setClosing(null) }}
        />
      )}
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

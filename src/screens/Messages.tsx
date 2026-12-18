import { useMemo, useState } from 'react'
import { useBackLayer } from '../lib/backLayer'
import { useStore } from '../store'
import { Avatar, Empty, Header, Segmented } from '../components/ui'
import { teachersOf } from '../lib/access'
import { fmtDay } from '../lib/dates'
import type { Message } from '../types'
import { StaffMessages } from './StaffMessages'
import { Announcements } from './messages/Announcements'
import { NewMessageSheet } from './messages/NewMessageSheet'
import { ThreadView } from './messages/ThreadView'

export { Announcements } from './messages/Announcements'

const previewOf = (m: Message) => {
  const who = m.senderRole === 'admin' ? 'Müdür' : m.senderName.split(' ')[0]
  const lock = m.channel === 'staff' ? '🔒 ' : ''
  if (m.sessionId) return `${who}: Seans bildirimi${m.mediaIds.length ? ' + medya' : ''}`
  if (!m.text && m.mediaIds.length) return `${lock}${who}: ${m.mediaIds.length} dosya gönderdi`
  return `${lock}${who}: ${m.text}`
}

export function MessagesScreen({ focusStudentId }: { focusStudentId: string | null }) {
  const { me, students, messages, userById, directUnread } = useStore()
  const [view, setView] = useState<'students' | 'staff'>('students')
  const [shown, setShown] = useState(50)
  const [openId, setOpenId] = useState<string | null>(focusStudentId)
  useBackLayer(!!openId, () => setOpenId(null))
  const [query, setQuery] = useState('')
  const [scope, setScope] = useState<'all' | 'unread' | 'staff'>('all')
  const [teacherFilter, setTeacherFilter] = useState('all')
  const [composing, setComposing] = useState(false)
  const [openChannel, setOpenChannel] = useState<'parent' | 'staff'>('parent')

  const list = useMemo(() => {
    const visible = me?.role === 'admin' ? students : students.filter(s => !s.archived)
    // Tek geçişte grupla: 500 öğrenci x binlerce mesajda her satırda tüm mesajları taramak yavaşlatır.
    const lastBy = new Map<string, Message>()
    const staffSet = new Set<string>()
    const unreadMap = new Map<string, number>()
    for (const m of messages) {
      if (m.channel === 'staff') staffSet.add(m.studentId)
      if (me && m.senderId !== me.id && !m.readBy.includes(me.id)) unreadMap.set(m.studentId, (unreadMap.get(m.studentId) ?? 0) + 1)
      if (me?.role !== 'admin' && m.archived) continue
      const prev = lastBy.get(m.studentId)
      if (!prev || m.createdAt >= prev.createdAt) lastBy.set(m.studentId, m)
    }
    return visible
      .map(student => ({ student, last: lastBy.get(student.id), unread: unreadMap.get(student.id) ?? 0 }))
      .filter(({ last }) => last || query.trim())
      .filter(({ student }) => teacherFilter === 'all' || teachersOf(student).includes(teacherFilter))
      .filter(({ student, unread }) => scope === 'all' || (scope === 'unread' ? unread > 0 : staffSet.has(student.id)))
      .filter(({ student }) => {
        if (!query.trim()) return true
        const teacherNames = teachersOf(student).map(id => userById(id)?.name ?? '').join(' ')
        const haystack = `${student.name} ${userById(student.parentId)?.name ?? ''} ${teacherNames}`.toLocaleLowerCase('tr-TR')
        return haystack.includes(query.trim().toLocaleLowerCase('tr-TR'))
      })
      .sort((a, b) => (b.last?.createdAt ?? '').localeCompare(a.last?.createdAt ?? ''))
  }, [me, students, messages, query, scope, teacherFilter, userById])

  if (!me) return null
  const autoOpen = me.role === 'parent' && students.filter(s => !s.archived).length === 1 ? students.find(s => !s.archived)?.id ?? null : null
  const activeId = openId ?? autoOpen

  if (activeId) {
    return <ThreadView studentId={activeId} initialChannel={openChannel === 'staff' || scope === 'staff' ? 'staff' : 'parent'} onBack={autoOpen ? undefined : () => setOpenId(null)} />
  }

  if (me.role !== 'parent' && view === 'staff') return <StaffMessages onSwitch={setView} />

  return (
    <>
      <Header title="Mesajlar" role={me.role} />
      <div className="content">
        {me.role !== 'parent' && <Segmented value={view} onChange={setView} options={[{ value: 'students', label: '🧒 Öğrenci konuşmaları' }, { value: 'staff', label: `🔒 Personel${directUnread ? ` (${directUnread})` : ''}` }]} />}
        {me.role !== 'parent' && <button className="btn btn-primary" style={{ marginBottom: 12 }} onClick={() => setComposing(true)}>✏️ Yeni mesaj yaz / sohbet başlat</button>}
        <Segmented value={scope} onChange={setScope} options={[{ value: 'all', label: 'Hepsi' }, { value: 'unread', label: 'Okunmamış' }, ...(me.role === 'admin' || me.role === 'teacher' ? [{ value: 'staff' as const, label: '🔒 Özel' }] : [])]} />
        {(me.role === 'admin' || me.role === 'counselor') && (
          <select className="input" aria-label="Öğretmene göre filtrele" value={teacherFilter} onChange={e => setTeacherFilter(e.target.value)}>
            <option value="all">Tüm öğretmenler</option>
            {[...new Set(students.flatMap(teachersOf))].map(id => <option key={id} value={id}>{userById(id)?.name ?? id}</option>)}
          </select>
        )}
        <Announcements />
        {(me.role === 'admin' || me.role === 'counselor' || me.role === 'teacher') && (
          <input className="input" type="search" placeholder="Öğrenci, veli veya öğretmen ara…" value={query} onChange={event => setQuery(event.target.value)} />
        )}
        {list.length === 0 && (
          <Empty
            icon="💬"
            title="Henüz konuşma yok"
            hint={
              me.role === 'parent'
                ? 'Öğretmen veya müdür yazınca burada görünür. Siz de yeni mesaj başlatabilirsiniz.'
                : 'Öğrenci seçerek veya arama ile konuşma başlatın.'
            }
          />
        )}
        {list.slice(0, shown).map(({ student, last, unread }) => {
          const teacherNames = teachersOf(student).map(id => userById(id)?.name).filter(Boolean).join(', ') || '—'
          return (
            <button className="thread-row" key={student.id} onClick={() => setOpenId(student.id)}>
              <Avatar name={student.name} />
              <div className="thread-row-main">
                <div className="thread-row-top">
                  <strong>{student.name}</strong>
                  {last && <small>{fmtDay(last.createdAt)}</small>}
                </div>
                <small className="thread-row-people">
                  {me.role === 'admin' || me.role === 'counselor'
                    ? `${userById(student.parentId)?.name ?? '—'} ↔ ${teacherNames}`
                    : me.role === 'teacher'
                      ? `Veli: ${userById(student.parentId)?.name ?? '—'}`
                      : `Öğretmen: ${teacherNames}`}
                </small>
                <span className="thread-row-preview">{last ? previewOf(last) : 'Henüz mesaj yok'}</span>
              </div>
              {unread > 0 && <span className="count-badge" aria-label={`${unread} okunmamış`}>{unread}</span>}
            </button>
          )
        })}
        {list.length > shown && <button className="btn btn-outline" onClick={() => setShown(n => n + 50)}>Daha fazla göster ({list.length - shown} konuşma daha)</button>}
      </div>
      {composing && <NewMessageSheet onClose={() => setComposing(false)} onPick={(id, channel) => { setComposing(false); setOpenChannel(channel); setOpenId(id) }} />}
    </>
  )
}

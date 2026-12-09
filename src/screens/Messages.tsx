import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../store'
import { AttachmentPicker, MediaStrip } from '../components/MediaViews'
import { SessionCard } from '../components/SessionCard'
import { convTeacherOf, staffPeerOf, teachersOf } from '../lib/access'
import { Avatar, Empty, Field, Header, Segmented, Sheet, roleName } from '../components/ui'
import { fmtDay, fmtTime } from '../lib/dates'
import { useAttachments } from '../lib/useAttachments'
import { useToast } from '../lib/toastContext'
import { StaffMessages } from './StaffMessages'
import type { Message, Student } from '../types'

export function Announcements() {
  const { announcements } = useStore()
  if (announcements.length === 0) return null
  return (
    <div className="announcements">
      {announcements.slice(0, 2).map(item => (
        <div className="announcement" key={item.id}>
          <span aria-hidden="true">📢</span>
          <div>
            <p>{item.text}</p>
            <small>{item.authorName} · {fmtDay(item.createdAt)}</small>
          </div>
        </div>
      ))}
    </div>
  )
}

export function MessagesScreen({ focusStudentId }: { focusStudentId: string | null }) {
  const { me, students, messages, userById, directUnread } = useStore()
  const [view, setView] = useState<'students' | 'staff'>('students')
  const [shown, setShown] = useState(50)
  const [openId, setOpenId] = useState<string | null>(focusStudentId)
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

function NewMessageSheet({ onClose, onPick }: { onClose: () => void; onPick: (studentId: string, channel: 'parent' | 'staff') => void }) {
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

const previewOf = (m: Message) => {
  const who = m.senderRole === 'admin' ? 'Müdür' : m.senderName.split(' ')[0]
  const lock = m.channel === 'staff' ? '🔒 ' : ''
  if (m.sessionId) return `${who}: Seans bildirimi${m.mediaIds.length ? ' + medya' : ''}`
  if (!m.text && m.mediaIds.length) return `${lock}${who}: ${m.mediaIds.length} dosya gönderdi`
  return `${lock}${who}: ${m.text}`
}

function ThreadView({ studentId, initialChannel = 'parent', onBack }: { studentId: string; initialChannel?: 'parent' | 'staff'; onBack?: () => void }) {
  const { me, students, messages, media, sessions, userById, sendMessage, markThreadRead, setArchived, unreadCount, loadStudentHistory } = useStore()
  useEffect(() => { void loadStudentHistory(studentId) }, [studentId, loadStudentHistory])
  const toast = useToast()
  const student = students.find(s => s.id === studentId) as Student | undefined
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [channel, setChannel] = useState<'parent' | 'staff'>(initialChannel)
  // Admin: staff alt-modu — öğretmen kanalı mı yoksa veli↔müdür mü?
  const [adminStaffMode, setAdminStaffMode] = useState<'teacher' | 'principal'>('teacher')
  const attachments = useAttachments()
  const endRef = useRef<HTMLDivElement>(null)

  const teacherIds = student ? teachersOf(student) : []
  const [peerPick, setPeerPick] = useState<string | null>(null)
  const [toPick, setToPick] = useState<string | null>(null)
  // Veli iki öğretmenli öğrencide hangi öğretmene yazdığını seçer.
  const toId = me?.role === 'parent' ? (toPick && teacherIds.includes(toPick) ? toPick : teacherIds[0]) : undefined
  const multiTeacher = me?.role === 'parent' && teacherIds.length > 1 && channel === 'parent'
  // Özel yazışmada karşı taraf: öğretmen kendisi, müdür ise seçtiği öğretmen.
  const peerId = me?.role === 'teacher' ? me.id : (peerPick && teacherIds.includes(peerPick) ? peerPick : teacherIds[0])
  const isParent = me?.role === 'parent'
  // Veli↔müdür: channel staff + peer yok
  const principalMode = channel === 'staff' && (isParent || (me?.role === 'admin' && adminStaffMode === 'principal'))

  const thread = useMemo(
    () =>
      messages.filter(m => {
        if (m.studentId !== studentId) return false
        if (channel === 'staff') {
          if (m.channel !== 'staff') return false
          if (principalMode) return !m.staffTeacherId
          return !!m.staffTeacherId && staffPeerOf(m, student) === peerId
        }
        return m.channel !== 'staff' && (!multiTeacher || !convTeacherOf(m) || convTeacherOf(m) === toId)
      }),
    [messages, studentId, channel, peerId, student, multiTeacher, toId, principalMode],
  )
  const unreadInChannel = unreadCount(studentId, channel)
  const unreadParent = unreadCount(studentId, 'parent')
  const unreadStaff = unreadCount(studentId, 'staff')

  const readRef = useRef(markThreadRead)
  readRef.current = markThreadRead
  useEffect(() => {
    if (unreadInChannel > 0) void readRef.current(studentId, channel)
  }, [unreadInChannel, studentId, channel])

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [thread.length])

  if (!me || !student) return null
  const isAdmin = me.role === 'admin'
  const canWrite = !student.archived
  const isStaff = me.role === 'admin' || me.role === 'teacher'

  const send = async () => {
    if (sending || attachments.busy) return
    setSending(true)
    try {
      const useStaff = channel === 'staff'
      await sendMessage({
        studentId,
        text,
        files: attachments.items,
        channel: useStaff ? 'staff' : undefined,
        // Admin öğretmen kanalında peer seçer; veli↔müdür ve veli kendi yazarken staffTeacherId boş kalır
        staffTeacherId: useStaff && isAdmin && adminStaffMode === 'teacher' ? peerId : undefined,
        toTeacherId: !useStaff ? toId : undefined,
      })
      setText('')
      attachments.clear()
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Gönderilemedi.', 'error')
    } finally {
      setSending(false)
    }
  }

  let lastDay = ''
  return (
    <>
      <Header title={student.name} role={me.role} onBack={onBack} />
      <div className="thread-meta">
        Veli: <strong>{userById(student.parentId)?.name ?? '—'}</strong> · Öğretmen: <strong>{teachersOf(student).map(id => userById(id)?.name).filter(Boolean).join(', ') || '—'}</strong>
        {isAdmin && <span className="badge badge-orange">Tüm mesajlar yönetici tarafından görülebilir</span>}
      </div>
      {(isStaff || isParent) && (
        <Segmented
          value={channel}
          onChange={setChannel}
          options={
            isParent
              ? [
                  { value: 'parent', label: `Öğretmen${unreadParent > 0 ? ` (${unreadParent})` : ''}` },
                  { value: 'staff', label: `Müdür${unreadStaff > 0 ? ` (${unreadStaff})` : ''}` },
                ]
              : [
                  { value: 'parent', label: `Veli${unreadParent > 0 ? ` (${unreadParent})` : ''}` },
                  { value: 'staff', label: `Yönetim${unreadStaff > 0 ? ` (${unreadStaff})` : ''}` },
                ]
          }
        />
      )}
      {isAdmin && channel === 'staff' && (
        <Segmented
          value={adminStaffMode}
          onChange={setAdminStaffMode}
          options={[
            { value: 'teacher', label: 'Öğretmen' },
            { value: 'principal', label: 'Veli–müdür' },
          ]}
        />
      )}
      {isAdmin && channel === 'staff' && adminStaffMode === 'teacher' && teacherIds.length > 1 && (
        <Segmented value={peerId ?? ''} onChange={setPeerPick} options={teacherIds.map(id => ({ value: id, label: userById(id)?.name.split(' ')[0] ?? '—' }))} />
      )}
      {multiTeacher && (
        <div className="card" style={{ margin: '0 12px 8px' }}>
          <div className="card-sub" style={{ marginBottom: 6 }}>Hangi öğretmene yazıyorsunuz? Diğer öğretmen bu yazışmayı görmez.</div>
          <Segmented value={toId ?? ''} onChange={setToPick} options={teacherIds.map(id => ({ value: id, label: `${userById(id)?.name.split(' ')[0] ?? ''}${userById(id)?.title ? ' · ' + userById(id)?.title : ''}` }))} />
        </div>
      )}
      {isParent && channel === 'staff' && (
        <div className="card" style={{ margin: '0 12px 8px' }}>
          <div className="card-sub">Bu yazışmayı yalnızca siz ve müdür görür.</div>
        </div>
      )}
      <div className="thread-wrap">
        <div className="thread" aria-live="polite">
          {thread.length === 0 && (
            <Empty
              icon="💬"
              title="Henüz mesaj yok"
              hint={isParent && channel === 'staff' ? 'Müdüre ilk mesajı siz yazabilirsiniz.' : 'İlk mesajı siz yazabilirsiniz.'}
            />
          )}
          {thread.map(message => {
            const day = fmtDay(message.createdAt)
            const showDay = day !== lastDay
            lastDay = day
            const own = message.senderId === me.id
            const files = media.filter(item => message.mediaIds.includes(item.id))
            const session = message.sessionId ? sessions.find(s => s.id === message.sessionId) : undefined
            return (
              <div key={message.id}>
                {showDay && <div className="day-sep">{day}</div>}
                <div className={'bubble-row' + (own ? ' own' : '')}>
                  <div className={'bubble' + (own ? ' own' : '') + (message.archived ? ' is-archived' : '')}>
                    {(isAdmin || me.role === 'counselor') && convTeacherOf(message) && <span className="bubble-name">Konuşma: {userById(convTeacherOf(message) as string)?.name}</span>}
                    {!own && <span className="bubble-name">{message.senderName} · {roleName(message.senderRole)}</span>}
                    {session ? (
                      <SessionCard session={session} teacherName={message.senderName} media={files} />
                    ) : (
                      <>
                        {message.text && <p>{message.text}</p>}
                        <MediaStrip items={files} />
                      </>
                    )}
                    <span className="bubble-time">{fmtTime(message.createdAt)}{message.archived ? ' · gizlendi' : ''}</span>
                  </div>
                  {isAdmin && !message.sessionId && (
                    <button className="bubble-action" onClick={() => setArchived('message', message.id, !message.archived)}>{message.archived ? 'Geri al' : 'Gizle'}</button>
                  )}
                </div>
              </div>
            )
          })}
          <div ref={endRef} />
        </div>

        {canWrite ? (
          <div className="composer">
            <AttachmentPicker items={attachments.items} busy={attachments.busy} errors={attachments.errors} onAdd={attachments.add} onRemove={attachments.remove} />
            <div className="composer-row">
              <textarea
                className="input"
                rows={1}
                value={text}
                onChange={event => setText(event.target.value)}
                placeholder={
                  channel === 'staff'
                    ? (isParent || (isAdmin && adminStaffMode === 'principal')
                        ? 'Müdüre yazın…'
                        : 'Özel mesaj…')
                    : 'Mesaj yazın…'
                }
                onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && window.matchMedia('(hover: hover)').matches) { event.preventDefault(); void send() } }}
              />
              <button className="btn btn-primary send-btn" disabled={sending || attachments.busy || (!text.trim() && attachments.items.length === 0)} onClick={send}>{sending ? '…' : 'Gönder'}</button>
            </div>
          </div>
        ) : (
          <div className="composer"><p className="media-empty">{me.role === 'counselor' ? 'Rehber olarak konuşmaları görüntüleyebilirsiniz.' : 'Bu öğrenci arşivlendi; yeni mesaj gönderilemez.'}</p></div>
        )}
      </div>
    </>
  )
}

import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../../store'
import { AttachmentPicker, MediaStrip } from '../../components/MediaViews'
import { useMediaPermission } from '../../privacy/PrivacyScreen'
import { SessionCard } from '../../components/SessionCard'
import { Empty, Header, Segmented, roleName } from '../../components/ui'
import { convTeacherOf, staffPeerOf, teachersOf } from '../../lib/access'
import { fmtDay, fmtTime } from '../../lib/dates'
import { useAttachments } from '../../lib/useAttachments'
import { useDraft } from '../../lib/useDraft'
import { sendError } from '../../lib/sendError'
import { useToast } from '../../lib/toastContext'
import type { Student } from '../../types'

export function ThreadView({ studentId, initialChannel = 'parent', onBack }: { studentId: string; initialChannel?: 'parent' | 'staff'; onBack?: () => void }) {
  const { me, students, messages, media, sessions, userById, sendMessage, markThreadRead, setArchived, unreadCount, loadStudentHistory } = useStore()
  useEffect(() => { void loadStudentHistory(studentId) }, [studentId, loadStudentHistory])
  const toast = useToast()
  const student = students.find(s => s.id === studentId) as Student | undefined
  const [sending, setSending] = useState(false)
  const [channel, setChannel] = useState<'parent' | 'staff'>(initialChannel)
  // Admin: staff alt-modu — öğretmen kanalı mı yoksa veli↔müdür mü?
  const [adminStaffMode, setAdminStaffMode] = useState<'teacher' | 'principal'>('teacher')
  const attachments = useAttachments()
  const mediaPerm = useMediaPermission(studentId)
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

  // Her konuşmanın (kanal + karşı taraf) kendi taslağı var; yazı yanlış kişiye taşınmaz.
  const [text, setText] = useDraft(`m-${me?.id}-${studentId}-${channel}-${channel === 'staff' ? (principalMode ? 'mudur' : peerId) : toId}`, '')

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
      toast(sendError(error, 'Gönderilemedi.'), 'error')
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
            {mediaPerm.allowed
              ? <AttachmentPicker items={attachments.items} busy={attachments.busy} errors={attachments.errors} onAdd={attachments.add} onRemove={attachments.remove} />
              : <p className="card-sub" role="note" style={{ margin: '0 0 6px' }}>📷 {mediaPerm.reason}</p>}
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

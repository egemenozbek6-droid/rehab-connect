import { UpcomingAppointments } from './Calendar'
import { useState } from 'react'
import { useStore } from '../store'
import { MediaStrip } from '../components/MediaViews'
import { SessionCard } from '../components/SessionCard'
import { Empty, Header, Segmented } from '../components/ui'
import { fmtDate, currentMonthKey, monthKeyOf } from '../lib/dates'
import { DashHero, Tiles, todayLabel } from '../components/Dash'
import { GuidanceItem } from './Guidance'
import { Announcements } from './Messages'

function useChild() {
  const { me, students } = useStore()
  const children = students.filter(s => !s.archived && s.parentId === me?.id)
  const [selected, setSelected] = useState<string | null>(null)
  const child = children.find(c => c.id === selected) ?? children[0]
  return { children, child, setSelected }
}

function ChildPicker({ children, value, onChange }: { children: { id: string; name: string }[]; value: string; onChange: (id: string) => void }) {
  if (children.length < 2) return null
  return <Segmented value={value} onChange={onChange} options={children.map(c => ({ value: c.id, label: c.name.split(' ')[0] }))} />
}

export function ParentHome({ go }: { go: (tab: 'sessions' | 'messages' | 'calendar') => void }) {
  const { me, sessions, media, guidance, userById, unreadCount, setHomeworkStatus } = useStore()
  const { children, child, setSelected } = useChild()
  if (!me) return null

  if (!child) {
    return (
      <>
        <Header title={`Merhaba, ${me.name.split(' ')[0]}`} role="parent" />
        <div className="content"><Empty icon="🧒" title="Çocuğunuz henüz tanımlanmadı" hint="Kurum yönetimi çocuğunuzu hesabınıza bağladığında burada görünür." /></div>
      </>
    )
  }

  const childSessions = sessions.filter(s => s.studentId === child.id)
  const latest = childSessions[0]
  const childMedia = media.filter(m => m.studentId === child.id).slice(0, 8)
  const unread = unreadCount(child.id)
  const monthSessions = childSessions.filter(x => monthKeyOf(x.createdAt) === currentMonthKey())
  const withHw = childSessions.filter(x => x.homework)
  const hwDone = withHw.filter(x => x.homeworkStatus === 'done').length
  const childNotes = guidance.filter(g => g.studentId === child.id)

  return (
    <>
      <Header title={`Merhaba, ${me.name.split(' ')[0]}`} role="parent" />
      <div className="content">
        <DashHero title={`Merhaba, ${me.name.split(' ')[0]} 👋`} subtitle={`${todayLabel()} · ${child.name}`} />
        <Tiles items={[
          { icon: '📚', label: 'Bu ay ders', value: monthSessions.length },
          { icon: '💬', label: 'Yeni mesaj', value: unread },
          { icon: '🏠', label: 'Ev çalışması', value: withHw.length ? `${hwDone}/${withHw.length}` : '—' },
          { icon: '📝', label: 'Rehber notu', value: childNotes.length },
        ]} />
        <Announcements />
        <ChildPicker children={children} value={child.id} onChange={setSelected} />
        <UpcomingAppointments studentId={child.id} onAll={() => go('calendar')} />
        <div className="card">
          <div className="card-title">{child.name}</div>
          <div className="card-sub">Öğretmeni: {userById(child.teacherId)?.name ?? '—'}</div>
          <div className="card-sub">Son ders: {latest ? fmtDate(latest.createdAt) : 'henüz yok'}</div>
        </div>

        {latest?.homework && (
          <div className="card big-homework">
            <div className="card-title">🏠 Evde yapılacak</div>
            <p className="big-text">{latest.homework}</p>
            <div className="big-actions">
              <button className={'btn big-btn ' + (latest.homeworkStatus === 'done' ? 'btn-primary' : 'btn-outline')} onClick={() => void setHomeworkStatus(latest.id, 'done')}>✅ Yaptık</button>
              <button className={'btn big-btn ' + (latest.homeworkStatus === 'not_done' ? 'btn-primary' : 'btn-outline')} onClick={() => void setHomeworkStatus(latest.id, 'not_done')}>⏳ Yapamadık</button>
            </div>
          </div>
        )}

        <div className="big-actions">
          <button className="btn btn-primary big-btn" onClick={() => go('messages')}>💬 Öğretmene yaz{unread > 0 ? ` (${unread} yeni)` : ''}</button>
          <button className="btn btn-outline big-btn" onClick={() => go('sessions')}>📚 Derslerimiz</button>
        </div>

        {childNotes.length > 0 && (
          <>
            <h3 className="section-heading">📝 Rehber öğretmenden notlar</h3>
            {childNotes.slice(0, 3).map(g => <GuidanceItem key={g.id} g={g} canManage={false} />)}
          </>
        )}

        {childMedia.length > 0 && (
          <>
            <h3 className="section-heading">Fotoğraf ve videolar</h3>
            <MediaStrip items={childMedia} />
          </>
        )}
      </div>
    </>
  )
}

export function ParentSessions() {
  const { sessions, media, userById } = useStore()
  const { children, child, setSelected } = useChild()
  if (!child) return null
  const list = sessions.filter(s => s.studentId === child.id)
  return (
    <>
      <Header title="Çalışmalar" role="parent" />
      <div className="content">
        <ChildPicker children={children} value={child.id} onChange={setSelected} />
        {list.length === 0 && <Empty icon="📚" title="Henüz kayıt yok" hint="Öğretmen ders girdiğinde burada görünür." />}
        {list.map(session => (
          <SessionCard key={session.id} session={session} teacherName={userById(session.teacherId)?.name ?? '—'} media={media.filter(m => m.sessionId === session.id)} />
        ))}
      </div>
    </>
  )
}

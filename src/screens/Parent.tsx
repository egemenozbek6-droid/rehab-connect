import { UpcomingAppointments } from './Calendar'
import { useState } from 'react'
import { useStore } from '../store'
import { MediaStrip } from '../components/MediaViews'
import { SessionCard } from '../components/SessionCard'
import { Empty, Header, Segmented } from '../components/ui'
import { teachersOf } from '../lib/access'
import { fmtDate, currentMonthKey, monthKeyOf } from '../lib/dates'
import { DashHero, Tiles, todayLabel } from '../components/Dash'
import { GuidanceItem } from './Guidance'
import { Announcements } from './Messages'
import { ProgressChart, WeekSummaryCard } from '../components/ParentInsights'
import { NotificationsNudge } from './Notifications'

function useChild() {
  const { me, students } = useStore()
  const children = students.filter(s => !s.archived && s.parentId === me?.id)
  const [selected, setSelected] = useState<string | null>(null)
  const child = children.find(c => c.id === selected) ?? children[0]
  return { children, child, setSelected }
}

function shortName(name: string) {
  const parts = name.trim().split(/\s+/)
  if (parts.length === 1) return parts[0]
  return `${parts[0]} ${parts[parts.length - 1][0]}.`
}

function ChildPicker({ children, value, onChange }: { children: { id: string; name: string }[]; value: string; onChange: (id: string) => void }) {
  if (children.length < 2) return null
  return <Segmented value={value} onChange={onChange} options={children.map(c => ({ value: c.id, label: shortName(c.name) }))} />
}

export function ParentHome({ go }: { go: (tab: 'sessions' | 'messages' | 'calendar' | 'report') => void }) {
  const { me, sessions, media, guidance, userById, unreadCount, setHomeworkStatus } = useStore()
  const { children, child, setSelected } = useChild()
  if (!me) return null

  if (!child) {
    return (
      <>
        <Header title="Ana Sayfa" role="parent" />
        <div className="content">
          <Empty icon="🧒" title="Çocuğunuz henüz tanımlanmadı" hint="Kurum yönetimi çocuğunuzu hesabınıza bağladığında burada görünür." />
        </div>
      </>
    )
  }

  const childSessions = sessions.filter(s => s.studentId === child.id)
  const latest = childSessions[0]
  const childMedia = media.filter(m => m.studentId === child.id).slice(0, 8)
  const unread = unreadCount(child.id)
  const unreadParent = unreadCount(child.id, 'parent')
  const unreadStaff = unreadCount(child.id, 'staff')
  const monthSessions = childSessions.filter(x => monthKeyOf(x.createdAt) === currentMonthKey())
  const withHw = childSessions.filter(x => x.homework)
  const hwDone = withHw.filter(x => x.homeworkStatus === 'done').length
  const childNotes = guidance.filter(g => g.studentId === child.id)
  const teacherNames = teachersOf(child).map(id => userById(id)?.name).filter(Boolean).join(', ') || '—'

  return (
    <>
      <Header title="Ana Sayfa" role="parent" />
      <div className="content">
        <DashHero title={`Merhaba, ${me.name.split(' ')[0]} 👋`} subtitle={`${todayLabel()} · ${child.name}`} />
        <NotificationsNudge />
        <Tiles items={[
          { icon: '📚', label: 'Bu ay ders', value: monthSessions.length },
          { icon: '💬', label: 'Yeni mesaj', value: unread },
          { icon: '🏠', label: 'Ev çalışması', value: withHw.length ? `${hwDone}/${withHw.length}` : '—' },
          { icon: '📝', label: 'Rehber notu', value: childNotes.length },
        ]} />
        <Announcements />
        <ChildPicker children={children} value={child.id} onChange={setSelected} />
        <UpcomingAppointments studentId={child.id} onAll={() => go('calendar')} />
        <WeekSummaryCard sessions={childSessions} />

        <div className="card">
          <div className="card-title">{child.name}</div>
          <div className="card-sub">Öğretmen{teachersOf(child).length > 1 ? 'leri' : 'i'}: {teacherNames}</div>
          <div className="card-sub">Son ders: {latest ? fmtDate(latest.createdAt) : 'henüz yok'}</div>
          {unread > 0 && (
            <div className="card-sub" style={{ marginTop: 6, color: 'var(--primary, #2563eb)', fontWeight: 600 }}>
              {unreadParent > 0 && unreadStaff > 0
                ? `${unreadParent} öğretmen, ${unreadStaff} müdür mesajı`
                : unreadStaff > 0
                  ? `${unreadStaff} yeni müdür mesajı`
                  : `${unreadParent} yeni öğretmen mesajı`}
            </div>
          )}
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
          <button className="btn btn-primary big-btn" onClick={() => go('messages')}>
            💬 Mesajlar{unread > 0 ? ` (${unread} yeni)` : ''}
          </button>
          <button className="btn btn-outline big-btn" onClick={() => go('sessions')}>📚 Derslerimiz</button>
        </div>

        <div className="card">
          <div className="card-title">📈 Gelişim grafiği</div>
          <ProgressChart sessions={childSessions} compact />
          <button className="btn btn-outline" style={{ marginTop: 10 }} onClick={() => go('report')}>📄 Aylık gelişim raporu</button>
        </div>

        {childNotes.length > 0 && (
          <>
            <h3 className="section-heading">Rehber notları</h3>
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
  const [scope, setScope] = useState<'month' | 'all'>('month')
  if (!child) return null

  const all = sessions.filter(s => s.studentId === child.id)
  const list = scope === 'month' ? all.filter(s => monthKeyOf(s.createdAt) === currentMonthKey()) : all

  return (
    <>
      <Header title="Çalışmalar" role="parent" />
      <div className="content">
        <ChildPicker children={children} value={child.id} onChange={setSelected} />
        <Segmented
          value={scope}
          onChange={setScope}
          options={[
            { value: 'month', label: 'Bu ay' },
            { value: 'all', label: 'Tümü' },
          ]}
        />
        {list.length === 0 && (
          <Empty
            icon="📚"
            title={scope === 'month' ? 'Bu ay henüz ders yok' : 'Henüz ders kaydı yok'}
            hint="Öğretmen seans girdikçe burada görünür."
          />
        )}
        {list.map(session => (
          <SessionCard key={session.id} session={session} teacherName={userById(session.teacherId)?.name ?? '—'} media={media.filter(m => m.sessionId === session.id)} />
        ))}
      </div>
    </>
  )
}

import { useState } from 'react'
import { useStore } from '../store'
import { MediaStrip } from '../components/MediaViews'
import { SessionCard } from '../components/SessionCard'
import { Empty, Header, Progress, Segmented } from '../components/ui'
import { MONTHLY_SESSION_LIMIT, fmtDate } from '../lib/dates'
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

export function ParentHome({ go }: { go: (tab: 'sessions' | 'messages') => void }) {
  const { me, sessions, media, monthlyCount, userById, unreadCount } = useStore()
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
  const average = childSessions.length ? Math.round(childSessions.reduce((sum, s) => sum + s.progress, 0) / childSessions.length) : 0
  const childMedia = media.filter(m => m.studentId === child.id).slice(0, 8)
  const unread = unreadCount(child.id)

  return (
    <>
      <Header title={`Merhaba, ${me.name.split(' ')[0]}`} role="parent" />
      <div className="content">
        <Announcements />
        <ChildPicker children={children} value={child.id} onChange={setSelected} />
        <div className="card">
          <div className="card-title">{child.name} · {child.age} yaş</div>
          <div className="card-sub">Öğretmen: {userById(child.teacherId)?.name ?? '—'} · Son seans: {childSessions[0] ? fmtDate(childSessions[0].createdAt) : 'henüz yok'}</div>
          <div className="module-progress-label">Ortalama gelişim <strong>%{average}</strong></div>
          <Progress value={average} />
          <p className="limit-line">Bu ay {monthlyCount(child.id)}/{MONTHLY_SESSION_LIMIT} seans</p>
        </div>

        {unread > 0 && (
          <button className="notice-btn" onClick={() => go('messages')}>💬 {unread} yeni mesajınız var</button>
        )}

        <h3 className="section-heading">Son seanslar</h3>
        {childSessions.length === 0 && <Empty icon="📚" title="Henüz seans kaydı yok" />}
        {childSessions.slice(0, 2).map(session => (
          <SessionCard key={session.id} session={session} teacherName={userById(session.teacherId)?.name ?? '—'} media={media.filter(m => m.sessionId === session.id)} />
        ))}
        {childSessions.length > 2 && <button className="btn btn-outline" onClick={() => go('sessions')}>Tüm seansları gör</button>}

        {childMedia.length > 0 && (
          <>
            <h3 className="section-heading">Son fotoğraf ve videolar</h3>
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
      <Header title="Seanslar" role="parent" />
      <div className="content">
        <ChildPicker children={children} value={child.id} onChange={setSelected} />
        {list.length === 0 && <Empty icon="📚" title="Henüz seans kaydı yok" hint="Öğretmen seans girdiğinde burada görünür." />}
        {list.map(session => (
          <SessionCard key={session.id} session={session} teacherName={userById(session.teacherId)?.name ?? '—'} media={media.filter(m => m.sessionId === session.id)} />
        ))}
      </div>
    </>
  )
}

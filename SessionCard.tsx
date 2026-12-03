import type { ReactNode } from 'react'
import { fmtDateTime } from '../lib/dates'
import type { Media, Session } from '../types'
import { MediaStrip } from './MediaViews'
import { Progress } from './ui'

export function SessionCard({ session, teacherName, media, studentName, children }: { session: Session; teacherName: string; media: Media[]; studentName?: string; children?: ReactNode }) {
  const category = [...new Set(session.modules.map(m => m.category))].join(', ')
  return (
    <div className={'card session-card' + (session.archived ? ' is-archived' : '')}>
      <span className="module-category">{category}</span>
      <div className="card-title">{session.modules.map(m => m.name).join(' + ')}</div>
      <div className="card-sub">{studentName ? `${studentName} · ` : ''}{fmtDateTime(session.createdAt)} · {teacherName}</div>
      <div className="module-progress-label">İlerleme <strong>%{session.progress}</strong></div>
      <Progress value={session.progress} />
      {session.developmentNote && <p className="module-note"><strong>Gelişim notu:</strong> {session.developmentNote}</p>}
      {session.lessonNote && <p className="module-note"><strong>Seans notu:</strong> {session.lessonNote}</p>}
      {session.homework && <div className="module-homework"><strong>Ev çalışması</strong><span>{session.homework}</span>{session.homeworkStatus && <span className={'badge ' + (session.homeworkStatus === 'done' ? 'badge-green' : 'badge-orange')}>{session.homeworkStatus === 'done' ? '✅ Yapıldı' : '⏳ Yapılamadı'}</span>}</div>}
      <MediaStrip items={media} />
      {session.archived && <span className="badge badge-orange">Arşivlendi</span>}
      {children}
    </div>
  )
}

import { useMemo, useState } from 'react'
import { useStore } from '../../store'
import { Header } from '../../components/ui'
import { teachersOf } from '../../lib/access'
import { currentMonthKey, fmtDateTime, monthKeyOf } from '../../lib/dates'
import { formatSize } from '../../lib/media'
import { useToast } from '../../lib/toastContext'
import { AttentionPanel } from '../Attention'
import { usePrivacy } from '../../privacy/privacyContext'

export function AdminHome({ onAudit, onGallery, onGo }: { onAudit: () => void; onGallery: () => void; onGo: (tab: 'archive' | 'messages' | 'manage' | 'report' | 'calendar' | 'transfer' | 'register' | 'files' | 'bugs' | 'privacy') => void }) {
  const { me, users, students, sessions, media, audit, announce } = useStore()
  const toast = useToast()
  const { requests } = usePrivacy()
  const openRequests = requests.filter(r => r.status === 'open' || r.status === 'in_progress').length
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)

  const stats = useMemo(() => {
    const activeMedia = media.filter(m => !m.archived)
    return {
      teachers: users.filter(u => u.role === 'teacher' && !u.archived).length,
      parents: users.filter(u => u.role === 'parent' && !u.archived).length,
      students: students.filter(s => !s.archived).length,
      sessionsThisMonth: sessions.filter(s => !s.archived && monthKeyOf(s.createdAt) === currentMonthKey()).length,
      media: activeMedia.length,
      mediaSize: media.reduce((sum, m) => sum + m.size, 0),
    }
  }, [users, students, sessions, media])

  const teacherSummary = useMemo(() => {
    const activeTeachers = users.filter(u => u.role === 'teacher' && !u.archived)
    const thisMonth = sessions.filter(s => !s.archived && monthKeyOf(s.createdAt) === currentMonthKey())
    return activeTeachers
      .map(t => ({
        teacher: t,
        studentCount: students.filter(s => !s.archived && teachersOf(s).includes(t.id)).length,
        sessionCount: thisMonth.filter(s => s.teacherId === t.id).length,
      }))
      .sort((a, b) => b.sessionCount - a.sessionCount)
  }, [users, students, sessions])

  const send = async () => {
    setBusy(true)
    try {
      await announce(text)
      setText('')
      toast('Duyuru tüm veli ve öğretmenlere yayınlandı.')
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Duyuru gönderilemedi.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const today = new Date().toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' })
  const maxCount = Math.max(1, ...teacherSummary.map(t => t.sessionCount))

  return (
    <>
      <Header title="Yönetici Paneli" role="admin" />
      <div className="content">
        <div className="dash-hero">
          <h2>Merhaba, {me?.name.split(' ')[0] ?? 'Müdür'} 👋</h2>
          <p>{today} · Bu ay {stats.sessionsThisMonth} seans girildi</p>
        </div>

        <div className="tiles">
          <div className="tile tile-a"><span>👩‍🏫 Öğretmen</span><strong>{stats.teachers}</strong></div>
          <div className="tile tile-b"><span>🧒 Öğrenci</span><strong>{stats.students}</strong></div>
          <div className="tile tile-c"><span>👪 Veli</span><strong>{stats.parents}</strong></div>
          <div className="tile tile-d"><span>📚 Bu ay seans</span><strong>{stats.sessionsThisMonth}</strong></div>
        </div>

        <div className="quick">
          <button onClick={() => onGo('register')}><span>➕</span>Yeni kayıt</button>
          <button onClick={() => onGo('archive')}><span>🧒</span>Öğrenciler</button>
          <button onClick={() => onGo('messages')}><span>💬</span>Mesajlar</button>
          <button onClick={() => onGo('report')}><span>📄</span>Rapor</button>
        </div>

        <div className="quick">
          <button onClick={() => onGo('calendar')}><span>📅</span>Takvim</button>
          <button onClick={() => onGo('transfer')}><span>🔁</span>Öğretmen devri</button>
          <button onClick={() => onGo('files')}><span>📋</span>Öğrenci dosyası</button>
          <button onClick={() => onGo('bugs')}><span>🛠️</span>Sorun / istek</button>
        </div>
        <div className="quick">
          <button onClick={() => onGo('privacy')}><span>🔐</span>KVKK / Gizlilik{openRequests > 0 ? <i className="quick-badge">{openRequests}</i> : null}</button>
        </div>
        <AttentionPanel />

        <h3 className="section-heading">Bu ay öğretmen seans özeti</h3>
        <div className="card activity">
          {teacherSummary.length === 0 && <p className="card-sub" style={{ padding: '8px 0' }}>Kayıtlı öğretmen yok.</p>}
          {teacherSummary.map(({ teacher, studentCount, sessionCount }) => (
            <div className="list-item" key={teacher.id} style={{ display: 'block' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{teacher.name}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{teacher.title ?? 'Öğretmen'} · {studentCount} öğrenci</div>
                </div>
                <span className="badge badge-blue" style={{ marginLeft: 'auto' }}>{sessionCount} seans</span>
              </div>
              <div className="bar"><i style={{ width: `${Math.round((sessionCount / maxCount) * 100)}%` }} /></div>
            </div>
          ))}
        </div>

        <details className="card">
          <summary className="card-title">📢 Duyuru yayınla</summary>
          <textarea className="input" rows={2} placeholder="Tüm veli ve öğretmenlere görünecek duyuru" value={text} onChange={event => setText(event.target.value)} />
          <button className="btn btn-primary" disabled={busy || !text.trim()} onClick={send}>{busy ? 'Yayınlanıyor…' : 'Duyuruyu yayınla'}</button>
        </details>

        <button className="audit-entry" onClick={onGallery}>
          <span className="audit-entry-icon">🖼️</span>
          <span><strong>Medya arşivi</strong><small>{stats.media} dosya · {formatSize(stats.mediaSize)}</small></span>
        </button>

        <h3 className="section-heading">Son aktiviteler</h3>
        <div className="card activity">
          {audit.filter(a => a.category !== 'giris').slice(0, 5).map(entry => (
            <div className="activity-row" key={entry.id}>
              <span className={'dot dot-' + entry.category} aria-hidden="true" />
              <div>
                <strong>{entry.action}</strong>
                <small>{entry.actorName} · {fmtDateTime(entry.at)}</small>
                {entry.detail && <p>{entry.detail}</p>}
              </div>
            </div>
          ))}
        </div>
        <button className="btn btn-outline" onClick={onAudit}>Tüm aktiviteleri gör</button>
      </div>
    </>
  )
}

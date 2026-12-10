import { useState } from 'react'
import { useStore } from '../../store'
import { SessionCard } from '../../components/SessionCard'
import { Empty, Header, Segmented, roleName } from '../../components/ui'
import { fmtDateTime } from '../../lib/dates'
import { useToast } from '../../lib/toastContext'
import type { AuditCategory } from '../../types'

const categoryLabel: Record<AuditCategory, string> = { giris: 'Giriş', mesaj: 'Mesaj', seans: 'Seans', medya: 'Medya', yonetim: 'Yönetim', rehberlik: 'Rehberlik' }

export function AdminAudit({ onBack }: { onBack: () => void }) {
  const { audit, sessions, media, students, userById, setArchived } = useStore()
  const toast = useToast()
  const [view, setView] = useState<'log' | 'sessions'>('log')
  const [category, setCategory] = useState<'' | AuditCategory>('')

  const entries = audit.filter(a => !category || a.category === category)

  return (
    <>
      <Header title="Tüm Aktiviteler" role="admin" onBack={onBack} />
      <div className="content">
        <Segmented value={view} onChange={setView} options={[{ value: 'log', label: 'Etkinlik günlüğü' }, { value: 'sessions', label: 'Seans kayıtları' }]} />

        {view === 'log' && (
          <>
            <div className="chips">
              <button className={'chip' + (!category ? ' active' : '')} onClick={() => setCategory('')}>Tümü</button>
              {(Object.keys(categoryLabel) as AuditCategory[]).map(key => (
                <button key={key} className={'chip' + (category === key ? ' active' : '')} onClick={() => setCategory(key)}>{categoryLabel[key]}</button>
              ))}
            </div>
            {entries.length === 0 && <Empty icon="🗂️" title="Kayıt yok" />}
            <div className="card activity">
              {entries.slice(0, 200).map(entry => (
                <div className="activity-row" key={entry.id}>
                  <span className={'dot dot-' + entry.category} aria-hidden="true" />
                  <div>
                    <strong>{entry.action}</strong>
                    <small>{entry.actorName} ({roleName(entry.actorRole)}) · {fmtDateTime(entry.at)}</small>
                    {entry.detail && <p>{entry.detail}</p>}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {view === 'sessions' && (
          <>
            {sessions.length === 0 && <Empty icon="📚" title="Seans kaydı yok" />}
            {sessions.map(session => (
              <SessionCard key={session.id} session={session} studentName={students.find(s => s.id === session.studentId)?.name} teacherName={userById(session.teacherId)?.name ?? '—'} media={media.filter(m => m.sessionId === session.id)}>
                <div className="btn-row" style={{ marginTop: 10 }}>
                  <button className="btn btn-outline btn-sm" onClick={async () => {
                    try { await setArchived('session', session.id, !session.archived) } catch (error) { toast(error instanceof Error ? error.message : 'İşlem başarısız.', 'error') }
                  }}>{session.archived ? 'Geri al' : 'Arşivle'}</button>
                </div>
              </SessionCard>
            ))}
          </>
        )}
      </div>
    </>
  )
}

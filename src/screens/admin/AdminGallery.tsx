import { useEffect, useState } from 'react'
import { useStore } from '../../store'
import { Lightbox, MediaThumb } from '../../components/MediaViews'
import { Empty, Header, roleName } from '../../components/ui'
import { fmtDateTime } from '../../lib/dates'
import { storageEstimate } from '../../lib/idb'
import { formatSize } from '../../lib/media'
import type { Media } from '../../types'

export function AdminGallery() {
  const { media, students, userById } = useStore()
  const [studentId, setStudentId] = useState('')
  const [kind, setKind] = useState<'' | 'image' | 'video'>('')
  const [showArchived, setShowArchived] = useState(false)
  const [open, setOpen] = useState<Media | null>(null)
  const [usage, setUsage] = useState<{ usage: number; quota: number } | null>(null)

  useEffect(() => {
    void storageEstimate().then(setUsage)
  }, [media.length])

  const filtered = media.filter(m => (!studentId || m.studentId === studentId) && (!kind || m.kind === kind) && (showArchived || !m.archived))
  const nameOf = (id: string) => students.find(s => s.id === id)?.name ?? '—'
  const total = media.reduce((sum, m) => sum + m.size, 0)

  return (
    <>
      <Header title="Medya Arşivi" role="admin" />
      <div className="content">
        <div className="session-limit" role="note">
          <strong>{media.length} dosya · {formatSize(total)}</strong>
          <span>
            Veriler bu cihazın tarayıcısında saklanıyor.{usage ? ` Cihaz depolama kullanımı: ${formatSize(usage.usage)} / ${formatSize(usage.quota)}.` : ''} Çok kullanıcılı ve yedekli depolama için sunucu aşamasına geçilmeli.
          </span>
        </div>
        <div className="filters">
          <select className="input" value={studentId} onChange={event => setStudentId(event.target.value)} aria-label="Öğrenci filtresi">
            <option value="">Tüm öğrenciler</option>
            {students.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <select className="input" value={kind} onChange={event => setKind(event.target.value as '' | 'image' | 'video')} aria-label="Tür filtresi">
            <option value="">Fotoğraf + video</option>
            <option value="image">Yalnızca fotoğraf</option>
            <option value="video">Yalnızca video</option>
          </select>
        </div>
        <label className="check-line"><input type="checkbox" checked={showArchived} onChange={event => setShowArchived(event.target.checked)} /> Arşivlenenleri de göster</label>

        {filtered.length === 0 && <Empty icon="🖼️" title="Medya bulunamadı" hint="Öğretmen ve veliler fotoğraf veya video gönderdikçe burada toplanır." />}
        <div className="gallery">
          {filtered.map(item => (
            <figure className="gallery-item" key={item.id}>
              <MediaThumb media={item} onOpen={setOpen} />
              <figcaption>
                <strong>{nameOf(item.studentId)}</strong>
                <span>{item.senderName} ({roleName(userById(item.senderId)?.role ?? 'system')})</span>
                <span>{fmtDateTime(item.createdAt)}</span>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
      {open && <Lightbox media={open} onClose={() => setOpen(null)} />}
    </>
  )
}

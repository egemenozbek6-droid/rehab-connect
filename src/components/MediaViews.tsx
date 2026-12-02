import { useState } from 'react'
import { useStore } from '../store'
import { getBlob, useBlobUrl } from '../lib/useBlobUrl'
import { downloadBlob, formatSize } from '../lib/media'
import { fmtDateTime, fmtDuration } from '../lib/dates'
import { useToast } from '../lib/toastContext'
import type { Media, Prepared } from '../types'

export function MediaThumb({ media, onOpen }: { media: Media; onOpen: (media: Media) => void }) {
  const url = useBlobUrl(media.hasThumb ? media.id + ':t' : media.kind === 'image' ? media.id : null)
  return (
    <button className={'thumb' + (media.archived ? ' is-archived' : '')} onClick={() => onOpen(media)} aria-label={`${media.kind === 'video' ? 'Videoyu' : 'Fotoğrafı'} aç: ${media.name}`}>
      {url ? <img src={url} alt="" /> : <span className="thumb-fallback">{media.kind === 'video' ? '🎬' : '🖼️'}</span>}
      {media.kind === 'video' && <span className="thumb-badge">▶ {media.duration ? fmtDuration(media.duration) : ''}</span>}
    </button>
  )
}

export function MediaStrip({ items }: { items: Media[] }) {
  const [open, setOpen] = useState<Media | null>(null)
  if (items.length === 0) return null
  return (
    <>
      <div className="media-strip">
        {items.map(item => <MediaThumb key={item.id} media={item} onOpen={setOpen} />)}
      </div>
      {open && <Lightbox media={open} onClose={() => setOpen(null)} />}
    </>
  )
}

export function Lightbox({ media, onClose }: { media: Media; onClose: () => void }) {
  const { me, setArchived } = useStore()
  const url = useBlobUrl(media.id)
  const toast = useToast()

  const download = async () => {
    const blob = await getBlob(media.id)
    if (!blob) { toast('Dosya bulunamadı.', 'error'); return }
    downloadBlob(blob, media.name)
  }

  return (
    <div className="lightbox" onClick={onClose}>
      <div className="lightbox-inner" role="dialog" aria-modal="true" onClick={event => event.stopPropagation()}>
        <div className="lightbox-stage">
          {!url ? <span className="lightbox-loading">Yükleniyor…</span> : media.kind === 'video' ? <video src={url} controls autoPlay playsInline /> : <img src={url} alt={media.name} />}
        </div>
        <div className="lightbox-info">
          <strong>{media.name}</strong>
          <span>{media.senderName} · {fmtDateTime(media.createdAt)} · {formatSize(media.size)}</span>
        </div>
        <div className="lightbox-actions">
          <button className="btn btn-sm btn-outline" onClick={download}>İndir</button>
          {me?.role === 'admin' && (
            <button className="btn btn-sm btn-outline" onClick={async () => { await setArchived('media', media.id, !media.archived); onClose() }}>
              {media.archived ? 'Geri al' : 'Arşivle'}
            </button>
          )}
          <button className="btn btn-sm btn-primary" onClick={onClose}>Kapat</button>
        </div>
      </div>
    </div>
  )
}

export function AttachmentPicker({ items, busy, errors, onAdd, onRemove }: { items: Prepared[]; busy: boolean; errors: string[]; onAdd: (files: FileList | null) => void; onRemove: (index: number) => void }) {
  return (
    <div className="attach">
      <label className="attach-btn">
        <input type="file" accept="image/*,video/*" multiple hidden onChange={event => { onAdd(event.target.files); event.target.value = '' }} />
        {busy ? 'Hazırlanıyor…' : '📎 Fotoğraf / video ekle'}
      </label>
      {errors.map(error => <p className="form-warning" role="alert" key={error}>{error}</p>)}
      {items.length > 0 && (
        <div className="pending-list">
          {items.map((item, index) => (
            <div className="pending-item" key={item.previewUrl}>
              {item.kind === 'video' && !item.thumb ? <span className="pending-video">🎬</span> : <img src={item.previewUrl} alt="" />}
              <span>{item.kind === 'video' ? '▶ ' : ''}{formatSize(item.size)}</span>
              <button onClick={() => onRemove(index)} aria-label={`${item.name} dosyasını kaldır`}>✕</button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

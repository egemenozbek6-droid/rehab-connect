import { useState } from 'react'
import { useStore } from '../../store'
import { Sheet } from '../../components/ui'
import { teachersOf } from '../../lib/access'
import type { User } from '../../types'

/** Hesabı kapat / geri aç onayı. Silme yok: tüm kayıtlar kalır; kapatılan kişi giremez ve bildirim almaz. */
export function CloseAccountSheet({ user, onClose, onConfirm }: { user: User; onClose: () => void; onConfirm: (withStudents: boolean) => Promise<void> }) {
  const { students } = useStore()
  const closing = !user.archived
  const kids = students.filter(s => s.parentId === user.id && !!s.archived === !closing)
  const teaching = students.filter(s => !s.archived && teachersOf(s).includes(user.id))
  const [withKids, setWithKids] = useState(!closing) // geri açarken çocuklar da açılsın; kapatırken ayrı kalsın
  const [busy, setBusy] = useState(false)
  const names = (list: { name: string }[]) => list.slice(0, 5).map(s => s.name).join(', ') + (list.length > 5 ? ` ve ${list.length - 5} kişi daha` : '')

  const run = async () => {
    setBusy(true)
    try { await onConfirm(withKids) } finally { setBusy(false) }
  }

  return (
    <Sheet title={closing ? 'Hesabı kapat' : 'Hesabı geri aç'} onClose={onClose}>
      <p className="card-sub"><strong>{user.name}</strong></p>
      {closing ? (
        <>
          <p className="card-sub" style={{ marginTop: 6 }}>Bu hesapla uygulamaya girilemez ve bildirim gönderilmez. Hiçbir kayıt silinmez: seanslar, mesajlar ve notlar olduğu gibi kalır. İstediğiniz zaman "Geri aç" ile hesabı açabilirsiniz.</p>
          {user.role === 'teacher' && teaching.length > 0 && (
            <p className="form-warning">Bu öğretmenin {teaching.length} aktif öğrencisi var ({names(teaching)}). Öğrenciler bu öğretmene bağlı kalır; gerekirse önce "Öğretmen devri" ile başka öğretmene aktarın.</p>
          )}
        </>
      ) : (
        <p className="card-sub" style={{ marginTop: 6 }}>Hesap yeniden açılır; kişi eski şifresiyle giriş yapabilir.</p>
      )}
      {user.role === 'parent' && kids.length > 0 && (
        <label className="card-sub" style={{ display: 'block', marginTop: 10 }}>
          <input type="checkbox" checked={withKids} onChange={e => setWithKids(e.target.checked)} /> {closing ? 'Çocuklarını da arşivle' : 'Çocuklarını da geri aç'} ({names(kids)})
        </label>
      )}
      <div className="btn-row" style={{ marginTop: 14 }}>
        <button className={'btn ' + (closing ? 'btn-danger' : 'btn-primary')} disabled={busy} onClick={run}>{busy ? 'İşleniyor…' : closing ? 'Hesabı kapat' : 'Geri aç'}</button>
        <button className="btn btn-outline" disabled={busy} onClick={onClose}>Vazgeç</button>
      </div>
    </Sheet>
  )
}

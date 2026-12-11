import { useEffect, useState } from 'react'
import { useStore } from '../store'
import { useToast } from '../lib/toastContext'
import { currentSubscription, disablePush, enablePush, pushSupport } from '../lib/push'

/** Profil → Bildirimler: telefona anlık bildirim açma/kapama. */
export function NotificationsCard() {
  const { me } = useStore()
  const toast = useToast()
  const support = pushSupport()
  const [on, setOn] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (support !== 'ok') return
    void currentSubscription().then(sub => setOn(!!sub && Notification.permission === 'granted')).catch(() => undefined)
  }, [support])

  if (!me || support === 'not-configured') return null

  const toggle = async () => {
    setBusy(true)
    try {
      if (on) { await disablePush(); setOn(false); toast('Bildirimler bu cihazda kapatıldı.') }
      else { await enablePush(me.id); setOn(true); toast('Bildirimler açıldı.') }
    } catch (e) { toast(e instanceof Error ? e.message : 'İşlem yapılamadı.', 'error') } finally { setBusy(false) }
  }

  return (
    <div className="card">
      <div className="card-title">🔔 Bildirimler</div>
      {support === 'ios-needs-install' && <p className="card-sub">iPhone'da bildirim için önce uygulamayı ana ekrana ekleyin (Paylaş → "Ana Ekrana Ekle"), sonra uygulamayı oradan açıp bu ayarı yapın.</p>}
      {support === 'unsupported' && <p className="card-sub">Bu tarayıcı anlık bildirimi desteklemiyor.</p>}
      {support === 'ok' && (
        <>
          <p className="card-sub">Yeni mesaj, randevu hatırlatması ve ev çalışması için telefonunuza haber gelir. Bildirimlerde çocuğunuzun adı ve mesaj içeriği görünmez.</p>
          <button className={'btn ' + (on ? 'btn-outline' : 'btn-primary')} disabled={busy} onClick={toggle}>{busy ? 'Bekleyin…' : on ? 'Bu cihazda kapat' : 'Bildirimleri aç'}</button>
        </>
      )}
    </div>
  )
}

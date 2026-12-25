import { useEffect, useState } from 'react'
import { useStore } from '../store'
import { useToast } from '../lib/toastContext'
import { currentSubscription, disablePush, enablePush, isIos, isStandalone, pushSupport } from '../lib/push'

const NUDGE_DISMISS_KEY = 'push-nudge-dismissed'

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

/**
 * Ana sayfada (özellikle veli) ilk girişte görünen "Bildirimleri aç" kartı.
 * Profil içinde gömülü kalmasın diye öne çıkarılır; kapatınca bu cihazda bir daha gösterilmez.
 */
export function NotificationsNudge() {
  const { me } = useStore()
  const toast = useToast()
  const support = pushSupport()
  const [visible, setVisible] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!me || support === 'not-configured' || support === 'unsupported') {
      setVisible(false)
      return
    }
    try {
      if (localStorage.getItem(NUDGE_DISMISS_KEY) === '1') {
        setVisible(false)
        return
      }
    } catch { /* private mode */ }

    if (support === 'ios-needs-install') {
      setVisible(true)
      return
    }

    let cancelled = false
    void (async () => {
      try {
        if (Notification.permission === 'granted') {
          const sub = await currentSubscription()
          if (!cancelled) setVisible(!sub)
        } else if (Notification.permission === 'denied') {
          if (!cancelled) setVisible(false)
        } else {
          if (!cancelled) setVisible(true)
        }
      } catch {
        if (!cancelled) setVisible(true)
      }
    })()
    return () => { cancelled = true }
  }, [me, support])

  if (!me || !visible) return null

  const dismiss = () => {
    try { localStorage.setItem(NUDGE_DISMISS_KEY, '1') } catch { /* */ }
    setVisible(false)
  }

  const enable = async () => {
    setBusy(true)
    try {
      await enablePush(me.id)
      try { localStorage.setItem(NUDGE_DISMISS_KEY, '1') } catch { /* */ }
      setVisible(false)
      toast('Bildirimler açıldı.')
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Bildirim açılamadı.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const iosHint = support === 'ios-needs-install' || (isIos() && !isStandalone())

  return (
    <div className="card" style={{ borderColor: 'var(--primary, #2563eb)', borderWidth: 1.5 }}>
      <div className="card-title">🔔 Bildirimleri aç</div>
      {iosHint ? (
        <p className="card-sub">
          Randevu ve mesaj hatırlatmalarını kaçırmamak için önce uygulamayı ana ekrana ekleyin
          (Safari → Paylaş → &quot;Ana Ekrana Ekle&quot;), ardından buradan bildirimleri açın.
        </p>
      ) : (
        <p className="card-sub">
          Randevu hatırlatması ve yeni mesaj geldiğinde telefonunuza haber gelsin.
          Bildirimlerde çocuğunuzun adı ve mesaj metni görünmez.
        </p>
      )}
      <div className="btn-row" style={{ marginTop: 10, gap: 8, flexWrap: 'wrap' }}>
        {!iosHint && (
          <button className="btn btn-primary" disabled={busy} onClick={() => void enable()}>
            {busy ? 'Bekleyin…' : 'Bildirimleri aç'}
          </button>
        )}
        <button className="btn btn-outline" disabled={busy} onClick={dismiss}>
          Şimdi değil
        </button>
      </div>
    </div>
  )
}

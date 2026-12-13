import { useEffect, useState } from 'react'
import { useStore } from '../store'
import { Field } from '../components/ui'
import { applyTextSize, getTextSize, type TextSize } from '../lib/textSize'
import { getThemePref, setThemePref, type ThemePref } from '../lib/theme'
import { useToast } from '../lib/toastContext'

export function PasswordCard() {
  const { changePassword } = useStore()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async () => {
    setError('')
    if (next !== again) { setError('Yeni şifreler aynı değil.'); return }
    setBusy(true)
    try {
      await changePassword(current, next)
      toast('Şifreniz değiştirildi.')
      setOpen(false); setCurrent(''); setNext(''); setAgain('')
    } catch (e) { setError(e instanceof Error ? e.message : 'Şifre değiştirilemedi.') } finally { setBusy(false) }
  }

  return (
    <div className="card">
      <div className="card-title">🔑 Şifre</div>
      {!open ? (
        <button className="btn btn-outline" style={{ marginTop: 10 }} onClick={() => setOpen(true)}>Şifremi değiştir</button>
      ) : (
        <div style={{ marginTop: 8 }}>
          <Field label="Mevcut şifre"><input className="input" type="password" autoComplete="current-password" value={current} onChange={e => setCurrent(e.target.value)} /></Field>
          <Field label="Yeni şifre (en az 6 karakter)"><input className="input" type="password" autoComplete="new-password" value={next} onChange={e => setNext(e.target.value)} /></Field>
          <Field label="Yeni şifre (tekrar)"><input className="input" type="password" autoComplete="new-password" value={again} onChange={e => setAgain(e.target.value)} /></Field>
          {error && <p className="form-warning" role="alert">{error}</p>}
          <div className="btn-row">
            <button className="btn btn-primary btn-sm" disabled={busy || !current || !next} onClick={submit}>{busy ? 'Kaydediliyor…' : 'Kaydet'}</button>
            <button className="btn btn-outline btn-sm" onClick={() => { setOpen(false); setError('') }}>Vazgeç</button>
          </div>
        </div>
      )}
    </div>
  )
}

export function TextSizeCard() {
  const [size, setSize] = useState<TextSize>(getTextSize)
  const pick = (s: TextSize) => { setSize(s); applyTextSize(s) }
  return (
    <div className="card">
      <div className="card-title">🔎 Yazı boyutu</div>
      <div className="card-sub">Okumakta zorlanıyorsanız yazıları büyütün (bu telefona kaydedilir).</div>
      <div className="segmented" style={{ marginTop: 10, marginBottom: 0 }}>
        {([['normal', 'Normal'], ['large', 'Büyük'], ['xl', 'Çok büyük']] as const).map(([v, label]) => (
          <button key={v} className={size === v ? 'active' : ''} aria-pressed={size === v} onClick={() => pick(v)}>{label}</button>
        ))}
      </div>
    </div>
  )
}

export function ThemeCard() {
  const [pref, setPref] = useState<ThemePref>(getThemePref)
  const pick = (p: ThemePref) => { setPref(p); setThemePref(p) }
  return (
    <div className="card">
      <div className="card-title">🌙 Görünüm</div>
      <div className="card-sub">Açık, koyu veya telefonunuzun ayarını izleyen otomatik görünüm (bu cihaza kaydedilir).</div>
      <div className="segmented" style={{ marginTop: 10, marginBottom: 0 }}>
        {([['light', '☀️ Açık'], ['dark', '🌙 Koyu'], ['auto', '📱 Otomatik']] as const).map(([v, label]) => (
          <button key={v} className={pref === v ? 'active' : ''} aria-pressed={pref === v} onClick={() => pick(v)}>{label}</button>
        ))}
      </div>
    </div>
  )
}

type InstallEvent = Event & { prompt: () => Promise<void> }

/** "Ana ekrana ekle" yardımı. Zaten uygulama olarak açıldıysa gösterilmez. */
export function InstallHelp({ compact = false }: { compact?: boolean }) {
  const [prompt, setPrompt] = useState<InstallEvent | null>(null)
  useEffect(() => {
    const onPrompt = (e: Event) => { e.preventDefault(); setPrompt(e as InstallEvent) }
    window.addEventListener('beforeinstallprompt', onPrompt)
    return () => window.removeEventListener('beforeinstallprompt', onPrompt)
  }, [])
  const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true
  if (standalone) return null
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent)

  const steps = ios ? (
    <ol className="install-steps">
      <li>Bu sayfayı <strong>Safari</strong>'de açın (Chrome değil).</li>
      <li>Altta <strong>Paylaş</strong> (□↑) düğmesine basın.</li>
      <li><strong>"Ana Ekrana Ekle"</strong>'yi seçip <strong>Ekle</strong>'ye basın.</li>
    </ol>
  ) : (
    <ol className="install-steps">
      <li>Chrome'da sağ üstteki <strong>⋮</strong> menüsüne basın.</li>
      <li><strong>"Uygulamayı yükle"</strong> veya <strong>"Ana ekrana ekle"</strong>'yi seçin.</li>
      <li><strong>Yükle / Ekle</strong>'ye basın. Telefonunuzda Üçel simgesi oluşur.</li>
    </ol>
  )

  const body = (
    <>
      <p className="card-sub">Ana ekrana eklerseniz uygulama telefonunuzda simgesiyle açılır; her seferinde adres yazmanız gerekmez.</p>
      {prompt && <button className="btn btn-primary btn-sm" style={{ margin: '8px 0' }} onClick={() => { void prompt.prompt(); setPrompt(null) }}>📲 Şimdi yükle</button>}
      {steps}
    </>
  )
  if (compact) return <details className="demo-box install-help"><summary>📱 Telefonuma nasıl eklerim?</summary>{body}</details>
  return <div className="card"><div className="card-title">📱 Telefonunuza ekleyin</div>{body}</div>
}

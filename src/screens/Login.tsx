import { useState } from 'react'
import { useStore } from '../store'
import { institutionPhone, telHref } from '../lib/institution'
import { InstallHelp } from './ProfileExtras'
import { PasswordInput } from '../components/PasswordInput'
import { APP_NAME, APP_SHORT, APP_TAGLINE } from '../lib/brand'

export function LoginScreen() {
  const { login } = useStore()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [needCode, setNeedCode] = useState(false)
  const [code, setCode] = useState('')

  const submit = async () => {
    setBusy(true)
    setError('')
    try {
      await login(email, password, needCode ? code : undefined)
    } catch (e) {
      if ((e as { mfaRequired?: boolean }).mfaRequired) setNeedCode(true)
      setError(e instanceof Error ? e.message : 'Giriş yapılamadı.')
    } finally {
      setBusy(false)
    }
  }

  const phone = institutionPhone()

  return (
    <div className="login-screen">
      <div className="logo">
        <div className="brand-mark login-brand-mark">
          <img src="/logo.png" alt={`${APP_NAME} logosu`} onLoad={event => event.currentTarget.parentElement?.classList.add('has-logo')} onError={event => { event.currentTarget.style.display = 'none' }} />
          <span className="logo-fallback">{APP_SHORT}</span>
        </div>
        <h1>{APP_NAME}</h1>
        <p>{APP_TAGLINE}</p>
      </div>

      <label className="label" htmlFor="email">E-posta veya telefon</label>
      <input id="email" className="input" type="text" inputMode="email" autoCapitalize="none" autoComplete="username" value={email} onChange={event => setEmail(event.target.value)} />
      <label className="label" htmlFor="password">Şifre</label>
      <PasswordInput id="password" autoComplete="current-password" value={password} onChange={setPassword} onKeyDown={event => { if (event.key === 'Enter' && email && password) void submit() }} />
      {needCode && (
        <>
          <label className="label" htmlFor="mfa">Doğrulama kodu (6 hane)</label>
          <input id="mfa" className="input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={event => setCode(event.target.value.replace(/\D/g, ''))} onKeyDown={event => { if (event.key === 'Enter' && code.length === 6) void submit() }} />
        </>
      )}
      {error && <p className="form-warning" role="alert">{error}</p>}
      <button className="btn btn-primary" disabled={busy || !email || !password || (needCode && code.length !== 6)} onClick={submit}>{busy ? 'Giriş yapılıyor…' : 'Giriş yap'}</button>


      <p className="card-sub" style={{ textAlign: 'center', marginTop: 14 }}>Şifrenizi unuttuysanız kurumumuza başvurun, yeni şifrenizi iletelim.</p>
      {phone && <a className="btn btn-outline" style={{ textDecoration: 'none', textAlign: 'center' }} href={telHref(phone)}>📞 Kurumu arayın</a>}
      <InstallHelp compact />
    </div>
  )
}

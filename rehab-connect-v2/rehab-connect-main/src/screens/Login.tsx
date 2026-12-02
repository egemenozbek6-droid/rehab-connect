import { useState } from 'react'
import { useStore } from '../store'
import { DEMO_ACCOUNTS } from '../lib/seed'

export function LoginScreen() {
  const { login } = useStore()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    setBusy(true)
    setError('')
    try {
      await login(email, password)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Giriş yapılamadı.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login-screen">
      <div className="logo">
        <div className="brand-mark login-brand-mark">
          <img src="/logo.png" alt="RehabConnect logosu" onLoad={event => event.currentTarget.parentElement?.classList.add('has-logo')} onError={event => { event.currentTarget.style.display = 'none' }} />
          <span className="logo-fallback">RC</span>
        </div>
        <h1>RehabConnect</h1>
        <p>Rehabilitasyon Merkezi Uygulaması</p>
      </div>

      <label className="label" htmlFor="email">E-posta</label>
      <input id="email" className="input" type="email" autoComplete="username" value={email} onChange={event => setEmail(event.target.value)} />
      <label className="label" htmlFor="password">Şifre</label>
      <input id="password" className="input" type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && email && password) void submit() }} />
      {error && <p className="form-warning" role="alert">{error}</p>}
      <button className="btn btn-primary" disabled={busy || !email || !password} onClick={submit}>{busy ? 'Giriş yapılıyor…' : 'Giriş yap'}</button>

      <div className="demo-box">
        <p>Demo hesapları (yerel sürüm)</p>
        <div className="chips">
          {DEMO_ACCOUNTS.map(account => (
            <button key={account.email} className="chip" onClick={() => { setEmail(account.email); setPassword(account.password); setError('') }}>{account.label}</button>
          ))}
        </div>
      </div>
    </div>
  )
}

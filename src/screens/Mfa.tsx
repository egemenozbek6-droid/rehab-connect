import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useStore } from '../store'
import { useToast } from '../lib/toastContext'
import { Field } from '../components/ui'

type Factor = { id: string; status: string }

async function loadFactors(): Promise<{ verified: Factor[]; pending: Factor[] }> {
  const { data } = await supabase.auth.mfa.listFactors()
  const all = (data?.all ?? []).filter(f => f.factor_type === 'totp') as Factor[]
  return { verified: all.filter(f => f.status === 'verified'), pending: all.filter(f => f.status !== 'verified') }
}

/** Yönetici/rehber hesabında iki adımlı doğrulama kurulu değilse üstte uyarı gösterir. */
export function MfaNudge({ onOpenProfile }: { onOpenProfile: () => void }) {
  const { me } = useStore()
  const [missing, setMissing] = useState(false)
  const [hidden, setHidden] = useState(false)
  const meId = me?.id
  const needs = me?.role === 'admin' || me?.role === 'counselor'
  useEffect(() => {
    if (!meId || !needs) return
    void loadFactors().then(f => setMissing(f.verified.length === 0)).catch(() => undefined)
  }, [meId, needs])
  if (!needs || !missing || hidden) return null
  return (
    <div className="mfa-nudge" role="status">
      <span>🔐 Hesabınızı iki adımlı doğrulama ile koruyun.</span>
      <button type="button" className="link-btn" onClick={onOpenProfile}>Kur</button>
      <button type="button" className="mfa-close" aria-label="Gizle" onClick={() => setHidden(true)}>✕</button>
    </div>
  )
}

/** Profil → İki adımlı doğrulama (TOTP: Google Authenticator, Microsoft Authenticator vb.). */
export function MfaCard() {
  const { me } = useStore()
  const toast = useToast()
  const [factors, setFactors] = useState<{ verified: Factor[]; pending: Factor[] } | null>(null)
  const [enroll, setEnroll] = useState<{ id: string; qr: string; secret: string } | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(() => { void loadFactors().then(setFactors).catch(() => setFactors({ verified: [], pending: [] })) }, [])
  useEffect(refresh, [refresh])

  if (!me || me.role === 'parent' || !factors) return null
  const required = me.role === 'admin' || me.role === 'counselor'
  const on = factors.verified.length > 0

  const start = async () => {
    setBusy(true)
    try {
      for (const f of factors.pending) await supabase.auth.mfa.unenroll({ factorId: f.id })
      const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Telefon ' + new Date().toISOString().slice(0, 10) })
      if (error || !data) throw new Error(error?.message ?? 'Kurulum başlatılamadı.')
      setEnroll({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret })
    } catch (e) { toast(e instanceof Error ? e.message : 'Kurulum başlatılamadı.', 'error') } finally { setBusy(false) }
  }

  const confirm = async () => {
    if (!enroll) return
    setBusy(true)
    try {
      const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: enroll.id, code: code.trim() })
      if (error) throw new Error('Kod hatalı. Uygulamadaki 6 haneli güncel kodu girin.')
      toast('İki adımlı doğrulama açıldı.')
      setEnroll(null); setCode(''); refresh()
    } catch (e) { toast(e instanceof Error ? e.message : 'Doğrulanamadı.', 'error') } finally { setBusy(false) }
  }

  const turnOff = async () => {
    if (required && !window.confirm('Yönetici/rehber hesapları için bu koruma önerilir. Yine de kapatılsın mı?')) return
    setBusy(true)
    try {
      for (const f of factors.verified) { const { error } = await supabase.auth.mfa.unenroll({ factorId: f.id }); if (error) throw new Error(error.message) }
      toast('İki adımlı doğrulama kapatıldı.'); refresh()
    } catch (e) { toast(e instanceof Error ? e.message : 'Kapatılamadı.', 'error') } finally { setBusy(false) }
  }

  return (
    <div className="card">
      <div className="card-title">🔐 İki adımlı doğrulama {on && <span className="badge badge-green">Açık</span>}</div>
      {!enroll && (
        <>
          <p className="card-sub">{required ? 'Tüm çocukların verisine erişen hesaplar için önemlidir. ' : ''}Girişte şifreye ek olarak telefondaki doğrulama uygulamasının 6 haneli kodu istenir.</p>
          {on
            ? <button className="btn btn-outline" disabled={busy} onClick={turnOff}>Kapat</button>
            : <button className="btn btn-primary" disabled={busy} onClick={start}>{busy ? 'Hazırlanıyor…' : 'Kur'}</button>}
        </>
      )}
      {enroll && (
        <div style={{ marginTop: 8 }}>
          <ol className="install-steps">
            <li>Telefonda Google Authenticator veya Microsoft Authenticator uygulamasını açın.</li>
            <li>"+" ile yeni hesap ekleyin ve aşağıdaki kareyi okutun.</li>
            <li>Uygulamada görünen 6 haneli kodu girin.</li>
          </ol>
          <div style={{ textAlign: 'center', margin: '10px 0' }}><img src={enroll.qr} alt="Doğrulama uygulaması için QR kodu" width={176} height={176} /></div>
          <p className="card-sub" style={{ wordBreak: 'break-all' }}>Okutamıyorsanız anahtar: <strong>{enroll.secret}</strong></p>
          <Field label="6 haneli kod"><input className="input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} /></Field>
          <div className="btn-row">
            <button className="btn btn-primary btn-sm" disabled={busy || code.length !== 6} onClick={confirm}>{busy ? 'Doğrulanıyor…' : 'Doğrula ve aç'}</button>
            <button className="btn btn-outline btn-sm" onClick={() => { setEnroll(null); setCode(''); refresh() }}>Vazgeç</button>
          </div>
        </div>
      )}
    </div>
  )
}

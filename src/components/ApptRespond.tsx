// Veli seans onayı: Takvim/Ana Sayfa'daki satır içi cevap ve zorunlu onay kartı bu parçaları ortak kullanır.
import { useState } from 'react'
import { CANCEL_REASONS } from '../lib/apptRules'
import { institutionPhone, telHref } from '../lib/institution'
import type { CancelReason } from '../types'

/** Seansa 2 saatten az kaldı: uygulamadan iptal yok, kurumu arama butonu. */
export function LockedNotice() {
  const phone = institutionPhone()
  return (
    <div className="card-sub" role="alert" style={{ marginTop: 8, color: '#b45309', fontWeight: 600 }}>
      ⏰ Seansa 2 saatten az kaldı; uygulamadan iptal edilemez. Gelemeyecekseniz lütfen kurumu arayın.
      {phone ? <a className="btn btn-outline" style={{ marginTop: 8, textDecoration: 'none', textAlign: 'center' }} href={telHref(phone)}>📞 Kurumu arayın · {phone}</a> : <div style={{ marginTop: 6 }}>Lütfen kurumu telefonla arayın.</div>}
    </div>
  )
}

/** "Gelemeyeceğiz" → tek dokunuşla sebep. İsteğe bağlı kısa not, sebebe dokunulunca birlikte gider. */
export function CancelReasonPicker({ busy, onPick, onBack }: { busy: boolean; onPick: (reason: CancelReason, note: string) => void; onBack?: () => void }) {
  const [note, setNote] = useState('')
  return (
    <div style={{ marginTop: 8 }}>
      <div className="card-sub" style={{ fontWeight: 600, marginBottom: 6 }}>Sebep nedir? (dokunun, kaydedilir)</div>
      <input className="input" maxLength={300} placeholder="İsterseniz kısa not ekleyin (isteğe bağlı)" value={note} onChange={e => setNote(e.target.value)} aria-label="Kısa not" />
      <div className="choice-row" role="group" aria-label="Gelemeyeceğiniz sebep">
        {CANCEL_REASONS.map(r => <button key={r.value} type="button" className="choice" disabled={busy} onClick={() => onPick(r.value, note)}>{r.icon} {r.label}</button>)}
      </div>
      {onBack && <button type="button" className="btn btn-outline btn-sm" style={{ marginTop: 8 }} disabled={busy} onClick={onBack}>‹ Geri</button>}
    </div>
  )
}

// Veli seans cevabı: cevap süresi dolunca gösterilen bilgi (takvim kullanır).
import { institutionPhone, telHref } from '../lib/institution'

/** Seansa 24 saatten az kaldı: cevap verilemez ve değiştirilemez. */
export function LockedNotice() {
  const phone = institutionPhone()
  return (
    <div className="card-sub" style={{ marginTop: 8, color: '#b45309', fontWeight: 600 }}>
      ⏰ Cevap süresi doldu, randevunuz geçerli. Acil bir durum varsa kurumu arayın.
      {phone && <a className="btn btn-outline" style={{ marginTop: 8, textDecoration: 'none', textAlign: 'center' }} href={telHref(phone)}>📞 {phone}</a>}
    </div>
  )
}

import { isPhoneAccount, loginName } from '../lib/phoneLogin'
import { useState } from 'react'
import { useStore } from '../store'
import { Avatar, Header, roleName } from '../components/ui'
import { useToast } from '../lib/toastContext'
import { SHOW_DEMO } from '../lib/brand'
import { clearStressData, loadStressData } from '../lib/stress'
import { InstallHelp, PasswordCard, TextSizeCard } from './ProfileExtras'

export function ProfileScreen() {
  const { me, students, logout, resetDemo } = useStore()
  const toast = useToast()
  const [confirmReset, setConfirmReset] = useState(false)
  if (!me) return null

  const subtitle = me.role === 'parent'
    ? `Veli · ${students.filter(s => s.parentId === me.id && !s.archived).map(s => s.name).join(', ') || 'çocuk bağlı değil'}`
    : me.role === 'teacher'
      ? me.title ?? 'Öğretmen'
      : me.role === 'counselor'
        ? me.title ?? 'Rehber Öğretmen'
        : 'Kurum Yöneticisi'

  return (
    <>
      <Header title="Profil" role={me.role} />
      <div className="content">
        <div className="card" style={{ textAlign: 'center', padding: 24 }}>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}><Avatar name={me.name} size={72} /></div>
          <div style={{ fontWeight: 600, fontSize: 18 }}>{me.name}</div>
          <div className="card-sub">{subtitle}</div>
        </div>

        <div className="card">
          <div className="list-item"><span>🏢 Kurum</span><span className="muted-right">Üçel Özel Eğitim ve Rehabilitasyon Merkezi</span></div>
          <div className="list-item"><span>{isPhoneAccount(me.email) ? '📱 Giriş adı (telefon)' : '📧 E-posta'}</span><span className="muted-right">{loginName(me.email)}</span></div>
          {me.phone && <div className="list-item"><span>📞 Telefon</span><span className="muted-right">{me.phone}</span></div>}
          <div className="list-item"><span>🔑 Rol</span><span className="muted-right">{roleName(me.role)}</span></div>
        </div>

        <PasswordCard />
        <TextSizeCard />
        <InstallHelp />

        {me.role === 'admin' && (
          <div className="card">
            <div className="card-title">Demo verisi</div>
            <div className="card-sub">Tüm kayıt ve medyayı silip örnek veriyi yeniden yükler.</div>
            {!confirmReset ? (
              <button className="btn btn-outline" style={{ marginTop: 10 }} onClick={() => setConfirmReset(true)}>Demo verisini sıfırla</button>
            ) : (
              <div className="btn-row" style={{ marginTop: 10 }}>
                <button className="btn btn-danger btn-sm" onClick={async () => { try { await resetDemo(); toast('Demo verisi yüklendi.') } catch (error) { toast(error instanceof Error ? error.message : 'Sıfırlanamadı.', 'error') } }}>Evet, her şeyi sil</button>
                <button className="btn btn-outline btn-sm" onClick={() => setConfirmReset(false)}>Vazgeç</button>
              </div>
            )}
          </div>
        )}

        {me.role === 'admin' && SHOW_DEMO && (
          <div className="card">
            <div className="card-title">Büyük kurum testi</div>
            <div className="card-sub">32 öğretmen, 500 öğrenci/veli ve binlerce seans ekler (veya siler). Test hesapları: ogretmen1@test.com / veli1@test.com, şifre test123. Yükleme birkaç saniye sürer.</div>
            <div className="btn-row" style={{ marginTop: 10 }}>
              <button className="btn btn-outline btn-sm" onClick={async () => { toast('Test verisi yükleniyor, bekleyin…'); try { await loadStressData(); window.location.reload() } catch { toast('Yüklenemedi.', 'error') } }}>Test verisini yükle</button>
              <button className="btn btn-outline btn-sm" onClick={async () => { try { await clearStressData(); window.location.reload() } catch { toast('Silinemedi.', 'error') } }}>Test verisini sil</button>
            </div>
          </div>
        )}

        <button className="btn btn-outline" style={{ color: '#dc2626', borderColor: '#dc2626', marginTop: 8 }} onClick={() => void logout()}>Çıkış yap</button>
      </div>
    </>
  )
}

import { useState } from 'react'
import { isPhoneAccount, loginName } from '../lib/phoneLogin'
import { useNav } from '../lib/navContext'
import { useStore } from '../store'
import { Avatar, Header, roleName } from '../components/ui'
import { BugReportSheet } from '../components/BugReport'
import { InstallHelp, PasswordCard, TextSizeCard } from './ProfileExtras'

export function ProfileScreen() {
  const { goHome } = useNav()
  const { me, students, logout } = useStore()
  const [bugOpen, setBugOpen] = useState(false)
  if (!me) return null

  const subtitle = me.role === 'parent'
    ? `Veli · ${students.filter(s => s.parentId === me.id && !s.archived).map(s => s.name).join(', ') || 'çocuk bağlı değil'}`
    : me.role === 'teacher'
      ? me.title ?? 'Öğretmen'
      : me.role === 'counselor'
        ? me.title ?? 'Rehber Öğretmen'
        : 'Kurum Yöneticisi'

  const canReport = me.role === 'parent' || me.role === 'teacher' || me.role === 'counselor'

  return (
    <>
      <Header title="Profil" role={me.role} onBack={goHome} />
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

        {canReport && (
          <button
            className="btn btn-outline"
            style={{ marginTop: 8 }}
            onClick={() => setBugOpen(true)}
          >
            🛠️ Sorun / istek bildir
          </button>
        )}

        <button className="btn btn-outline" style={{ color: '#dc2626', borderColor: '#dc2626', marginTop: 8 }} onClick={() => void logout()}>Çıkış yap</button>
      </div>

      {bugOpen && <BugReportSheet defaultScreen="Profil" onClose={() => setBugOpen(false)} />}
    </>
  )
}

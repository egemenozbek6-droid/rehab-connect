import { useState } from 'react'
import { isPhoneAccount, loginName } from '../lib/phoneLogin'
import { useStore } from '../store'
import { Avatar, Header, roleName } from '../components/ui'
import { InstallHelp, PasswordCard, TextSizeCard } from './ProfileExtras'
import { BugReportSheet } from '../components/BugReport'

export function ProfileScreen() {
  const { me, students, logout } = useStore()
  const [reportOpen, setReportOpen] = useState(false)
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

        <div className="card">
          <div className="card-title">🐛 Sorun bildir</div>
          <div className="card-sub">Uygulamada bir hata veya eksiklik fark ettiyseniz yöneticilere doğrudan iletin.</div>
          <button className="btn btn-outline" style={{ marginTop: 10 }} onClick={() => setReportOpen(true)}>Sorun bildir</button>
        </div>

        <PasswordCard />
        <TextSizeCard />
        <InstallHelp />

        <button className="btn btn-outline" style={{ color: '#dc2626', borderColor: '#dc2626', marginTop: 8 }} onClick={() => void logout()}>Çıkış yap</button>
      </div>

      {reportOpen && <BugReportSheet defaultScreen="Profil" onClose={() => setReportOpen(false)} />}
    </>
  )
}

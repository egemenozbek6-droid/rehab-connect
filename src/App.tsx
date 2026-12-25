import { Fragment, useEffect, useState } from 'react'
import { NavCtx } from './lib/navContext'
import { APP_NAME } from './lib/brand'
import { StoreProvider, useStore } from './store'
import { ToastHost } from './components/ToastHost'
import { AdminAudit, AdminGallery, AdminHome, AdminManage } from './screens/Admin'
import { ArchiveScreen } from './screens/Archive'
import { CounselorHome, GuidanceScreen } from './screens/Guidance'
import { CalendarScreen, TransferScreen } from './screens/Calendar'
import { StudentFileScreen } from './screens/StudentFile'
import { RegistrationScreen } from './screens/NewRegistration'
import { LoginScreen } from './screens/Login'
import { MessagesScreen } from './screens/Messages'
import { ParentHome, ParentSessions } from './screens/Parent'
import { ReportScreen } from './screens/Report'
import { ProfileScreen } from './screens/Profile'
import { TeacherHome, TeacherSession } from './screens/Teacher'
import { AdminBugReports } from './components/BugReport'
import { PrivacyProvider } from './privacy/PrivacyProvider'
import { usePrivacy } from './privacy/privacyContext'
import { ConsentGate } from './privacy/ConsentGate'
import { PrivacyScreen } from './privacy/PrivacyScreen'
import { MfaNudge } from './screens/Mfa'
import { ApptConfirmGate } from './components/ApptConfirmGate'
import { ErrorBoundary } from './components/ErrorBoundary'
import { supabase } from './lib/supabase'

type Tab = 'register' | 'files' | 'calendar' | 'transfer' | 'guidance' | 'archive' | 'report' | 'home' | 'sessions' | 'session' | 'messages' | 'gallery' | 'manage' | 'audit' | 'profile' | 'bugs' | 'privacy'

/** Bildirim / deep-link URL'sinden sekme çıkarır. Örn: /?tab=messages, /#calendar, /messages */
function tabFromUrl(raw: string | null | undefined): Tab | null {
  if (!raw) return null
  try {
    const base = typeof location !== 'undefined' ? location.origin : 'https://app.local'
    const u = new URL(raw, base)
    const q = (u.searchParams.get('tab') || u.searchParams.get('screen') || '').toLowerCase()
    const path = (u.pathname || '/').replace(/^\/+|\/+$/g, '').toLowerCase()
    const hash = (u.hash || '').replace(/^#/, '').toLowerCase()
    const key = q || hash || path
    if (!key || key === 'index.html') return null
    if (key === 'messages' || key === 'mesaj' || key === 'mesajlar') return 'messages'
    if (key === 'calendar' || key === 'takvim' || key === 'randevu' || key === 'randevular' || key === 'appt') return 'calendar'
    if (key === 'sessions' || key === 'dersler' || key === 'homework') return 'sessions'
    if (key === 'home' || key === 'ana') return 'home'
    if (key === 'profile' || key === 'profil') return 'profile'
    if (key === 'report' || key === 'rapor') return 'report'
  } catch { /* ignore */ }
  return null
}


function Clock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000)
    return () => window.clearInterval(id)
  }, [])
  return <span>{now.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}</span>
}

function Shell() {
  const { ready, me, unreadCount, directUnread, bootError, retryBoot } = useStore()
  const { missing } = usePrivacy()
  const [tab, setTab] = useState<Tab>('home')
  const [focusStudent, setFocusStudent] = useState<string | null>(null)

  const [reset, setReset] = useState(0)

  const meId = me?.id
  useEffect(() => {
    setTab('home')
    setFocusStudent(null)
    window.history.replaceState({ tab: 'home', student: null }, '')
  }, [meId])

  // Telefonun geri tuşu: önceki sekmeye döner, uygulamadan çıkmaz (sekme geçişleri tarayıcı geçmişine yazılır)
  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      const st = e.state as { tab?: Tab; student?: string | null } | null
      setTab(st?.tab ?? 'home')
      setFocusStudent(st?.student ?? null)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  // Bildirim tıklanınca (SW postMessage) veya URL ile açılınca ilgili sekmeye git.
  useEffect(() => {
    const goFromUrl = (raw: string | null | undefined) => {
      const next = tabFromUrl(raw)
      if (!next) return
      setFocusStudent(null)
      setTab(next)
      window.history.replaceState({ tab: next, student: null }, '')
    }
    // İlk yükleme: ?tab= veya #...
    goFromUrl(window.location.href)

    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; url?: string } | null
      if (data?.type === 'notification-click') goFromUrl(data.url || '/')
    }
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', onMessage)
      return () => navigator.serviceWorker.removeEventListener('message', onMessage)
    }
  }, [])

  if (!ready) {
    return <div className="boot">Yükleniyor…</div>
  }
  if (!me && bootError) {
    return (
      <div className="boot" style={{ padding: 24, textAlign: 'center' }}>
        <div>
          <p><strong>Bağlantı kurulamadı</strong></p>
          <p className="card-sub" style={{ margin: '6px 0 14px' }}>İnternet bağlantınızı kontrol edip tekrar deneyin. Oturumunuz açık, çıkış yapılmadı.</p>
          <div className="btn-row" style={{ justifyContent: 'center' }}>
            <button className="btn btn-primary" onClick={retryBoot}>Tekrar dene</button>
            <button className="btn btn-outline" onClick={() => { void supabase.auth.signOut().finally(() => window.location.reload()) }}>Farklı hesapla gir</button>
          </div>
        </div>
      </div>
    )
  }
  if (!me) {
    return <LoginScreen />
  }

  // Eksik KVKK onayı varsa uygulama yerine onay ekranı gösterilir (hooklar yukarıda bitti).
  if (missing) return <ConsentGate />

  const open = (next: Tab, studentId: string | null = null) => {
    if (next !== tab || studentId !== focusStudent) window.history.pushState({ tab: next, student: studentId }, '')
    setFocusStudent(studentId)
    setTab(next)
  }

  // Açık olan sekmeye tekrar basınca sekme baştan açılır (en üst, ana liste).
  // Seans formunda yazılanlar silinmesin diye orada yalnızca en üste kaydırılır.
  const tapTab = (next: Tab) => {
    if (next !== tab) return open(next)
    if (next === 'session') return document.querySelector('.content')?.scrollTo({ top: 0, behavior: 'smooth' })
    window.history.replaceState({ tab: next, student: null }, '')
    setFocusStudent(null)
    setReset(n => n + 1)
  }

  const nav: { tab: Tab; icon: string; label: string; badge?: number }[] =
    me.role === 'parent'
      ? [
          { tab: 'home', icon: '🏠', label: 'Ana Sayfa' },
          { tab: 'sessions', icon: '📚', label: 'Çalışmalar' },
          { tab: 'messages', icon: '💬', label: 'Mesajlar', badge: unreadCount() + directUnread },
          { tab: 'calendar', icon: '📅', label: 'Randevular' },
        ]
      : me.role === 'counselor'
        ? [
            { tab: 'home', icon: '🏠', label: 'Panel' },
            { tab: 'archive', icon: '🗂️', label: 'Öğrenciler' },
            { tab: 'guidance', icon: '📝', label: 'Kayıtlar' },
            { tab: 'calendar', icon: '📅', label: 'Takvim' },
            { tab: 'messages', icon: '💬', label: 'Mesajlar', badge: unreadCount() + directUnread },
          ]
      : me.role === 'teacher'
        ? [
            { tab: 'home', icon: '🏠', label: 'Ana Sayfa' },
            { tab: 'session', icon: '➕', label: 'Seans Gir' },
            { tab: 'calendar', icon: '📅', label: 'Takvim' },
            { tab: 'messages', icon: '💬', label: 'Mesajlar', badge: unreadCount() + directUnread },
          ]
        : [
            { tab: 'home', icon: '🏠', label: 'Panel' },
            { tab: 'messages', icon: '💬', label: 'Mesajlar', badge: unreadCount() + directUnread },
            { tab: 'archive', icon: '🧒', label: 'Öğrenciler' },
            { tab: 'manage', icon: '👥', label: 'Kişiler' },
            { tab: 'calendar', icon: '📅', label: 'Takvim' },
          ]

  const navApi = { openProfile: () => open('profile'), openPrivacy: () => open('privacy'), goHome: () => open('home'), profileActive: tab === 'profile' }

  return (
    <NavCtx.Provider value={navApi}>
      <div className="status-bar">
        <Clock />
        <span>{APP_NAME}</span>
      </div>

      <MfaNudge onOpenProfile={() => open('profile')} />
      <ErrorBoundary resetKey={tab + (focusStudent ?? '')}>
      {me.role === 'parent' && <ApptConfirmGate />}
      <Fragment key={reset}>
      {me.role === 'parent' && tab === 'home' && <ParentHome go={next => open(next)} />}
      {me.role === 'parent' && tab === 'sessions' && <ParentSessions />}
      {me.role === 'teacher' && tab === 'home' && <TeacherHome onSession={id => open('session', id)} onMessage={id => open('messages', id)} onGo={t => open(t)} />}
      {me.role === 'teacher' && tab === 'session' && <TeacherSession initialStudentId={focusStudent} />}
      {me.role === 'admin' && tab === 'home' && <AdminHome onAudit={() => open('audit')} onGallery={() => open('gallery')} onGo={t => open(t)} />}
      {me.role === 'admin' && tab === 'gallery' && <AdminGallery />}
      {me.role === 'admin' && tab === 'manage' && <AdminManage />}
      {me.role === 'admin' && tab === 'audit' && <AdminAudit onBack={() => open('home')} />}
      {me.role === 'admin' && tab === 'bugs' && <AdminBugReports onBack={() => open('home')} />}
      {me.role === 'counselor' && tab === 'home' && <CounselorHome onGo={t => open(t)} />}
      {(me.role === 'admin' || me.role === 'counselor') && tab === 'archive' && <ArchiveScreen onAddStudent={() => open('register')} />}
      {(me.role === 'counselor' || me.role === 'admin') && tab === 'guidance' && <GuidanceScreen />}
      {tab === 'files' && me.role !== 'parent' && <StudentFileScreen key={focusStudent ?? 'all'} initialStudentId={focusStudent} />}
      {(me.role === 'admin' || me.role === 'counselor') && tab === 'register' && <RegistrationScreen onBack={() => open('home')} />}
      {tab === 'calendar' && <CalendarScreen />}
      {me.role === 'admin' && tab === 'transfer' && <TransferScreen onBack={() => open('home')} />}
      {tab === 'messages' && <MessagesScreen key={focusStudent ?? 'all'} focusStudentId={focusStudent} />}
      {tab === 'report' && <ReportScreen />}
      {tab === 'profile' && <ProfileScreen />}
      {tab === 'privacy' && <PrivacyScreen />}
      </Fragment>
      </ErrorBoundary>

      <nav className={'bottom-nav' + (nav.length >= 5 ? ' nav-5' : '')} aria-label="Ana menü">
        {nav.map(item => (
          <button key={item.tab} className={'nav-item ' + (tab === item.tab ? 'active' : '')} onClick={() => tapTab(item.tab)} aria-current={tab === item.tab ? 'page' : undefined}>
            <span className="nav-icon">{item.icon}{item.badge ? <span className="nav-badge">{item.badge > 99 ? '99+' : item.badge}</span> : null}</span>
            <span className="nav-label">{item.label}</span>
          </button>
        ))}
      </nav>
    </NavCtx.Provider>
  )
}

export default function App() {
  return (
    <StoreProvider>
      <ToastHost>
        <PrivacyProvider>
          <Shell />
        </PrivacyProvider>
      </ToastHost>
    </StoreProvider>
  )
}

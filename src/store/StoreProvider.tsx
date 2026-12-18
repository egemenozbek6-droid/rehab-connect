import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { teachersOf } from '../lib/access'
import { uid } from '../lib/crypto'
import { currentMonthKey, monthKeyOf } from '../lib/dates'
import { fetchLastLogins, idb, requestPersistence } from '../lib/idb'
import { supabase } from '../lib/supabase'
import type {
  Announcement,
  Appointment,
  AuditCategory,
  AuditEntry,
  DirectMessage,
  GuidanceNote,
  Media,
  Message,
  Prepared,
  RamReport,
  Session,
  Student,
  StudentForm,
  User,
} from '../types'
import { createAdminActions } from './adminActions'
import { createAuthActions } from './authActions'
import { StoreCtx } from './context'
import { HISTORY_DAYS, byDateAsc, byDateDesc, filterFor, mergeById, persistMedia } from './helpers'
import { createMessagingActions } from './messagingActions'
import { createStudentActions } from './studentActions'
import type { ActionContext, Store } from './types'

export function StoreProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)
  const [meId, setMeId] = useState<string | null>(null)
  const [users, setUsers] = useState<User[]>([])
  const [students, setStudents] = useState<Student[]>([])
  const [sessions, setSessions] = useState<Session[]>([])
  const [messages, setMessages] = useState<Message[]>([])
  const [media, setMedia] = useState<Media[]>([])
  const [announcements, setAnnouncements] = useState<Announcement[]>([])
  const [audit, setAudit] = useState<AuditEntry[]>([])
  const [lastLogins, setLastLogins] = useState<Record<string, string> | null>(null)
  // Hafif yenileme: her tablo için son görülen değişiklik zamanı
  const cursors = useRef<Record<string, string>>({})
  const deltaOff = useRef(false)
  const rpcOff = useRef(false)
  const historyLoaded = useRef(new Set<string>())
  const refreshing = useRef(false)
  const [guidanceAll, setGuidanceAll] = useState<GuidanceNote[]>([])
  const [appointmentsAll, setAppointmentsAll] = useState<Appointment[]>([])
  const [dmAll, setDmAll] = useState<DirectMessage[]>([])
  const [profilesAll, setProfilesAll] = useState<StudentForm[]>([])
  const [assessmentsAll, setAssessmentsAll] = useState<StudentForm[]>([])
  const [ramAll, setRamAll] = useState<RamReport[]>([])
  const [bootAttempt, setBootAttempt] = useState(0)
  const [bootError, setBootError] = useState<string | null>(null)
  const retryBoot = useCallback(() => { setBootError(null); setReady(false); setBootAttempt(n => n + 1) }, [])

  const me = useMemo(() => users.find(u => u.id === meId && !u.archived) ?? null, [users, meId])

  const latest = useRef({ me, users, students, sessions, messages })
  latest.current = { me, users, students, sessions, messages }

  const loadAll = useCallback(async () => {
    const u = await idb.getAll<User>('users')
    const session = await supabase.auth.getSession()
    const myRole = u.find(x => x.id === session.data.session?.user.id)?.role
    const opts = myRole === 'admin' || myRole === 'counselor' ? { since: new Date(Date.now() - HISTORY_DAYS * 86_400_000).toISOString() } : undefined
    historyLoaded.current.clear()
    const canSeeRam = myRole === 'admin' || myRole === 'counselor'
    const [st, se, ms, md, an, au, gd, ap, pf, asx, dm, rm] = await Promise.all([
      idb.getAll<Student>('students'),
      idb.getAll<Session>('sessions', opts),
      idb.getAll<Message>('messages', opts),
      idb.getAll<Media>('media', opts),
      idb.getAll<Announcement>('announcements'),
      idb.getAll<AuditEntry>('audit'),
      idb.getAll<GuidanceNote>('guidance'),
      idb.getAll<Appointment>('appointments', opts),
      idb.getAll<StudentForm>('profiles'),
      idb.getAll<StudentForm>('assessments'),
      idb.getAll<DirectMessage>('dm').catch(() => [] as DirectMessage[]), // tablo henüz kurulmadıysa uygulama bozulmasın
      canSeeRam ? idb.getAll<RamReport>('ram').catch(() => [] as RamReport[]) : Promise.resolve([] as RamReport[]), // 013 kurulmadıysa uygulama bozulmasın
    ])
    setUsers(u)
    setStudents(st)
    setSessions(se.sort(byDateDesc))
    setMessages(ms.sort(byDateAsc))
    setMedia(md.sort(byDateDesc))
    setAnnouncements(an.sort(byDateDesc))
    setAudit(au.sort((a, b) => b.at.localeCompare(a.at)))
    setGuidanceAll(gd.sort(byDateDesc))
    setAppointmentsAll(ap)
    setDmAll(dm)
    setProfilesAll(pf)
    setAssessmentsAll(asx)
    setRamAll(rm)
    const EPOCH = '1970-01-01T00:00:00.000Z'
    const newest = (rows: object[], key: 'updatedAt' | 'at') => rows.reduce<string>((m, r) => { const v = (r as Record<string, string | undefined>)[key]; return v && v > m ? v : m }, EPOCH)
    cursors.current = { sessions: newest(se, 'updatedAt'), messages: newest(ms, 'updatedAt'), media: newest(md, 'updatedAt'), announcements: newest(an, 'updatedAt'), guidance: newest(gd, 'updatedAt'), appointments: newest(ap, 'updatedAt'), audit: newest(au, 'at'), dm: newest(dm, 'updatedAt') }
    setLastLogins(await fetchLastLogins())
    return u
  }, [])

  // Sık yenileme (20 sn): yalnızca değişen satırlar gelir. Sütun yoksa eski (tam) yönteme döner.
  const refreshFast = useCallback(async () => {
    if (refreshing.current) return
    refreshing.current = true
    try {
      if (deltaOff.current) { await loadAll(); return }
      const c = cursors.current
      if (!rpcOff.current) {
        // Tercih edilen yol: tek istek (sunucuda changes_since kuruluysa)
        for (let round = 0; round < 5; round++) {
          const r = await idb.changesSince(c)
          if (!r) { rpcOff.current = true; break }
          const se = (r.sessions?.rows ?? []) as Session[]
          const ms = (r.messages?.rows ?? []) as Message[]
          const md = (r.media?.rows ?? []) as Media[]
          const an = (r.announcements?.rows ?? []) as Announcement[]
          const gd = (r.guidance?.rows ?? []) as GuidanceNote[]
          const ap = (r.appointments?.rows ?? []) as Appointment[]
          const au = (r.audit?.rows ?? []) as AuditEntry[]
          const dm = (r.dm?.rows ?? []) as DirectMessage[]
          if (se.length) setSessions(l => mergeById(l, se).sort(byDateDesc))
          if (ms.length) setMessages(l => mergeById(l, ms).sort(byDateAsc))
          if (md.length) setMedia(l => mergeById(l, md).sort(byDateDesc))
          if (an.length) setAnnouncements(l => mergeById(l, an).sort(byDateDesc))
          if (gd.length) setGuidanceAll(l => mergeById(l, gd).sort(byDateDesc))
          if (ap.length) setAppointmentsAll(l => mergeById(l, ap))
          if (dm.length) setDmAll(l => mergeById(l, dm).sort(byDateAsc))
          if (au.length) setAudit(l => mergeById(l, au).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 300))
          for (const [storeName, part] of Object.entries(r)) if (part) c[storeName] = part.cursor
          if (!Object.values(r).some(part => part?.more)) return
        }
        if (!rpcOff.current) return
      }
      const isAdmin = latest.current.me?.role === 'admin'
      const [se, ms, md, an, gd, ap, au, dm] = await Promise.all([
        idb.getChanged<Session>('sessions', c.sessions),
        idb.getChanged<Message>('messages', c.messages),
        idb.getChanged<Media>('media', c.media),
        idb.getChanged<Announcement>('announcements', c.announcements),
        idb.getChanged<GuidanceNote>('guidance', c.guidance),
        idb.getChanged<Appointment>('appointments', c.appointments),
        isAdmin ? idb.getChanged<AuditEntry>('audit', c.audit) : Promise.resolve([] as AuditEntry[]),
        idb.getChanged<DirectMessage>('dm', c.dm).catch(() => [] as DirectMessage[]),
      ])
      const stamp = (key: string, rows: object[], field: 'updatedAt' | 'at' = 'updatedAt') => {
        for (const r of rows) { const v = (r as Record<string, string | undefined>)[field]; if (v && v > (c[key] ?? '')) c[key] = v }
      }
      if (se.length) { stamp('sessions', se); setSessions(l => mergeById(l, se).sort(byDateDesc)) }
      if (ms.length) { stamp('messages', ms); setMessages(l => mergeById(l, ms).sort(byDateAsc)) }
      if (md.length) { stamp('media', md); setMedia(l => mergeById(l, md).sort(byDateDesc)) }
      if (an.length) { stamp('announcements', an); setAnnouncements(l => mergeById(l, an).sort(byDateDesc)) }
      if (gd.length) { stamp('guidance', gd); setGuidanceAll(l => mergeById(l, gd).sort(byDateDesc)) }
      if (ap.length) { stamp('appointments', ap); setAppointmentsAll(l => mergeById(l, ap)) }
      if (dm.length) { stamp('dm', dm); setDmAll(l => mergeById(l, dm).sort(byDateAsc)) }
      if (au.length) { stamp('audit', au, 'at'); setAudit(l => mergeById(l, au).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 300)) }
    } catch (error) {
      if (/updated_at|42703/i.test(error instanceof Error ? error.message : '')) deltaOff.current = true
    } finally {
      refreshing.current = false
    }
  }, [loadAll, bootAttempt])

  // Yönetici/rehber bir öğrenciyi açınca o öğrencinin 90 günden eski kayıtlarını da getirir.
  const loadStudentHistory = useCallback(async (studentId: string) => {
    const role = latest.current.me?.role
    if ((role !== 'admin' && role !== 'counselor') || historyLoaded.current.has(studentId)) return
    historyLoaded.current.add(studentId)
    try {
      const [se, ms, md, ap] = await Promise.all([
        idb.getByStudent<Session>('sessions', studentId),
        idb.getByStudent<Message>('messages', studentId),
        idb.getByStudent<Media>('media', studentId),
        idb.getByStudent<Appointment>('appointments', studentId),
      ])
      setSessions(l => mergeById(l, se).sort(byDateDesc))
      setMessages(l => mergeById(l, ms).sort(byDateAsc))
      setMedia(l => mergeById(l, md).sort(byDateDesc))
      setAppointmentsAll(l => mergeById(l, ap))
    } catch {
      historyLoaded.current.delete(studentId)
    }
  }, [])

  // Seyrek yenileme (5 dk): küçük ve nadir değişen tablolar
  const refreshSlow = useCallback(async () => {
    const role = latest.current.me?.role
    const [u, st, pf, asx, ll, rm] = await Promise.all([
      idb.getAll<User>('users'),
      idb.getAll<Student>('students'),
      idb.getAll<StudentForm>('profiles'),
      idb.getAll<StudentForm>('assessments'),
      fetchLastLogins(),
      role === 'admin' || role === 'counselor' ? idb.getAll<RamReport>('ram').catch(() => null) : Promise.resolve(null),
    ])
    setUsers(u)
    setStudents(st)
    setProfilesAll(pf)
    setAssessmentsAll(asx)
    if (rm) setRamAll(rm)
    setLastLogins(ll)
  }, [])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        void requestPersistence()
        const { data } = await supabase.auth.getSession()
        if (data.session) {
          const u = await loadAll()
          const id = data.session.user.id
          if (!cancelled && u.some(x => x.id === id && !x.archived)) setMeId(id)
          else await supabase.auth.signOut()
        }
      } catch (e) {
        // Oturum açıkken veri yüklenemedi (bağlantı): giriş ekranı değil, "tekrar dene" ekranı gösterilir
        if (!cancelled) setBootError(e instanceof Error && e.message ? e.message : 'Bağlantı kurulamadı.')
      } finally {
        if (!cancelled) setReady(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [loadAll])

  // Başkalarının yaptığı değişiklikleri (yeni mesaj, seans) görmek için düzenli yenileme.
  useEffect(() => {
    if (!meId) return
    let lastSlow = Date.now()
    const slowIfDue = (afterMs: number) => {
      if (Date.now() - lastSlow < afterMs) return
      lastSlow = Date.now()
      void refreshSlow().catch(() => undefined)
    }
    const tick = () => {
      if (document.visibilityState !== 'visible') return
      void refreshFast()
      slowIfDue(5 * 60_000)
    }
    const onFocus = () => { void refreshFast(); slowIfDue(2 * 60_000) }
    const timer = setInterval(tick, 20000)
    window.addEventListener('focus', onFocus)
    return () => { clearInterval(timer); window.removeEventListener('focus', onFocus) }
  }, [meId, refreshFast, refreshSlow])

  const log = useCallback(async (category: AuditCategory, action: string, detail: string, actor?: User | null) => {
    const who = actor ?? latest.current.me
    const entry: AuditEntry = {
      id: uid('log'),
      at: new Date().toISOString(),
      actorId: who?.id ?? 'system',
      actorName: who?.name ?? 'Sistem',
      actorRole: who?.role ?? 'system',
      category,
      action,
      detail,
    }
    await idb.put('audit', entry)
    setAudit(list => [entry, ...list])
  }, [])

  const requireMe = (): User => {
    const current = latest.current.me
    if (!current) throw new Error('Oturum açmanız gerekiyor.')
    return current
  }

  const storeMedia = (files: Prepared[], sender: User, studentId: string, extra: { sessionId?: string; messageId?: string }) =>
    persistMedia(files, sender, studentId, extra, setMedia)

  const visibleStudents = useMemo(() => {
    if (!me) return []
    if (me.role === 'admin') return students
    return students.filter(s => !s.archived && (me.role === 'counselor' || (me.role === 'teacher' ? teachersOf(s).includes(me.id) : s.parentId === me.id)))
  }, [me, students])
  const visibleSessions = useMemo(() => filterFor(me, students, sessions), [me, students, sessions])
  const visibleMessages = useMemo(() => filterFor(me, students, messages), [me, students, messages])
  const visibleGuidance = useMemo(() => {
    if (!me) return []
    if (me.role === 'admin') return guidanceAll
    const allowed = new Set(visibleStudents.map(s => s.id))
    const owned = new Map(visibleStudents.map(s => [s.id, s]))
    return guidanceAll.filter(g => {
      if (g.archived || !allowed.has(g.studentId)) return false
      if (me.role === 'counselor') return true
      if (me.role === 'teacher') return g.sharedWithTeachers && teachersOf(owned.get(g.studentId) as Student).includes(me.id)
      return g.sharedWithParent
    })
  }, [me, guidanceAll, visibleStudents])
  const visibleAppointments = useMemo(() => {
    if (!me) return []
    if (me.role === 'admin') return appointmentsAll.filter(a => !a.archived)
    const ids = new Set(visibleStudents.map(s => s.id))
    return appointmentsAll.filter(a => !a.archived && ids.has(a.studentId) && (me.role !== 'teacher' || a.teacherId === me.id))
  }, [me, appointmentsAll, visibleStudents])
  // Genel bilgi: öğretmen yalnızca kendi öğrencilerinin formunu görür, veli görmez. Ön değerlendirme: yalnızca müdür ve rehber.
  const visibleProfiles = useMemo(() => {
    if (!me || me.role === 'parent') return []
    if (me.role === 'admin') return profilesAll
    const ids = new Set(visibleStudents.map(s => s.id))
    return profilesAll.filter(p => ids.has(p.studentId))
  }, [me, profilesAll, visibleStudents])
  const visibleAssessments = useMemo(() => (me && (me.role === 'admin' || me.role === 'counselor') ? assessmentsAll : []), [me, assessmentsAll])
  const visibleRam = useMemo(() => (me && (me.role === 'admin' || me.role === 'counselor') ? ramAll : []), [me, ramAll])
  const visibleMedia = useMemo(() => filterFor(me, students, media), [me, students, media])

  const actionCtx: ActionContext = {
    users,
    students,
    visibleStudents,
    sessions,
    messages,
    media,
    guidanceAll,
    appointmentsAll,
    dmAll,
    latest,
    loadAll,
    setMeId,
    setUsers,
    setStudents,
    setSessions,
    setMessages,
    setMedia,
    setAnnouncements,
    setGuidanceAll,
    setAppointmentsAll,
    setDmAll,
    setProfilesAll,
    setAssessmentsAll,
    setRamAll,
    log,
    requireMe,
    storeMedia,
  }

  const store: Store = {
    ready,
    bootError,
    retryBoot,
    me,
    users: me?.role === 'admin' || me?.role === 'counselor' || me?.role === 'teacher' ? users : [],
    students: visibleStudents,
    sessions: visibleSessions,
    messages: visibleMessages,
    media: visibleMedia,
    announcements,
    audit: me?.role === 'admin' ? audit : [],
    lastLogins: me?.role === 'admin' ? lastLogins : null,
    loadStudentHistory,
    reloadAll: async () => { await loadAll() },
    directMessages: dmAll.filter(m => m.senderId === me?.id || m.recipientId === me?.id),
    directUnread: dmAll.filter(m => m.recipientId === me?.id && !m.readAt).length,
    guidance: visibleGuidance,
    appointments: visibleAppointments,
    profiles: visibleProfiles,
    assessments: visibleAssessments,
    ramReports: visibleRam,
    userById: id => users.find(u => u.id === id),
    studentById: id => visibleStudents.find(s => s.id === id),
    // Öğretmen bazlı aylık seans sayımı (çift branşlı öğrencilerde her öğretmen kendi 8 seans kotasını kullanır)
    monthlyCount: (studentId, teacherId) =>
      sessions.filter(
        s =>
          s.studentId === studentId &&
          !s.archived &&
          (!teacherId || s.teacherId === teacherId) &&
          monthKeyOf(s.createdAt) === currentMonthKey(),
      ).length,
    unreadCount: (studentId, channel) => {
      if (!me) return 0
      return visibleMessages.filter(m => {
        if (studentId && m.studentId !== studentId) return false
        if (channel && (m.channel === 'staff') !== (channel === 'staff')) return false
        return m.senderId !== me.id && !m.readBy.includes(me.id)
      }).length
    },
    ...createAuthActions(actionCtx),
    ...createStudentActions(actionCtx),
    ...createMessagingActions(actionCtx),
    ...createAdminActions(actionCtx),
  }

  return <StoreCtx.Provider value={store}>{children}</StoreCtx.Provider>
}

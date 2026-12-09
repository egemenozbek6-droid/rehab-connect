import { convTeacherOf, isLimited, staffPeerOf, teachersOf } from './lib/access'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { hashPassword, uid } from './lib/crypto'
import { MAX_MODULES_PER_SESSION, MONTHLY_SESSION_LIMIT, currentMonthKey, monthKeyOf } from './lib/dates'
import { fetchLastLogins, idb, requestPersistence } from './lib/idb'
import { supabase } from './lib/supabase'
import { toLoginEmail } from './lib/phoneLogin'
import { ymd } from './lib/dates'
import type { Announcement, Appointment, DirectMessage, ApptStatus, AuditCategory, AuditEntry, BlobRecord, GuidanceKind, GuidanceNote, Media, Message, ModulePick, Prepared, Role, Session, Student, StudentForm, User } from './types'


export type SessionInput = {
  studentId: string
  modules: ModulePick[]
  progress: number
  homework: string
  developmentNote: string
  lessonNote: string
  files: Prepared[]
}
export type UserInput = { id?: string; role: Role; name: string; email: string; phone?: string; title?: string; password?: string }
export type StudentInput = { id?: string; name: string; age: number; parentId: string; teacherId: string; teacherIds?: string[]; kind?: 'official' | 'private' }
export type ArchiveKind = 'user' | 'student' | 'session' | 'media' | 'message' | 'guidance'
export type GuidanceInput = { studentId: string; kind: GuidanceKind; note: string; followUpDate?: string; sharedWithParent: boolean; sharedWithTeachers: boolean }
export type RosterRow = { studentName: string; age: number; parentName: string; parentEmail: string; parentPhone?: string; teacherEmail: string; secondTeacherEmail?: string; kind?: 'official' | 'private' }
export type RosterResult = { students: number; parents: number; skipped: number; errors: string[]; credentials: { parent: string; email: string; password: string }[] }

type Store = {
  ready: boolean
  me: User | null
  users: User[]
  students: Student[]
  sessions: Session[]
  messages: Message[]
  media: Media[]
  announcements: Announcement[]
  audit: AuditEntry[]
  lastLogins: Record<string, string> | null
  loadStudentHistory: (studentId: string) => Promise<void>
  reloadAll: () => Promise<void>
  directMessages: DirectMessage[]
  directUnread: number
  sendDirect: (recipientId: string, text: string) => Promise<void>
  markDirectRead: (partnerId: string) => Promise<void>
  userById: (id: string) => User | undefined
  studentById: (id: string) => Student | undefined
  monthlyCount: (studentId: string, teacherId?: string) => number
  unreadCount: (studentId?: string, channel?: 'parent' | 'staff') => number
  login: (email: string, password: string) => Promise<void>
  logout: () => Promise<void>
  addSession: (input: SessionInput) => Promise<Session>
  setHomeworkStatus: (sessionId: string, status: 'done' | 'not_done') => Promise<void>
  sendMessage: (input: { studentId: string; text: string; files: Prepared[]; toTeacherId?: string; channel?: 'staff'; staffTeacherId?: string }) => Promise<void>
  markThreadRead: (studentId: string, channel?: 'parent' | 'staff') => Promise<void>
  announce: (text: string) => Promise<void>
  saveUser: (input: UserInput) => Promise<void>
  changeEmail: (userId: string, email: string) => Promise<void>
  saveStudent: (input: StudentInput) => Promise<void>
  setArchived: (kind: ArchiveKind, id: string, archived: boolean) => Promise<void>
  guidance: GuidanceNote[]
  addGuidance: (input: GuidanceInput) => Promise<void>
  completeGuidance: (id: string) => Promise<void>
  importRoster: (rows: RosterRow[]) => Promise<RosterResult>
  appointments: Appointment[]
  addAppointment: (input: { studentId: string; teacherId: string; date: string; time: string; repeatWeeks?: number }) => Promise<void>
  setApptStatus: (id: string, status: ApptStatus) => Promise<void>
  transferTeacher: (fromId: string, toId: string, studentIds?: string[]) => Promise<{ students: number; appointments: number }>
  profiles: StudentForm[]
  assessments: StudentForm[]
  saveProfile: (studentId: string, fields: Record<string, string>) => Promise<void>
  saveAssessment: (studentId: string, fields: Record<string, string>) => Promise<void>
  changePassword: (current: string, next: string) => Promise<void>
  adminSetPassword: (userId: string, password: string) => Promise<void>
  resetDemo: () => Promise<void>
}

const Ctx = createContext<Store | null>(null)

export function useStore(): Store {
  const store = useContext(Ctx)
  if (!store) throw new Error('StoreProvider eksik')
  return store
}

const byDateAsc = <T extends { createdAt: string }>(a: T, b: T) => a.createdAt.localeCompare(b.createdAt)
const byDateDesc = <T extends { createdAt: string }>(a: T, b: T) => b.createdAt.localeCompare(a.createdAt)

/** Değişen satırları mevcut listeye id'ye göre ekler/günceller. */
function mergeById<T extends { id: string }>(list: T[], changed: T[]): T[] {
  const map = new Map(list.map(x => [x.id, x]))
  for (const c of changed) map.set(c.id, c)
  return [...map.values()]
}

const HISTORY_DAYS = 90 // yönetici/rehber girişte yalnızca bu kadar gün geriye yükler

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

  const me = useMemo(() => users.find(u => u.id === meId && !u.archived) ?? null, [users, meId])

  const latest = useRef({ me, users, students, sessions, messages })
  latest.current = { me, users, students, sessions, messages }

  const loadAll = useCallback(async () => {
    const u = await idb.getAll<User>('users')
    const session = await supabase.auth.getSession()
    const myRole = u.find(x => x.id === session.data.session?.user.id)?.role
    const opts = myRole === 'admin' || myRole === 'counselor' ? { since: new Date(Date.now() - HISTORY_DAYS * 86_400_000).toISOString() } : undefined
    historyLoaded.current.clear()
    const [st, se, ms, md, an, au, gd, ap, pf, asx, dm] = await Promise.all([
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
          for (const [store, part] of Object.entries(r)) if (part) c[store] = part.cursor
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
  }, [loadAll])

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
    const [u, st, pf, asx, ll] = await Promise.all([
      idb.getAll<User>('users'),
      idb.getAll<Student>('students'),
      idb.getAll<StudentForm>('profiles'),
      idb.getAll<StudentForm>('assessments'),
      fetchLastLogins(),
    ])
    setUsers(u)
    setStudents(st)
    setProfilesAll(pf)
    setAssessmentsAll(asx)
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

  const canAccessStudent = (user: User, student: Student | undefined): student is Student => {
    if (!student) return false
    if (user.role === 'admin') return true
    if (student.archived) return false
    if (user.role === 'counselor') return true
    return user.role === 'teacher' ? teachersOf(student).includes(user.id) : student.parentId === user.id
  }

  const storeMedia = async (files: Prepared[], sender: User, studentId: string, extra: { sessionId?: string; messageId?: string }): Promise<Media[]> => {
    const written: string[] = []
    const created: Media[] = []
    try {
      for (const file of files) {
        const id = uid('md')
        await idb.put<BlobRecord>('blobs', { id, blob: file.blob, studentId })
        written.push(id)
        if (file.thumb) {
          await idb.put<BlobRecord>('blobs', { id: id + ':t', blob: file.thumb, studentId })
          written.push(id + ':t')
        }
        const record: Media = {
          id,
          studentId,
          senderId: sender.id,
          senderName: sender.name,
          kind: file.kind,
          name: file.name,
          mime: file.mime,
          size: file.size,
          width: file.width,
          height: file.height,
          duration: file.duration,
          hasThumb: !!file.thumb,
          caption: '',
          createdAt: new Date().toISOString(),
          ...extra,
        }
        await idb.put('media', record)
        written.push('media:' + id)
        created.push(record)
      }
    } catch (error) {
      for (const key of written) {
        if (key.startsWith('media:')) await idb.remove('media', key.slice(6)).catch(() => undefined)
        else await idb.remove('blobs', key).catch(() => undefined)
      }
      const detail = error instanceof Error ? error.message : ''
      throw new Error(`Dosyalar kaydedilemedi. Cihazın depolama alanı dolmuş olabilir. ${detail}`.trim())
    }
    setMedia(list => [...created.slice().reverse(), ...list])
    return created
  }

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
  const visibleMedia = useMemo(() => filterFor(me, students, media), [me, students, media])

  const store: Store = {
    ready,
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
    sendDirect: async (recipientId, text) => {
      const user = requireMe()
      if (!['admin', 'teacher', 'counselor'].includes(user.role)) throw new Error('Bu özellik yalnızca personel içindir.')
      const body = text.trim()
      if (!body) throw new Error('Mesaj boş olamaz.')
      if (body.length > 4000) throw new Error('Mesaj çok uzun.')
      const to = users.find(u => u.id === recipientId && !u.archived && ['admin', 'teacher', 'counselor'].includes(u.role))
      if (!to || to.id === user.id) throw new Error('Alıcı geçersiz.')
      const msg: DirectMessage = { id: uid('dm'), senderId: user.id, recipientId, senderName: user.name, text: body, createdAt: new Date().toISOString() }
      await idb.put('dm', msg)
      setDmAll(l => [...l, msg])
    },
    markDirectRead: async partnerId => {
      const user = requireMe()
      const unread = dmAll.filter(m => m.senderId === partnerId && m.recipientId === user.id && !m.readAt)
      if (!unread.length) return
      const now = new Date().toISOString()
      const updated = unread.map(m => ({ ...m, readAt: now }))
      for (const m of updated) await idb.put('dm', m)
      setDmAll(l => l.map(m => updated.find(u => u.id === m.id) ?? m))
    },
    guidance: visibleGuidance,
    appointments: visibleAppointments,
    profiles: visibleProfiles,
    assessments: visibleAssessments,
    userById: id => {
      const found = users.find(u => u.id === id)
      return found && me?.role !== 'admin' ? { ...found, passwordHash: '' } : found
    },
    studentById: id => visibleStudents.find(s => s.id === id),

    // Öğretmen bazlı aylık seans sayımı (çift branşlı öğrencilerde her öğretmen kendi 8 seans kotasını kullanır)
    monthlyCount: (studentId, teacherId) =>
      sessions.filter(
        s =>
          s.studentId === studentId &&
          !s.archived &&
          (!teacherId || s.teacherId === teacherId) &&
          monthKeyOf(s.createdAt) === currentMonthKey()
      ).length,

    unreadCount: (studentId, channel) => {
      if (!me) return 0
      return visibleMessages.filter(m => {
        if (studentId && m.studentId !== studentId) return false
        if (channel && (m.channel === 'staff') !== (channel === 'staff')) return false
        return m.senderId !== me.id && !m.readBy.includes(me.id)
      }).length
    },

    addAppointment: async ({ studentId, teacherId, date, time, repeatWeeks }) => {
      const user = requireMe()
      if (user.role !== 'admin' && user.role !== 'teacher') throw new Error('Randevu ekleme yetkiniz yok.')
      const student = visibleStudents.find(s => s.id === studentId)
      if (!student) throw new Error('Öğrenci bulunamadı.')
      const tid = user.role === 'teacher' ? user.id : teacherId
      if (!teachersOf(student).includes(tid)) throw new Error('Bu öğretmen öğrenciye atanmış değil.')
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) throw new Error('Tarih ve saat geçersiz.')
      const weeks = Math.min(Math.max(Math.round(repeatWeeks ?? 1), 1), 12)
      const created: Appointment[] = []
      for (let k = 0; k < weeks; k++) {
        const d = new Date(`${date}T12:00:00`)
        d.setDate(d.getDate() + 7 * k)
        created.push({ id: uid('ap'), studentId, teacherId: tid, date: ymd(d), time, status: 'planned', createdAt: new Date().toISOString() })
      }
      for (const a of created) await idb.put('appointments', a)
      setAppointmentsAll(list => [...list, ...created])
      await log('seans', 'Randevu planlandı', `${student.name} · ${date} ${time}${weeks > 1 ? ` (${weeks} hafta)` : ''}`)
    },

    setApptStatus: async (id, status) => {
      const user = requireMe()
      const ap = appointmentsAll.find(a => a.id === id)
      if (!ap || !(user.role === 'admin' || (user.role === 'teacher' && ap.teacherId === user.id))) throw new Error('Bu işlem için yetkiniz yok.')
      const updated: Appointment = { ...ap, status }
      await idb.put('appointments', updated)
      setAppointmentsAll(list => list.map(a => (a.id === id ? updated : a)))
      const student = students.find(s => s.id === ap.studentId)
      const names = { planned: 'planlı', attended: 'geldi', absent: 'gelmedi', excused: 'mazeretli', cancelled: 'iptal' }
      await log('seans', `Randevu: ${names[status]}`, `${student?.name ?? ''} · ${ap.date} ${ap.time}`)
      if (status === 'absent' && student && ap.status !== 'absent') {
        // Devamsızlık bilgisi veli konuşmasına düşer; öğretmen, yönetici ve rehber de görür.
        const note: Message = { id: uid('m'), studentId: student.id, senderId: user.id, senderName: user.name, senderRole: user.role, text: `📅 ${ap.date} ${ap.time} randevusuna gelinmedi.`, createdAt: new Date().toISOString(), readBy: [user.id], mediaIds: [] }
        await idb.put('messages', note)
        setMessages(list => [...list, note])
      }
    },

    transferTeacher: async (fromId, toId, studentIds) => {
      const user = requireMe()
      if (user.role !== 'admin') throw new Error('Sadece yönetici öğretmen devri yapabilir.')
      const from = users.find(u => u.id === fromId && u.role === 'teacher')
      const to = users.find(u => u.id === toId && u.role === 'teacher' && !u.archived)
      if (!from || !to || fromId === toId) throw new Error('Devir için iki farklı öğretmen seçin.')
      const selected = studentIds && studentIds.length > 0 ? new Set(studentIds) : null
      const moved: Student[] = []
      for (const s of students.filter(x => !x.archived && teachersOf(x).includes(fromId))) {
        if (selected && !selected.has(s.id)) continue
        const all = teachersOf(s).map(id => (id === fromId ? toId : id)).filter((id, i, a) => a.indexOf(id) === i)
        moved.push({ ...s, teacherId: all[0], teacherIds: all.slice(1) })
      }
      if (moved.length === 0) throw new Error('Aktarılacak öğrenci seçilmedi.')
      const today = ymd(new Date())
      const appts = appointmentsAll.filter(a => a.teacherId === fromId && a.status === 'planned' && a.date >= today && moved.some(m => m.id === a.studentId)).map(a => ({ ...a, teacherId: toId }))
      for (const m of moved) await idb.put('students', m)
      for (const a of appts) await idb.put('appointments', a)
      setStudents(list => list.map(s => moved.find(m => m.id === s.id) ?? s))
      setAppointmentsAll(list => list.map(a => appts.find(x => x.id === a.id) ?? a))
      await log('yonetim', 'Öğretmen devri', `${from.name} → ${to.name}: ${moved.length} öğrenci, ${appts.length} randevu`)
      return { students: moved.length, appointments: appts.length }
    },

    saveProfile: async (studentId, fields) => {
      const user = requireMe()
      if (user.role !== 'admin' && user.role !== 'counselor') throw new Error('Bu formu yalnızca müdür ve rehberlik düzenleyebilir.')
      const student = students.find(s => s.id === studentId)
      if (!student) throw new Error('Öğrenci bulunamadı.')
      const record: StudentForm = { id: studentId, studentId, fields, updatedAt: new Date().toISOString(), updatedBy: user.name }
      await idb.put('profiles', record)
      setProfilesAll(list => [...list.filter(p => p.id !== studentId), record])
      await log('rehberlik', 'Genel bilgi formu güncellendi', student.name)
    },

    saveAssessment: async (studentId, fields) => {
      const user = requireMe()
      if (user.role !== 'admin' && user.role !== 'counselor') throw new Error('Ön değerlendirmeyi yalnızca müdür ve rehberlik düzenleyebilir.')
      const student = students.find(s => s.id === studentId)
      if (!student) throw new Error('Öğrenci bulunamadı.')
      const record: StudentForm = { id: studentId, studentId, fields, updatedAt: new Date().toISOString(), updatedBy: user.name }
      await idb.put('assessments', record)
      setAssessmentsAll(list => [...list.filter(a => a.id !== studentId), record])
      await log('rehberlik', 'Ön değerlendirme kaydedildi', student.name)
    },

    login: async (email, password) => {
      const { data, error } = await supabase.auth.signInWithPassword({ email: toLoginEmail(email), password })
      if (error || !data.user) throw new Error('E-posta veya şifre hatalı.')
      const all = await loadAll()
      const user = all.find(u => u.id === data.user.id && !u.archived)
      if (!user) {
        await supabase.auth.signOut()
        throw new Error('Hesabınız henüz kurumda tanımlanmamış. Lütfen yöneticiyle görüşün.')
      }
      setMeId(user.id)
      await log('giris', 'Giriş yapıldı', user.email, user)
    },

    logout: async () => {
      const current = latest.current.me
      if (current) await log('giris', 'Çıkış yapıldı', current.email, current).catch(() => undefined)
      await supabase.auth.signOut()
      setMeId(null)
      window.location.reload() // bellekteki tüm veriyi temizler
    },

    addSession: async input => {
      const user = requireMe()
      const { students: allStudents, sessions: allSessions } = latest.current
      const student = allStudents.find(s => s.id === input.studentId)
      if (user.role !== 'teacher' || !canAccessStudent(user, student)) throw new Error('Bu öğrenci için seans girme yetkiniz yok.')
      if (input.modules.length === 0) throw new Error('En az bir modül seçin.')
      if (input.modules.length > MAX_MODULES_PER_SESSION) throw new Error(`Bir seansta en fazla ${MAX_MODULES_PER_SESSION} modül seçebilirsiniz.`)
      const used = allSessions.filter(
        s => s.studentId === student.id && s.teacherId === user.id && !s.archived && monthKeyOf(s.createdAt) === currentMonthKey()
      ).length
      if (isLimited(student) && used >= MONTHLY_SESSION_LIMIT) throw new Error(`${student.name} bu ay sizin branşınızda ${MONTHLY_SESSION_LIMIT} seans sınırına ulaştı.`)

      const sessionId = uid('se')
      const messageId = uid('m')
      const files = await storeMedia(input.files, user, student.id, { sessionId, messageId })
      const now = new Date().toISOString()
      const session: Session = {
        id: sessionId,
        studentId: student.id,
        teacherId: user.id,
        modules: input.modules,
        progress: Math.max(0, Math.min(100, Math.round(input.progress))),
        homework: input.homework.trim(),
        developmentNote: input.developmentNote.trim(),
        lessonNote: input.lessonNote.trim(),
        createdAt: now,
      }
      const notice: Message = {
        id: messageId,
        studentId: student.id,
        senderId: user.id,
        senderName: user.name,
        senderRole: 'teacher',
        text: '',
        createdAt: now,
        readBy: [user.id],
        mediaIds: files.map(f => f.id),
        sessionId,
      }
      await idb.put('sessions', session)
      await idb.put('messages', notice)
      setSessions(list => [session, ...list])
      setMessages(list => [...list, notice])
      await log('seans', 'Seans kaydedildi', `${student.name} · ${input.modules.map(m => m.name).join(', ')}`)
      if (files.length) await log('medya', 'Medya veliye gönderildi', `${student.name} · ${files.length} dosya (${files.map(f => f.name).join(', ').slice(0, 80)})`)
      return session
    },

    setHomeworkStatus: async (sessionId, status) => {
      const user = requireMe()
      const { students: allStudents, sessions: allSessions } = latest.current
      const session = allSessions.find(s => s.id === sessionId)
      const student = allStudents.find(s => s.id === session?.studentId)
      if (!session || user.role !== 'parent' || student?.parentId !== user.id) throw new Error('Bu işlem için yetkiniz yok.')
      const changed = session.homeworkStatus !== status
      const updated: Session = { ...session, homeworkStatus: status }
      await idb.put('sessions', updated)
      setSessions(list => list.map(s => (s.id === sessionId ? updated : s)))
      if (changed) {
        // Veli bildirimi: konuşmaya otomatik mesaj düşer; ilgili öğretmen, yönetici ve rehber okunmamış olarak görür.
        const note: Message = {
          id: uid('m'),
          studentId: student.id,
          senderId: user.id,
          senderName: user.name,
          senderRole: 'parent',
          text: `${status === 'done' ? '✅ Ev çalışması yapıldı' : '⏳ Ev çalışması yapılamadı'}: ${session.homework.slice(0, 120)}`,
          createdAt: new Date().toISOString(),
          readBy: [user.id],
          mediaIds: [],
        }
        await idb.put('messages', note)
        setMessages(list => [...list, note])
      }
      await log('seans', status === 'done' ? 'Ev çalışması yapıldı' : 'Ev çalışması yapılamadı', student.name)
    },

    sendMessage: async ({ studentId, text, files, channel, staffTeacherId, toTeacherId }) => {
      const user = requireMe()
      // staff: öğretmen↔müdür veya veli↔müdür (staffTeacherId boş)
      if (channel === 'staff' && user.role !== 'admin' && user.role !== 'teacher' && user.role !== 'parent') {
        throw new Error('Bu yazışmaya erişim yetkiniz yok.')
      }
      const student = latest.current.students.find(s => s.id === studentId)
      if (!canAccessStudent(user, student)) throw new Error('Bu konuşmaya erişim yetkiniz yok.')
      const body = text.trim()
      if (!body && files.length === 0) throw new Error('Mesaj veya dosya ekleyin.')

      let toTeacher: string | undefined
      if (channel !== 'staff') {
        if (user.role === 'teacher') toTeacher = user.id
        else if (user.role === 'parent') {
          const ts = teachersOf(student)
          toTeacher = toTeacherId ?? (ts.length === 1 ? ts[0] : undefined)
          if (!toTeacher || !ts.includes(toTeacher)) throw new Error('Mesajın gideceği öğretmeni seçin.')
        }
      }

      // staff kanalı:
      //  - veli → peer undefined (müdür kanalı)
      //  - öğretmen → peer = kendi id
      //  - müdür → peer = seçilen öğretmen (öğretmen kanalı) veya undefined (veli kanalı)
      let peer: string | undefined
      if (channel === 'staff') {
        if (user.role === 'parent') {
          peer = undefined
        } else if (user.role === 'teacher') {
          peer = user.id
        } else {
          // admin: staffTeacherId verilmişse öğretmen kanalı, yoksa veli↔müdür
          peer = staffTeacherId
          if (peer && !teachersOf(student).includes(peer)) {
            throw new Error('Özel yazışma için bu öğrencinin öğretmenlerinden birini seçin.')
          }
        }
      }

      const messageId = uid('m')
      const stored = await storeMedia(files, user, studentId, { messageId })
      const message: Message = {
        id: messageId,
        studentId,
        senderId: user.id,
        senderName: user.name,
        senderRole: user.role,
        text: body,
        toTeacherId: toTeacher,
        createdAt: new Date().toISOString(),
        readBy: [user.id],
        mediaIds: stored.map(m => m.id),
        channel,
        staffTeacherId: peer,
      }
      await idb.put('messages', message)
      setMessages(list => [...list, message])
      if (body) await log('mesaj', channel === 'staff' ? 'Özel mesaj gönderildi' : 'Mesaj gönderildi', `${student.name} · ${body.slice(0, 80)}`)
      if (stored.length) await log('medya', 'Medya gönderildi', `${student.name} · ${stored.length} dosya (${stored.map(f => f.name).join(', ').slice(0, 80)})`)
    },

    markThreadRead: async (studentId, channel) => {
      const user = latest.current.me
      if (!user) return
      const pending = filterFor(user, latest.current.students, latest.current.messages).filter(m => {
        if (m.studentId !== studentId || m.readBy.includes(user.id)) return false
        if (channel) return (m.channel === 'staff') === (channel === 'staff')
        return true
      })
      if (pending.length === 0) return
      const updated = pending.map(m => ({ ...m, readBy: [...m.readBy, user.id] }))
      for (const m of updated) await idb.put('messages', m)
      const ids = new Set(updated.map(m => m.id))
      setMessages(list => list.map(m => (ids.has(m.id) ? (updated.find(u => u.id === m.id) as Message) : m)))
    },

    announce: async text => {
      const user = requireMe()
      if (user.role !== 'admin') throw new Error('Duyuru yalnızca yönetici tarafından gönderilebilir.')
      if (!text.trim()) throw new Error('Duyuru metni boş olamaz.')
      const item: Announcement = { id: uid('an'), text: text.trim(), authorName: user.name, createdAt: new Date().toISOString() }
      await idb.put('announcements', item)
      setAnnouncements(list => [item, ...list])
      await log('mesaj', 'Duyuru yayınlandı', item.text.slice(0, 100))
    },

    saveUser: async input => {
      const user = requireMe()
      if (user.role !== 'admin') throw new Error('Bu işlem için yönetici yetkisi gerekir.')
      const name = input.name.trim()
      const email = input.email.trim().toLowerCase()
      if (!name) throw new Error('Ad soyad gerekli.')
      if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('Geçerli bir e-posta girin.')
      if (users.some(u => u.email.toLowerCase() === email && u.id !== input.id)) throw new Error('Bu e-posta başka bir hesapta kullanılıyor.')
      const existing = input.id ? users.find(u => u.id === input.id) : undefined
      const roleNameTr = { teacher: 'öğretmen', parent: 'veli', counselor: 'rehber', admin: 'yönetici' }[input.role]
      const record: User = {
        id: existing?.id ?? uid('u'),
        role: existing?.role ?? input.role,
        name,
        email: existing ? existing.email : email,
        phone: input.phone?.trim() || undefined,
        title: input.role === 'teacher' || input.role === 'counselor' ? input.title?.trim() || undefined : undefined,
        passwordHash: existing?.passwordHash ?? '',
        archived: existing?.archived,
      }
      await idb.put('users', record)
      setUsers(list => (existing ? list.map(u => (u.id === record.id ? { ...record, email: u.email } : u)) : [...list, record]))
      await log('yonetim', existing ? 'Kullanıcı güncellendi' : 'Kullanıcı eklendi', `${record.name} (${roleNameTr})`)
    },

    changeEmail: async (userId, email) => {
      const user = requireMe()
      if (user.role !== 'admin') throw new Error('E-posta değiştirme yalnızca müdür içindir.')
      const next = email.trim().toLowerCase()
      if (!/^\S+@\S+\.\S+$/.test(next)) throw new Error('Geçerli bir e-posta girin.')
      if (users.some(u => u.email.toLowerCase() === next && u.id !== userId)) throw new Error('Bu e-posta başka bir hesapta kullanılıyor.')
      const { data, error } = await supabase.functions.invoke('create-account', { body: { action: 'changeEmail', userId, email: next } })
      if (error) {
        let message = 'E-posta değiştirilemedi. Bağlantıyı kontrol edin.'
        try { const j = await (error as { context?: Response }).context?.json(); if (j?.error) message = j.error } catch { /* varsayılan */ }
        throw new Error(message)
      }
      if (data?.error) throw new Error(data.error)
      setUsers(list => list.map(u => (u.id === userId ? { ...u, email: next } : u)))
    },

    saveStudent: async input => {
      const user = requireMe()
      if (user.role !== 'admin') throw new Error('Bu işlem için yönetici yetkisi gerekir.')
      const name = input.name.trim()
      if (!name) throw new Error('Öğrenci adı gerekli.')
      if (!Number.isFinite(input.age) || input.age < 0 || input.age > 30) throw new Error('Geçerli bir yaş girin.')
      if (users.find(u => u.id === input.parentId)?.role !== 'parent') throw new Error('Bir veli seçin.')
      if (users.find(u => u.id === input.teacherId)?.role !== 'teacher') throw new Error('Bir öğretmen seçin.')
      const existing = input.id ? students.find(s => s.id === input.id) : undefined
      const record: Student = { id: existing?.id ?? uid('s'), name, age: Math.round(input.age), parentId: input.parentId, teacherId: input.teacherId, kind: input.kind ?? existing?.kind ?? 'official', teacherIds: (input.teacherIds ?? []).filter(id => id !== input.teacherId && users.find(u => u.id === id)?.role === 'teacher'), archived: existing?.archived }
      await idb.put('students', record)
      setStudents(list => (existing ? list.map(s => (s.id === record.id ? record : s)) : [...list, record]))
      await log('yonetim', existing ? 'Öğrenci güncellendi' : 'Öğrenci eklendi', record.name)
    },

    setArchived: async (kind, id, archived) => {
      const user = requireMe()
      if (user.role !== 'admin') throw new Error('Bu işlem için yönetici yetkisi gerekir.')
      if (kind === 'user' && archived && users.find(u => u.id === id)?.role === 'admin' && users.filter(u => u.role === 'admin' && !u.archived).length <= 1) throw new Error('Son yönetici hesabı arşivlenemez.')
      if (kind === 'user' && id === user.id) throw new Error('Kendi hesabınızı arşivleyemezsiniz.')
      const flag = <T extends { id: string; archived?: boolean }>(list: T[]) => list.map(x => (x.id === id ? { ...x, archived } : x))
      const apply = async <T extends { id: string; archived?: boolean }>(storeName: 'users' | 'students' | 'sessions' | 'messages' | 'media' | 'guidance', list: T[], set: (fn: (l: T[]) => T[]) => void) => {
        const target = list.find(x => x.id === id)
        if (!target) return
        await idb.put(storeName, { ...target, archived })
        set(flag)
      }
      const verb = archived ? 'arşivlendi' : 'geri alındı'
      if (kind === 'user') await apply('users', users, setUsers)
      if (kind === 'student') await apply('students', students, setStudents)
      if (kind === 'session') await apply('sessions', sessions, setSessions)
      if (kind === 'message') await apply('messages', messages, setMessages)
      if (kind === 'media') await apply('media', media, setMedia)
      if (kind === 'guidance') await apply('guidance', guidanceAll, setGuidanceAll)
      const label = { user: 'Kullanıcı', student: 'Öğrenci', session: 'Seans', media: 'Medya', message: 'Mesaj', guidance: 'Rehberlik kaydı' }[kind]
      await log('yonetim', `${label} ${verb}`, id)
    },

    addGuidance: async input => {
      const user = requireMe()
      if (user.role !== 'counselor' && user.role !== 'admin') throw new Error('Rehberlik kaydı yalnızca rehber veya yönetici tarafından girilebilir.')
      const student = latest.current.students.find(s => s.id === input.studentId)
      if (!canAccessStudent(user, student)) throw new Error('Öğrenci bulunamadı.')
      const note = input.note.trim()
      if (!note) throw new Error('Not boş olamaz.')
      const record: GuidanceNote = {
        id: uid('gd'),
        studentId: student.id,
        authorId: user.id,
        authorName: user.name,
        kind: input.kind,
        note,
        followUpDate: input.followUpDate || undefined,
        followUpDone: input.followUpDate ? false : undefined,
        sharedWithParent: input.sharedWithParent,
        sharedWithTeachers: input.sharedWithTeachers,
        createdAt: new Date().toISOString(),
      }
      await idb.put('guidance', record)
      setGuidanceAll(list => [record, ...list])
      await log('rehberlik', 'Rehberlik kaydı eklendi', `${student.name} · ${note.slice(0, 80)}`)
    },

    completeGuidance: async id => {
      const user = requireMe()
      if (user.role !== 'counselor' && user.role !== 'admin') throw new Error('Bu işlem için yetkiniz yok.')
      const target = guidanceAll.find(g => g.id === id)
      if (!target) return
      const updated = { ...target, followUpDone: true }
      await idb.put('guidance', updated)
      setGuidanceAll(list => list.map(g => (g.id === id ? updated : g)))
      await log('rehberlik', 'Takip tamamlandı', target.note.slice(0, 80))
    },

    importRoster: async rows => {
      const user = requireMe()
      if (user.role !== 'admin') throw new Error('Toplu yükleme için yönetici yetkisi gerekir.')
      const result: RosterResult = { students: 0, parents: 0, skipped: 0, errors: [], credentials: [] }
      const byEmail = new Map(users.map(u => [u.email.toLowerCase(), u]))
      const newUsers: User[] = []
      const newStudents: Student[] = []
      const existingKeys = new Set(students.map(s => `${s.parentId}|${s.name.toLocaleLowerCase('tr-TR')}`))
      const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789'
      const makePassword = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => alphabet[b % alphabet.length]).join('')
      for (const [index, row] of rows.entries()) {
        const line = index + 2
        const name = row.studentName.trim()
        const parentEmail = row.parentEmail.trim().toLowerCase()
        const teacher = byEmail.get(row.teacherEmail.trim().toLowerCase())
        const second = row.secondTeacherEmail?.trim() ? byEmail.get(row.secondTeacherEmail.trim().toLowerCase()) : undefined
        if (!name || !row.parentName.trim() || !/^\S+@\S+\.\S+$/.test(parentEmail)) { result.errors.push(`Satır ${line}: öğrenci adı, veli adı veya veli e-postası eksik/hatalı`); continue }
        if (!teacher || teacher.role !== 'teacher') { result.errors.push(`Satır ${line}: "${row.teacherEmail}" e-postasıyla kayıtlı öğretmen yok`); continue }
        if (row.secondTeacherEmail?.trim() && (!second || second.role !== 'teacher')) { result.errors.push(`Satır ${line}: ikinci öğretmen "${row.secondTeacherEmail}" bulunamadı`); continue }
        if (!Number.isFinite(row.age) || row.age < 0 || row.age > 30) { result.errors.push(`Satır ${line}: yaş geçersiz`); continue }
        let parent = byEmail.get(parentEmail)
        if (parent && parent.role !== 'parent') { result.errors.push(`Satır ${line}: "${parentEmail}" bir veli hesabı değil`); continue }
        if (!parent) {
          const password = makePassword()
          parent = { id: uid('u'), role: 'parent', name: row.parentName.trim(), email: parentEmail, phone: row.parentPhone?.trim() || undefined, passwordHash: await hashPassword(password) }
          byEmail.set(parentEmail, parent)
          newUsers.push(parent)
          result.credentials.push({ parent: parent.name, email: parentEmail, password })
          result.parents++
        }
        const key = `${parent.id}|${name.toLocaleLowerCase('tr-TR')}`
        if (existingKeys.has(key)) { result.skipped++; continue }
        existingKeys.add(key)
        newStudents.push({ id: uid('s'), name, age: Math.round(row.age), parentId: parent.id, teacherId: teacher.id, teacherIds: second && second.id !== teacher.id ? [second.id] : [], kind: row.kind })
        result.students++
      }
      for (const u of newUsers) await idb.put('users', u)
      for (const s of newStudents) await idb.put('students', s)
      setUsers(list => [...list, ...newUsers])
      setStudents(list => [...list, ...newStudents])
      await log('yonetim', 'Toplu yükleme', `${result.students} öğrenci, ${result.parents} yeni veli, ${result.skipped} atlandı, ${result.errors.length} hata`)
      return result
    },

    changePassword: async (current, next) => {
      const user = requireMe()
      if (next.length < 6) throw new Error('Yeni şifre en az 6 karakter olmalı.')
      if (next === current) throw new Error('Yeni şifre eskisiyle aynı olamaz.')
      const { error: verify } = await supabase.auth.signInWithPassword({ email: user.email, password: current })
      if (verify) throw new Error('Mevcut şifre hatalı.')
      const { error } = await supabase.auth.updateUser({ password: next })
      if (error) throw new Error(`Şifre değiştirilemedi: ${error.message}`)
      await log('giris', 'Şifre değiştirildi', user.email)
    },

    // Başka birinin şifresini değiştirmek sunucu yetkisi ister: supabase/admin_set_password.sql ile kurulan fonksiyon (yalnızca yönetici çağırabilir).
    adminSetPassword: async (userId, password) => {
      const user = requireMe()
      if (user.role !== 'admin') throw new Error('Şifre sıfırlama için yönetici yetkisi gerekir.')
      if (password.length < 6) throw new Error('Şifre en az 6 karakter olmalı.')
      const target = users.find(u => u.id === userId)
      if (!target) throw new Error('Kullanıcı bulunamadı.')
      const { error } = await supabase.rpc('admin_set_password', { target: userId, new_password: password })
      if (error) {
        if (/could not find the function|does not exist|schema cache/i.test(error.message)) throw new Error("Şifre sıfırlama henüz kurulmamış. 'supabase/admin_set_password.sql' dosyasını Supabase → SQL Editor'de bir kez çalıştırın.")
        throw new Error(error.message)
      }
      await log('yonetim', 'Şifre sıfırlandı', `${target.name} (${target.email})`)
    },

    resetDemo: async () => {
      throw new Error('Gerçek sistemde demo verisi sıfırlanamaz.')
    },
  }

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>
}

function filterFor<T extends { studentId: string; archived?: boolean }>(me: User | null, students: Student[], items: T[]): T[] {
  if (!me) return []
  if (me.role === 'admin') return items
  const allowed = new Set(students.filter(s => !s.archived && (me.role === 'counselor' || (me.role === 'teacher' ? teachersOf(s).includes(me.id) : s.parentId === me.id))).map(s => s.id))
  const byId = new Map(students.map(s => [s.id, s]))
  return items.filter(item => {
    if (!allowed.has(item.studentId) || item.archived) return false
    const message = item as unknown as Message
    if (message.channel !== 'staff') {
      const t = convTeacherOf(message)
      return me.role !== 'teacher' || !t || t === me.id
    }
    // staff + staffTeacherId boş → veli ↔ müdür kanalı (yalnızca ilgili veli görür)
    if (!message.staffTeacherId) {
      return me.role === 'parent'
    }
    // staff + öğretmen id → öğretmen ↔ müdür; yalnızca o öğretmen görür
    return me.role === 'teacher' && staffPeerOf(message, byId.get(item.studentId)) === me.id
  })
}

import type { Dispatch, SetStateAction } from 'react'
import type {
  Announcement,
  Appointment,
  ApptStatus,
  AuditCategory,
  AuditEntry,
  DirectMessage,
  GuidanceKind,
  GuidanceNote,
  Media,
  Message,
  ModulePick,
  Prepared,
  Role,
  Session,
  Student,
  StudentForm,
  User,
} from '../types'

export type SessionInput = {
  studentId: string
  modules: ModulePick[]
  progress: number
  homework: string
  developmentNote: string
  lessonNote: string
  files: Prepared[]
}

export type UserInput = {
  id?: string
  role: Role
  name: string
  email: string
  phone?: string
  title?: string
  password?: string
}

export type StudentInput = {
  id?: string
  name: string
  age: number
  parentId: string
  teacherId: string
  teacherIds?: string[]
  kind?: 'official' | 'private'
}

export type ArchiveKind = 'user' | 'student' | 'session' | 'media' | 'message' | 'guidance'

export type GuidanceInput = {
  studentId: string
  kind: GuidanceKind
  note: string
  followUpDate?: string
  sharedWithParent: boolean
  sharedWithTeachers: boolean
}

export type RosterRow = {
  studentName: string
  age: number
  parentName: string
  parentEmail: string
  parentPhone?: string
  teacherEmail: string
  secondTeacherEmail?: string
  kind?: 'official' | 'private'
}

export type RosterResult = {
  students: number
  parents: number
  skipped: number
  errors: string[]
  credentials: { parent: string; email: string; password: string }[]
}

export type Store = {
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

export type LatestSnapshot = {
  me: User | null
  users: User[]
  students: Student[]
  sessions: Session[]
  messages: Message[]
}

export type LogFn = (category: AuditCategory, action: string, detail: string, actor?: User | null) => Promise<void>

export type StoreMediaFn = (
  files: Prepared[],
  sender: User,
  studentId: string,
  extra: { sessionId?: string; messageId?: string },
) => Promise<Media[]>

export type ActionContext = {
  users: User[]
  students: Student[]
  visibleStudents: Student[]
  sessions: Session[]
  messages: Message[]
  media: Media[]
  guidanceAll: GuidanceNote[]
  appointmentsAll: Appointment[]
  dmAll: DirectMessage[]
  latest: { current: LatestSnapshot }
  loadAll: () => Promise<User[]>
  setMeId: Dispatch<SetStateAction<string | null>>
  setUsers: Dispatch<SetStateAction<User[]>>
  setStudents: Dispatch<SetStateAction<Student[]>>
  setSessions: Dispatch<SetStateAction<Session[]>>
  setMessages: Dispatch<SetStateAction<Message[]>>
  setMedia: Dispatch<SetStateAction<Media[]>>
  setAnnouncements: Dispatch<SetStateAction<Announcement[]>>
  setGuidanceAll: Dispatch<SetStateAction<GuidanceNote[]>>
  setAppointmentsAll: Dispatch<SetStateAction<Appointment[]>>
  setDmAll: Dispatch<SetStateAction<DirectMessage[]>>
  setProfilesAll: Dispatch<SetStateAction<StudentForm[]>>
  setAssessmentsAll: Dispatch<SetStateAction<StudentForm[]>>
  log: LogFn
  requireMe: () => User
  storeMedia: StoreMediaFn
}

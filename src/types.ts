export type Role = 'admin' | 'teacher' | 'parent' | 'counselor'

export type User = {
  id: string
  role: Role
  name: string
  email: string
  phone?: string
  title?: string
  archived?: boolean
}

export type Student = {
  id: string
  name: string
  age: number
  parentId: string
  teacherId: string
  teacherIds?: string[]
  kind?: 'official' | 'private'
  /** Öğrencinin aldığı dersler (kategori adları). Boş/yok = tanımlanmamış. */
  categories?: string[]
  archived?: boolean
}

export type ModulePick = { category: string; name: string }

export type Session = {
  id: string
  studentId: string
  teacherId: string
  modules: ModulePick[]
  progress: number
  homework: string
  developmentNote: string
  lessonNote: string
  homeworkStatus?: 'done' | 'not_done'
  createdAt: string
  archived?: boolean
}

export type Message = {
  id: string
  studentId: string
  senderId: string
  senderName: string
  senderRole: Role
  text: string
  createdAt: string
  readBy: string[]
  mediaIds: string[]
  sessionId?: string
  channel?: 'staff'
  /** Özel (yönetim) yazışmada karşı taraftaki öğretmen; öğretmenler birbirinin yazışmasını görmez. */
  staffTeacherId?: string
  /** Veli konuşmasında hangi öğretmenle yazışıldığı (öğretmenler birbirinin konuşmasını görmez). */
  toTeacherId?: string
  archived?: boolean
}

export type Media = {
  id: string
  studentId: string
  senderId: string
  senderName: string
  kind: 'image' | 'video'
  name: string
  mime: string
  size: number
  width?: number
  height?: number
  duration?: number
  hasThumb: boolean
  caption: string
  sessionId?: string
  messageId?: string
  createdAt: string
  archived?: boolean
}

export type Announcement = {
  id: string
  text: string
  authorName: string
  createdAt: string
}

export type AuditCategory = 'giris' | 'mesaj' | 'seans' | 'medya' | 'yonetim' | 'rehberlik'

export type AuditEntry = {
  id: string
  at: string
  actorId: string
  actorName: string
  actorRole: Role | 'system'
  category: AuditCategory
  action: string
  detail: string
}

export type BlobRecord = { id: string; blob: Blob; studentId?: string }

export type Prepared = {
  kind: 'image' | 'video'
  blob: Blob
  thumb: Blob | null
  name: string
  mime: string
  size: number
  width?: number
  height?: number
  duration?: number
  previewUrl: string
}

export type GuidanceKind = 'aile' | 'degerlendirme' | 'bep' | 'okul' | 'yonlendirme' | 'diger'

/** Rehber öğretmen kaydı (MEB Özel Eğitim Kurumları Yönetmeliği md. 14'teki görevlere göre). */
export type GuidanceNote = {
  id: string
  studentId: string
  authorId: string
  authorName: string
  kind: GuidanceKind
  note: string
  /** YYYY-MM-DD; takip gerektiren kayıtlar için */
  followUpDate?: string
  followUpDone?: boolean
  sharedWithParent: boolean
  sharedWithTeachers: boolean
  createdAt: string
  archived?: boolean
}

export type CancelReason = 'illness' | 'transport' | 'personal' | 'other'
export type ApptStatus = 'planned' | 'attended' | 'absent' | 'excused' | 'cancelled'
/** Randevu + devam durumu: tek kayıt hem planı hem devamsızlık takibini tutar. */
export type Appointment = {
  id: string
  studentId: string
  teacherId: string
  date: string // YYYY-AA-GG
  time: string // SS:DD
  status: ApptStatus
  note?: string
  /** Velinin cevabı: geleceğiz / gelemeyeceğiz (011 migration). */
  parentResponse?: 'coming' | 'not_coming'
  respondedAt?: string
  /** "Gelemeyeceğiz" sebebi ve opsiyonel kısa not (012 migration). */
  cancelReason?: CancelReason
  cancelNote?: string
  createdAt: string
  archived?: boolean
}

/** RAM raporu (013 migration): yalnızca bitiş tarihi zorunlu. Okuma/yazma: müdür ve rehber. */
export type RamReport = {
  studentId: string
  startDate?: string // YYYY-AA-GG
  endDate: string // YYYY-AA-GG
  modules: string[]
  note?: string
  updatedAt?: string
}

/** Öğrenci başına tek kayıt: genel bilgi formu ve rehberlik ön değerlendirmesi aynı yapıyı kullanır. */
export type StudentForm = {
  id: string // = studentId
  studentId: string
  fields: Record<string, string>
  updatedAt: string
  updatedBy: string
}

/** Personel arası özel mesaj: yalnızca gönderen ve alıcı görür. */
export type DirectMessage = { id: string; senderId: string; recipientId: string; senderName: string; text: string; readAt?: string; createdAt: string }

import type { Message, Student } from '../types'
/** Öğrencinin tüm öğretmenleri (ana öğretmen + ek branş öğretmenleri). */
export const teachersOf = (s: Student): string[] => [s.teacherId, ...(s.teacherIds ?? [])].filter((id, i, a) => !!id && a.indexOf(id) === i)
/** Resmi öğrenci (RAM raporlu): aylık seans sınırı var. Özel öğrenci: sınır yok. Türü belirtilmemişse resmi sayılır. */
export const isLimited = (s: Student) => s.kind !== 'private'
export const kindLabel = (s: Student) => (s.kind === 'private' ? 'Özel öğrenci' : 'Resmi öğrenci')

/** Özel (yönetim) yazışmada karşı taraftaki öğretmen. Eski kayıtlarda alan yoksa gönderenden / ana öğretmenden türetilir. */
export const staffPeerOf = (m: Message, student: Student | undefined): string | undefined =>
  m.staffTeacherId ?? (m.senderRole === 'teacher' ? m.senderId : student?.teacherId)

/** Veli konuşmasındaki karşı öğretmen (yoksa genel mesaj). */
export const convTeacherOf = (m: Message): string | undefined => m.toTeacherId ?? (m.senderRole === 'teacher' ? m.senderId : undefined)

import type { Message, Role, Student } from '../types'

export const teachersOf = (s: Student): string[] => [s.teacherId, ...(s.teacherIds ?? [])].filter((id, i, a) => !!id && a.indexOf(id) === i)
export const isLimited = (s: Student) => s.kind !== 'private'
export const kindLabel = (s: Student) => (s.kind === 'private' ? 'Özel öğrenci' : 'Resmi öğrenci')

/** Özel (staff) kanalda karşı öğretmen. staffTeacherId boşsa veli↔müdür kanalıdır → undefined. */
export const staffPeerOf = (m: Message, student: Student | undefined): string | undefined => {
  if (m.staffTeacherId) return m.staffTeacherId
  // Explicit null/undefined staffTeacherId on staff channel = principal (veli↔müdür)
  if (m.channel === 'staff') return undefined
  return m.senderRole === 'teacher' || m.senderRole === 'counselor' ? m.senderId : student?.teacherId
}

/** Veli↔müdür özel kanalı mı? */
export const isPrincipalChannel = (m: Message): boolean => m.channel === 'staff' && !m.staffTeacherId

export const canSeeStaffMessage = (m: Message, student: Student | undefined, userId: string, userRole: Role): boolean => {
  if (m.channel !== 'staff') return false
  const p1 = staffPeerOf(m, student)
  const p2 = m.toTeacherId
  if (p2) {
    return userId === p1 || userId === p2
  }
  if (userRole === 'admin') return true
  return userId === p1
}

export const isStaffConversationBetween = (m: Message, student: Student | undefined, meId: string, peerId: string, meRole: Role): boolean => {
  if (m.channel !== 'staff') return false
  const p1 = staffPeerOf(m, student)
  const p2 = m.toTeacherId
  if (p2) {
    return (p1 === meId && p2 === peerId) || (p1 === peerId && p2 === meId)
  }
  if (meRole === 'admin') return p1 === peerId
  return p1 === meId
}

export const convTeacherOf = (m: Message): string | undefined => m.toTeacherId ?? (m.senderRole === 'teacher' ? m.senderId : undefined)

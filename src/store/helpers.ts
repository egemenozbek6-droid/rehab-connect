import type { Dispatch, SetStateAction } from 'react'
import { convTeacherOf, staffPeerOf, teachersOf } from '../lib/access'
import { uid } from '../lib/crypto'
import { idb } from '../lib/idb'
import type { BlobRecord, Media, Message, Prepared, Student, User } from '../types'

/** Yönetici/rehber girişte yalnızca bu kadar gün geriye yükler. */
export const HISTORY_DAYS = 90

export const byDateAsc = <T extends { createdAt: string }>(a: T, b: T) => a.createdAt.localeCompare(b.createdAt)
export const byDateDesc = <T extends { createdAt: string }>(a: T, b: T) => b.createdAt.localeCompare(a.createdAt)

/** Değişen satırları mevcut listeye id'ye göre ekler/günceller. */
export function mergeById<T extends { id: string }>(list: T[], changed: T[]): T[] {
  const map = new Map(list.map(x => [x.id, x]))
  for (const c of changed) map.set(c.id, c)
  return [...map.values()]
}

export function canAccessStudent(user: User, student: Student | undefined): student is Student {
  if (!student) return false
  if (user.role === 'admin') return true
  if (student.archived) return false
  if (user.role === 'counselor') return true
  return user.role === 'teacher' ? teachersOf(student).includes(user.id) : student.parentId === user.id
}

export async function persistMedia(
  files: Prepared[],
  sender: User,
  studentId: string,
  extra: { sessionId?: string; messageId?: string },
  setMedia: Dispatch<SetStateAction<Media[]>>,
): Promise<Media[]> {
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

export function filterFor<T extends { studentId: string; archived?: boolean }>(me: User | null, students: Student[], items: T[]): T[] {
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

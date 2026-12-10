import { teachersOf } from '../lib/access'
import { uid } from '../lib/crypto'
import { idb } from '../lib/idb'
import type { Announcement, DirectMessage, Message } from '../types'
import { canAccessStudent, filterFor } from './helpers'
import type { ActionContext, Store } from './types'

export function createMessagingActions(
  ctx: ActionContext,
): Pick<Store, 'sendDirect' | 'markDirectRead' | 'sendMessage' | 'markThreadRead' | 'announce'> {
  const { users, dmAll, latest, setMessages, setDmAll, setAnnouncements, log, requireMe, storeMedia } = ctx

  return {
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
  }
}

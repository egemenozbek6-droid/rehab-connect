import { teachersOf } from '../lib/access'
import { hashPassword, uid } from '../lib/crypto'
import { ymd } from '../lib/dates'
import { idb } from '../lib/idb'
import { supabase } from '../lib/supabase'
import type { Student, User } from '../types'
import type { ActionContext, RosterResult, Store } from './types'

export function createAdminActions(
  ctx: ActionContext,
): Pick<Store, 'transferTeacher' | 'saveUser' | 'changeEmail' | 'saveStudent' | 'setArchived' | 'importRoster'> {
  const {
    users,
    students,
    sessions,
    messages,
    media,
    guidanceAll,
    appointmentsAll,
    setUsers,
    setStudents,
    setSessions,
    setMessages,
    setMedia,
    setGuidanceAll,
    setAppointmentsAll,
    log,
    requireMe,
  } = ctx

  return {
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
  }
}

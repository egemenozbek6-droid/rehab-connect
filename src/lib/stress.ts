import { hashPassword } from './crypto'
import { idb } from './idb'
import { moduleCatalog } from './catalog'
import type { Message, Session, Student, User } from '../types'

const rnd = (n: number) => Math.floor(Math.random() * n)
const FIRST = ['Ali', 'Ayşe', 'Mehmet', 'Zeynep', 'Efe', 'Elif', 'Can', 'Defne', 'Mert', 'Ecrin', 'Kaan', 'Nehir']
const LAST = ['Yılmaz', 'Kaya', 'Demir', 'Çelik', 'Şahin', 'Yıldız', 'Aydın', 'Arslan', 'Doğan', 'Öztürk']
const TITLES = ['Dil ve Konuşma Terapisti', 'Fizyoterapist', 'Özel Eğitim Öğretmeni', 'Otizm Uzmanı', 'Ergoterapist']
const person = () => `${FIRST[rnd(FIRST.length)]} ${LAST[rnd(LAST.length)]}`
const ago = (days: number) => { const d = new Date(); d.setDate(d.getDate() - days); d.setHours(9 + rnd(8), rnd(60), 0, 0); return d.toISOString() }

async function putMany<T extends { id: string }>(store: 'users' | 'students' | 'sessions' | 'messages', items: T[]) {
  for (let i = 0; i < items.length; i += 200) await Promise.all(items.slice(i, i + 200).map(x => idb.put(store, x)))
}

/** Büyük kurum testi: 32 öğretmen, 500 öğrenci/veli, binlerce seans. Kayıtlar "x-" önekiyle işaretlenir. */
export async function loadStressData() {
  const pw = await hashPassword('test123')
  const teachers: User[] = Array.from({ length: 32 }, (_, i) => ({ id: `x-t${i}`, role: 'teacher', name: person(), email: `ogretmen${i + 1}@test.com`, title: TITLES[i % TITLES.length], passwordHash: pw }))
  const parents: User[] = Array.from({ length: 500 }, (_, i) => ({ id: `x-p${i}`, role: 'parent', name: person(), email: `veli${i + 1}@test.com`, passwordHash: pw }))
  const students: Student[] = parents.map((p, i) => {
    const t1 = rnd(32)
    const two = Math.random() < 0.4
    return { id: `x-s${i}`, name: person(), age: 3 + rnd(15), parentId: p.id, teacherId: `x-t${t1}`, teacherIds: two ? [`x-t${(t1 + 1 + rnd(31)) % 32}`] : [], kind: Math.random() < 0.3 ? 'private' : 'official' }
  })
  const sessions: Session[] = []
  const messages: Message[] = []
  for (const s of students) {
    for (const t of [s.teacherId, ...(s.teacherIds ?? [])]) {
      const n = 4 + rnd(14)
      for (let k = 0; k < n; k++) {
        const cat = moduleCatalog[rnd(moduleCatalog.length)]
        const status = Math.random() < 0.6 ? (Math.random() < 0.7 ? 'done' : 'not_done') : undefined
        sessions.push({ id: `x-se${sessions.length}`, studentId: s.id, teacherId: t, modules: [{ category: cat.category, name: cat.modules[rnd(cat.modules.length)] }], progress: 20 + rnd(80), homework: 'Evde 10 dakika çalışma', developmentNote: 'Test notu', lessonNote: 'Test notu', homeworkStatus: status, createdAt: ago(rnd(75)) })
      }
    }
    for (let k = 0; k < 3; k++) messages.push({ id: `x-m${messages.length}`, studentId: s.id, senderId: k % 2 ? s.parentId : s.teacherId, senderName: 'Test', senderRole: k % 2 ? 'parent' : 'teacher', text: 'Test mesajı', createdAt: ago(rnd(30)), readBy: [k % 2 ? s.parentId : s.teacherId], mediaIds: [] })
  }
  await putMany('users', [...teachers, ...parents])
  await putMany('students', students)
  await putMany('sessions', sessions)
  await putMany('messages', messages)
  return { students: students.length, sessions: sessions.length }
}

export async function clearStressData() {
  for (const store of ['users', 'students', 'sessions', 'messages'] as const) {
    const all = await idb.getAll<{ id: string }>(store)
    for (const x of all.filter(r => r.id.startsWith('x-'))) await idb.remove(store, x.id)
  }
}

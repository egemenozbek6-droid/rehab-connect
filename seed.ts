import { hashPassword } from './crypto'
import { idb } from './idb'
import type { Announcement, GuidanceNote, AuditEntry, Message, Session, Student, User } from '../types'

const daysAgo = (days: number, hour = 14, minute = 30) => {
  const d = new Date()
  d.setDate(d.getDate() - days)
  d.setHours(hour, minute, 0, 0)
  return d.toISOString()
}

export const DEMO_ACCOUNTS = [
  { label: 'Yönetici', email: 'mudur@rehab.com', password: 'mudur123' },
  { label: 'Öğretmen', email: 'ogretmen@rehab.com', password: 'ogretmen123' },
  { label: 'Veli', email: 'veli@rehab.com', password: 'veli123' },
  { label: 'Rehber', email: 'rehber@rehab.com', password: 'rehber123' },
]

/** Eski demo kurulumlarında giriş bilgilerini yeni basit olanlara çevirir (veriyi silmez). */
async function migrateDemoLogins(users: User[]) {
  const wanted = [['u-admin', 'mudur@rehab.com', 'mudur123'], ['u-t1', 'ogretmen@rehab.com', 'ogretmen123'], ['u-p1', 'veli@rehab.com', 'veli123']] as const
  for (const [id, email, pw] of wanted) {
    const u = users.find(x => x.id === id)
    if (u && u.email !== email) await idb.put('users', { ...u, email, passwordHash: await hashPassword(pw) })
  }
  if (!users.some(u => u.id === 'u-r1')) {
    await idb.put('users', { id: 'u-r1', role: 'counselor', name: 'Zeynep Rehber', email: 'rehber@rehab.com', title: 'Rehber Öğretmen', passwordHash: await hashPassword('rehber123') } satisfies User)
  }
}

export async function seedIfEmpty(): Promise<boolean> {
  const existing = await idb.getAll<User>('users')
  if (existing.length > 0) {
    await migrateDemoLogins(existing)
    return false
  }

  const [adminPw, teacherPw, parentPw] = await Promise.all([hashPassword('mudur123'), hashPassword('ogretmen123'), hashPassword('veli123')])

  const users: User[] = [
    { id: 'u-admin', role: 'admin', name: 'Mehmet Müdür', email: 'mudur@rehab.com', title: 'Kurum Yöneticisi', passwordHash: adminPw },
    { id: 'u-t1', role: 'teacher', name: 'Ayşe Yılmaz', email: 'ogretmen@rehab.com', title: 'Fizyoterapist', phone: '0532 111 11 11', passwordHash: teacherPw },
    { id: 'u-t2', role: 'teacher', name: 'Mehmet Kaya', email: 'mehmet.kaya@rehab.com', title: 'Dil ve Konuşma Terapisti', phone: '0532 222 22 22', passwordHash: teacherPw },
    { id: 'u-r1', role: 'counselor', name: 'Zeynep Rehber', email: 'rehber@rehab.com', title: 'Rehber Öğretmen', passwordHash: await hashPassword('rehber123') },
    { id: 'u-p1', role: 'parent', name: 'Ayşe Demir', email: 'veli@rehab.com', phone: '0541 100 00 01', passwordHash: parentPw },
    { id: 'u-p2', role: 'parent', name: 'Fatma Kara', email: 'fatma.kara@mail.com', phone: '0541 100 00 02', passwordHash: parentPw },
    { id: 'u-p3', role: 'parent', name: 'Hasan Yıldız', email: 'hasan.yildiz@mail.com', phone: '0541 100 00 03', passwordHash: parentPw },
  ]

  const students: Student[] = [
    { id: 's1', name: 'Ali Demir', age: 7, parentId: 'u-p1', teacherId: 'u-t1', teacherIds: ['u-t2'] },
    { id: 's2', name: 'Zeynep Kara', age: 5, parentId: 'u-p2', teacherId: 'u-t2' },
    { id: 's3', name: 'Efe Yıldız', age: 8, parentId: 'u-p3', teacherId: 'u-t1', kind: 'private' },
  ]

  const sessions: Session[] = [
    { id: 'se1', studentId: 's1', teacherId: 'u-t1', modules: [{ category: 'Bedensel Yetersizliği Olan Bireyler', name: 'Başlangıç Düzey Motor Beceriler' }], progress: 75, homework: 'Evde 15 dk top tutma çalışması', developmentNote: 'Top tutmada dengesi belirgin şekilde gelişti.', lessonNote: '', createdAt: daysAgo(1) },
    { id: 'se2', studentId: 's1', teacherId: 'u-t1', modules: [{ category: 'Otizm Spektrum Bozukluğu Olan Bireyler', name: 'Sosyal Beceriler' }], progress: 40, homework: 'Sıra alma oyunu oynayın', developmentNote: '', lessonNote: 'Göz teması kısa süreli de olsa kuruldu.', createdAt: daysAgo(3) },
    { id: 'se3', studentId: 's2', teacherId: 'u-t2', modules: [{ category: 'Öğrenme Güçlüğü Olan Bireyler', name: 'Dil ve İletişim · Sözcük Dağarcığı' }], progress: 60, homework: 'Resimli kartlarla 10 kelime tekrarı', developmentNote: '', lessonNote: '', createdAt: daysAgo(2) },
  ]

  const messages: Message[] = [
    { id: 'm1', studentId: 's1', senderId: 'u-t1', senderName: 'Ayşe Yılmaz', senderRole: 'teacher', text: 'Ali bugün çok iyiydi, ödevi birlikte yapabilirsiniz.', createdAt: daysAgo(1, 14, 32), readBy: ['u-t1'], mediaIds: [] },
    { id: 'm2', studentId: 's1', senderId: 'u-p1', senderName: 'Ayşe Demir', senderRole: 'parent', text: 'Bilgilendirme için teşekkür ederim.', createdAt: daysAgo(1, 14, 40), readBy: ['u-p1', 'u-t1'], mediaIds: [] },
    { id: 'm3', studentId: 's1', senderId: 'u-admin', senderName: 'Mehmet Müdür', senderRole: 'admin', text: 'Yarın veli toplantımız var, katılabilirseniz sevinirim.', createdAt: daysAgo(0, 9, 15), readBy: ['u-admin'], mediaIds: [] },
  ]

  const announcements: Announcement[] = [
    { id: 'a1', text: 'Bu hafta cuma günü kurumumuz öğleden sonra kapalı olacaktır.', authorName: 'Mehmet Müdür', createdAt: daysAgo(0, 8, 0) },
  ]

  const audit: AuditEntry[] = [
    { id: 'l1', at: daysAgo(30), actorId: 'system', actorName: 'Sistem', actorRole: 'system', category: 'yonetim', action: 'Demo verisi yüklendi', detail: 'Örnek kullanıcılar, öğrenciler ve seanslar oluşturuldu' },
  ]

  for (const u of users) await idb.put('users', u)
  for (const s of students) await idb.put('students', s)
  for (const s of sessions) await idb.put('sessions', s)
  for (const m of messages) await idb.put('messages', m)
  for (const a of announcements) await idb.put('announcements', a)

  const dayIso = (offset: number) => { const d = new Date(); d.setDate(d.getDate() + offset); return d.toLocaleDateString('sv-SE') }
  const guidance: GuidanceNote[] = [
    { id: 'gd1', studentId: 's1', authorId: 'u-r1', authorName: 'Zeynep Rehber', kind: 'aile', note: 'Aile ile ev çalışması rutini görüşüldü. Haftada 3 gün 15 dakikalık çalışma planlandı.', followUpDate: dayIso(2), followUpDone: false, sharedWithParent: false, sharedWithTeachers: false, createdAt: new Date(Date.now() - 2 * 86_400_000).toISOString() },
    { id: 'gd2', studentId: 's1', authorId: 'u-r1', authorName: 'Zeynep Rehber', kind: 'bep', note: 'BEP hedefleri güncellendi: sıra bekleme ve göz teması önceliklidir.', sharedWithParent: true, sharedWithTeachers: true, createdAt: new Date(Date.now() - 5 * 86_400_000).toISOString() },
    { id: 'gd3', studentId: 's2', authorId: 'u-r1', authorName: 'Zeynep Rehber', kind: 'yonlendirme', note: 'Dil gelişimi için KBB kontrolü önerildi, aileye bilgi verildi.', followUpDate: dayIso(-1), followUpDone: false, sharedWithParent: false, sharedWithTeachers: false, createdAt: new Date(Date.now() - 9 * 86_400_000).toISOString() },
  ]
  for (const g of guidance) await idb.put('guidance', g)
  for (const l of audit) await idb.put('audit', l)
  return true
}

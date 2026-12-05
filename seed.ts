import { hashPassword } from './crypto'
import { idb } from './idb'
import { teachersOf } from './access'
import { ymd } from './dates'
import type { Announcement, Appointment, StudentForm, GuidanceNote, AuditEntry, Message, Session, Student, User } from '../types'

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

/** Örnek ek kadro (6 öğretmen, 6 veli, 9 öğrenci) ve haftalık randevu/devam kayıtları. Eksikse ekler, var olan veriye dokunmaz. */
async function addSampleExtras() {
  const users = await idb.getAll<User>('users')
  if (!users.some(u => u.id === 'u-t3')) {
    const [tp, pp] = await Promise.all([hashPassword('ogretmen123'), hashPassword('veli123')])
    const teachers = [['u-t3', 'Elif Aksoy', 'elif.aksoy@rehab.com', 'Özel Eğitim Öğretmeni'], ['u-t4', 'Burak Çelik', 'burak.celik@rehab.com', 'Ergoterapist'], ['u-t5', 'Selin Arslan', 'selin.arslan@rehab.com', 'Dil ve Konuşma Terapisti'], ['u-t6', 'Murat Öztürk', 'murat.ozturk@rehab.com', 'Otizm Uzmanı'], ['u-t7', 'Derya Şahin', 'derya.sahin@rehab.com', 'Fizyoterapist'], ['u-t8', 'Can Aydın', 'can.aydin@rehab.com', 'Özel Eğitim Öğretmeni']]
    const parents = [['u-p4', 'Hülya Güneş', 'hulya.gunes@mail.com'], ['u-p5', 'Kemal Polat', 'kemal.polat@mail.com'], ['u-p6', 'Sevgi Erdem', 'sevgi.erdem@mail.com'], ['u-p7', 'Orhan Tekin', 'orhan.tekin@mail.com'], ['u-p8', 'Leyla Çakır', 'leyla.cakir@mail.com'], ['u-p9', 'Yusuf Koç', 'yusuf.koc@mail.com']]
    const kids: [string, string, number, string, string, string[], 'official' | 'private'][] = [['s4', 'Defne Güneş', 6, 'u-p4', 'u-t3', [], 'official'], ['s5', 'Mert Polat', 9, 'u-p5', 'u-t4', ['u-t5'], 'official'], ['s6', 'Elif Erdem', 4, 'u-p6', 'u-t5', [], 'official'], ['s7', 'Kaan Tekin', 10, 'u-p7', 'u-t6', [], 'private'], ['s8', 'Nehir Çakır', 7, 'u-p8', 'u-t7', [], 'official'], ['s9', 'Emir Koç', 5, 'u-p9', 'u-t8', ['u-t6'], 'official'], ['s10', 'Asya Güneş', 8, 'u-p4', 'u-t3', ['u-t5'], 'official'], ['s11', 'Ömer Polat', 6, 'u-p5', 'u-t6', [], 'private'], ['s12', 'Ecrin Erdem', 11, 'u-p6', 'u-t4', [], 'official']]
    for (const [id, name, email, title] of teachers) await idb.put('users', { id, role: 'teacher', name, email, title, passwordHash: tp } satisfies User)
    for (const [id, name, email] of parents) await idb.put('users', { id, role: 'parent', name, email, passwordHash: pp } satisfies User)
    for (const [id, name, age, parentId, teacherId, teacherIds, kind] of kids) await idb.put('students', { id, name, age, parentId, teacherId, teacherIds, kind } satisfies Student)
  }
  if ((await idb.getAll<StudentForm>('profiles')).length === 0) {
    const now = new Date().toISOString()
    const prof = (studentId: string, fields: Record<string, string>): StudentForm => ({ id: studentId, studentId, fields, updatedAt: now, updatedBy: 'Zeynep Rehber' })
    await idb.put('profiles', prof('s1', { birthDate: '2019-04-12', gender: 'Erkek', startDate: '2024-09-02', school: 'Anasınıfı', diagnosis: 'RAM raporu: Gelişimsel gecikme', ramEnd: '2027-06-30', health: 'Alerji yok', motherName: 'Ayşe Demir', motherPhone: '0541 100 00 01', emergency: 'Anneanne · 0532 000 00 01', siblings: '1 kız kardeş' }))
    await idb.put('profiles', prof('s2', { birthDate: '2021-01-20', gender: 'Kız', startDate: '2025-01-13', diagnosis: 'Dil ve konuşma gecikmesi', motherName: 'Fatma Kara', motherPhone: '0541 100 00 02' }))
    await idb.put('assessments', prof('s1', { date: '2024-08-28', reason: 'Konuşma ve motor gelişimde gecikme', history: 'Yürüme 18. ay, ilk kelimeler 30. ay', language: 'Tek kelimeyle ihtiyaçlarını ifade ediyor', motor: 'Denge ve top tutma becerileri gelişimde', social: 'Göz teması kısa süreli', recommendation: 'Fizyoterapi + dil ve konuşma terapisi, haftada 2 seans', summary: 'İki branşta destek eğitimi önerildi.' }))
  }
  if ((await idb.getAll<Appointment>('appointments')).length === 0) {
    const students = (await idb.getAll<Student>('students')).filter(s => !s.archived)
    const monday = new Date(); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7)); monday.setHours(12, 0, 0, 0)
    const today = ymd(new Date())
    const slots = ['09:00', '10:00', '11:00', '13:00', '14:00', '15:00', '16:00']
    for (const [i, s] of students.entries()) {
      for (const [j, teacherId] of teachersOf(s).entries()) {
        for (const w of [-1, 0, 1]) {
          const d = new Date(monday); d.setDate(d.getDate() + 7 * w + ((i + j * 2) % 5))
          const date = ymd(d)
          const status = date < today ? ((i * 3 + j) % 5 === 0 && w < 0 ? 'absent' : (i + j + w) % 9 === 0 ? 'excused' : 'attended') : 'planned'
          await idb.put('appointments', { id: `apx-${s.id}-${j}-${w + 1}`, studentId: s.id, teacherId, date, time: slots[(i + j) % slots.length], status, createdAt: new Date().toISOString() } satisfies Appointment)
        }
      }
    }
  }
}

export async function seedIfEmpty(): Promise<boolean> {
  const existing = await idb.getAll<User>('users')
  if (existing.length > 0) {
    await migrateDemoLogins(existing)
    await addSampleExtras()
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
  await addSampleExtras()
  return true
}

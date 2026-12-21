import { isLimited, teachersOf } from '../lib/access'
import { uid } from '../lib/crypto'
import { cancelReasonLabel, isCancelLocked, minutesUntil } from '../lib/apptRules'
import { MAX_MODULES_PER_SESSION, MONTHLY_SESSION_LIMIT, currentMonthKey, monthKeyOf, ymd } from '../lib/dates'
import { idb } from '../lib/idb'
import { supabase } from '../lib/supabase'
import { invokeAccount } from '../lib/accountApi'
import { CATEGORY_NAMES } from '../lib/categories'
import type { Appointment, GuidanceNote, Message, RamReport, Session, StudentForm } from '../types'
import { canAccessStudent } from './helpers'
import type { ActionContext, Store } from './types'

export function createStudentActions(
  ctx: ActionContext,
): Pick<
  Store,
  | 'addAppointment'
  | 'setApptStatus'
  | 'respondAppt'
  | 'saveProfile'
  | 'saveAssessment'
  | 'saveRamReport'
  | 'setStudentCategories'
  | 'deleteRamReport'
  | 'addSession'
  | 'setHomeworkStatus'
  | 'addGuidance'
  | 'completeGuidance'
> {
  const {
    students,
    setStudents,
    visibleStudents,
    appointmentsAll,
    guidanceAll,
    latest,
    setSessions,
    setMessages,
    setAppointmentsAll,
    setProfilesAll,
    setAssessmentsAll,
    setRamAll,
    setGuidanceAll,
    log,
    requireMe,
    storeMedia,
  } = ctx

  return {
    addAppointment: async ({ studentId, teacherId, date, time, repeatWeeks }) => {
      const user = requireMe()
      if (user.role !== 'admin' && user.role !== 'teacher') throw new Error('Randevu ekleme yetkiniz yok.')
      const student = visibleStudents.find(s => s.id === studentId)
      if (!student) throw new Error('Öğrenci bulunamadı.')
      const tid = user.role === 'teacher' ? user.id : teacherId
      if (!teachersOf(student).includes(tid)) throw new Error('Bu öğretmen öğrenciye atanmış değil.')
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) throw new Error('Tarih ve saat geçersiz.')
      const weeks = Math.min(Math.max(Math.round(repeatWeeks ?? 1), 1), 12)
      const created: Appointment[] = []
      for (let k = 0; k < weeks; k++) {
        const d = new Date(`${date}T12:00:00`)
        d.setDate(d.getDate() + 7 * k)
        created.push({ id: uid('ap'), studentId, teacherId: tid, date: ymd(d), time, status: 'planned', createdAt: new Date().toISOString() })
      }
      for (const a of created) await idb.put('appointments', a)
      setAppointmentsAll(list => [...list, ...created])
      await log('seans', 'Randevu planlandı', `${student.name} · ${date} ${time}${weeks > 1 ? ` (${weeks} hafta)` : ''}`)
    },

    setApptStatus: async (id, status) => {
      const user = requireMe()
      const ap = appointmentsAll.find(a => a.id === id)
      if (!ap || !(user.role === 'admin' || (user.role === 'teacher' && ap.teacherId === user.id))) throw new Error('Bu işlem için yetkiniz yok.')
      const updated: Appointment = { ...ap, status }
      // Yalnızca durum yazılır: yerel kopya bayatsa velinin yeni cevabı (geleceğiz/gelemeyeceğiz) ezilmesin.
      await idb.put('appointments', { id, status } as Appointment)
      setAppointmentsAll(list => list.map(a => (a.id === id ? updated : a)))
      const student = students.find(s => s.id === ap.studentId)
      const names = { planned: 'planlı', attended: 'geldi', absent: 'gelmedi', excused: 'mazeretli', cancelled: 'iptal' }
      await log('seans', `Randevu: ${names[status]}`, `${student?.name ?? ''} · ${ap.date} ${ap.time}`)
      if (status === 'absent' && student && ap.status !== 'absent') {
        // Devamsızlık bilgisi veli konuşmasına düşer; öğretmen, yönetici ve rehber de görür.
        const note: Message = { id: uid('m'), studentId: student.id, senderId: user.id, senderName: user.name, senderRole: user.role, text: `📅 ${ap.date} ${ap.time} randevusuna gelinmedi.`, createdAt: new Date().toISOString(), readBy: [user.id], mediaIds: [] }
        await idb.put('messages', note)
        setMessages(list => [...list, note])
      }
    },

    respondAppt: async (id, response, opts) => {
      const user = requireMe()
      const ap = appointmentsAll.find(a => a.id === id)
      const student = ap && students.find(s => s.id === ap.studentId)
      if (!ap || !student || user.role !== 'parent' || student.parentId !== user.id) throw new Error('Bu işlem için yetkiniz yok.')
      if (ap.status !== 'planned') throw new Error('Bu randevuya artık cevap verilemez.')
      if (minutesUntil(ap) <= 0) throw new Error('Randevu saati geçti; cevap değiştirilemez.')
      const reason = response === 'not_coming' ? opts?.reason : undefined
      if (response === 'not_coming') {
        if (isCancelLocked(ap)) throw new Error('Seansa 2 saatten az kaldı; uygulamadan iptal edilemez. Lütfen kurumu arayın.')
        if (!reason) throw new Error('Gelemeyeceğiniz için bir sebep seçin.')
      }
      const note = response === 'not_coming' ? opts?.note?.trim().slice(0, 300) || undefined : undefined
      const respondedAt = new Date().toISOString()
      // Tek UPDATE: cevap + sebep birlikte gider (iki ayrı güncelleme iki ayrı bildirim üretirdi).
      // Tam satır yazmak yerine yalnızca cevap alanları güncellenir (sunucu da yalnızca bunlara izin verir).
      const { data, error } = await supabase.from('appointments').update({ parent_response: response, responded_at: respondedAt, cancel_reason: reason ?? null, cancel_note: note ?? null }).eq('id', id).select('id')
      if (error) {
        if (/cancel_reason|cancel_note|appt_not_coming/i.test(error.message)) throw new Error("Randevu onayı kurulmamış: '012_appointment_confirmation.sql' dosyasını çalıştırın.")
        throw new Error(/parent_response|schema cache/i.test(error.message) ? "Randevu cevabı kurulmamış: '011_appointment_parent_response.sql' dosyasını çalıştırın." : error.message)
      }
      if (!data || data.length === 0) throw new Error('Cevap kaydedilemedi.')
      setAppointmentsAll(list => list.map(a => (a.id === id ? { ...a, parentResponse: response, respondedAt, cancelReason: reason, cancelNote: note } : a)))
      await log('seans', response === 'coming' ? 'Randevu: veli geleceğiz dedi' : 'Randevu: veli gelemeyeceğiz dedi', `${student.name} · ${ap.date} ${ap.time}${reason ? ` · ${cancelReasonLabel(reason)}` : ''}`)
    },

    saveProfile: async (studentId, fields) => {
      const user = requireMe()
      if (user.role !== 'admin' && user.role !== 'counselor') throw new Error('Bu formu yalnızca müdür ve rehberlik düzenleyebilir.')
      const student = students.find(s => s.id === studentId)
      if (!student) throw new Error('Öğrenci bulunamadı.')
      const record: StudentForm = { id: studentId, studentId, fields, updatedAt: new Date().toISOString(), updatedBy: user.name }
      await idb.put('profiles', record)
      setProfilesAll(list => [...list.filter(p => p.id !== studentId), record])
      await log('rehberlik', 'Genel bilgi formu güncellendi', student.name)
    },

    saveAssessment: async (studentId, fields) => {
      const user = requireMe()
      if (user.role !== 'admin' && user.role !== 'counselor') throw new Error('Ön değerlendirmeyi yalnızca müdür ve rehberlik düzenleyebilir.')
      const student = students.find(s => s.id === studentId)
      if (!student) throw new Error('Öğrenci bulunamadı.')
      const record: StudentForm = { id: studentId, studentId, fields, updatedAt: new Date().toISOString(), updatedBy: user.name }
      await idb.put('assessments', record)
      setAssessmentsAll(list => [...list.filter(a => a.id !== studentId), record])
      await log('rehberlik', 'Ön değerlendirme kaydedildi', student.name)
    },

    saveRamReport: async (studentId, input) => {
      const user = requireMe()
      if (user.role !== 'admin' && user.role !== 'counselor') throw new Error('RAM raporunu yalnızca müdür ve rehberlik düzenleyebilir.')
      const student = students.find(s => s.id === studentId)
      if (!student) throw new Error('Öğrenci bulunamadı.')
      const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))
      if (!isDate(input.endDate)) throw new Error('RAM raporu bitiş tarihi zorunlu.')
      const startDate = input.startDate?.trim() || undefined
      if (startDate && !isDate(startDate)) throw new Error('Başlangıç tarihi geçersiz.')
      if (startDate && startDate > input.endDate) throw new Error('Başlangıç tarihi bitiş tarihinden sonra olamaz.')
      const note = input.note?.trim().slice(0, 300) || undefined
      const record: RamReport = { studentId, startDate, endDate: input.endDate, modules: Array.from(new Set(input.modules)).slice(0, 30), note, updatedAt: new Date().toISOString() }
      try {
        await idb.put('ram', { ...record, id: studentId, updatedBy: user.id } as RamReport & { id: string })
      } catch (e) {
        if (/student_ram_reports|schema cache|does not exist/i.test(e instanceof Error ? e.message : '')) throw new Error("RAM raporu kurulmamış: '013_ram_reports.sql' dosyasını çalıştırın.")
        throw e
      }
      setRamAll(list => [...list.filter(r => r.studentId !== studentId), record])
      await log('rehberlik', 'RAM raporu kaydedildi', `${student.name} · bitiş ${input.endDate}`)
    },

    setStudentCategories: async (studentId, categories) => {
      const user = requireMe()
      if (user.role !== 'admin' && user.role !== 'counselor') throw new Error('Öğrencinin derslerini yalnızca müdür ve rehberlik düzenleyebilir.')
      const list = Array.from(new Set(categories)).filter(c => CATEGORY_NAMES.includes(c))
      await invokeAccount({ action: 'setStudentCategories', studentId, categories: list })
      setStudents(all => all.map(s => (s.id === studentId ? { ...s, categories: list } : s)))
    },

    deleteRamReport: async studentId => {
      const user = requireMe()
      if (user.role !== 'admin' && user.role !== 'counselor') throw new Error('RAM raporunu yalnızca müdür ve rehberlik düzenleyebilir.')
      const student = students.find(s => s.id === studentId)
      const { error } = await supabase.from('student_ram_reports').delete().eq('student_id', studentId)
      if (error) throw new Error(error.message)
      setRamAll(list => list.filter(r => r.studentId !== studentId))
      await log('rehberlik', 'RAM raporu silindi', student?.name ?? '')
    },

    addSession: async input => {
      const user = requireMe()
      const { students: allStudents, sessions: allSessions } = latest.current
      const student = allStudents.find(s => s.id === input.studentId)
      if (user.role !== 'teacher' || !canAccessStudent(user, student)) throw new Error('Bu öğrenci için seans girme yetkiniz yok.')
      if (input.modules.length === 0) throw new Error('En az bir modül seçin.')
      if (input.modules.length > MAX_MODULES_PER_SESSION) throw new Error(`Bir seansta en fazla ${MAX_MODULES_PER_SESSION} modül seçebilirsiniz.`)
      const used = allSessions.filter(
        s => s.studentId === student.id && s.teacherId === user.id && !s.archived && monthKeyOf(s.createdAt) === currentMonthKey()
      ).length
      if (isLimited(student) && used >= MONTHLY_SESSION_LIMIT) throw new Error(`${student.name} bu ay sizin branşınızda ${MONTHLY_SESSION_LIMIT} seans sınırına ulaştı.`)

      const sessionId = uid('se')
      const messageId = uid('m')
      const files = await storeMedia(input.files, user, student.id, { sessionId, messageId })
      const now = new Date().toISOString()
      const session: Session = {
        id: sessionId,
        studentId: student.id,
        teacherId: user.id,
        modules: input.modules,
        progress: Math.max(0, Math.min(100, Math.round(input.progress))),
        homework: input.homework.trim(),
        developmentNote: input.developmentNote.trim(),
        lessonNote: input.lessonNote.trim(),
        createdAt: now,
      }
      const notice: Message = {
        id: messageId,
        studentId: student.id,
        senderId: user.id,
        senderName: user.name,
        senderRole: 'teacher',
        text: '',
        createdAt: now,
        readBy: [user.id],
        mediaIds: files.map(f => f.id),
        sessionId,
      }
      await idb.put('sessions', session)
      await idb.put('messages', notice)
      setSessions(list => [session, ...list])
      setMessages(list => [...list, notice])
      await log('seans', 'Seans kaydedildi', `${student.name} · ${input.modules.map(m => m.name).join(', ')}`)
      if (files.length) await log('medya', 'Medya veliye gönderildi', `${student.name} · ${files.length} dosya (${files.map(f => f.name).join(', ').slice(0, 80)})`)
      return session
    },

    setHomeworkStatus: async (sessionId, status) => {
      const user = requireMe()
      const { students: allStudents, sessions: allSessions } = latest.current
      const session = allSessions.find(s => s.id === sessionId)
      const student = allStudents.find(s => s.id === session?.studentId)
      if (!session || user.role !== 'parent' || student?.parentId !== user.id) throw new Error('Bu işlem için yetkiniz yok.')
      const changed = session.homeworkStatus !== status
      const updated: Session = { ...session, homeworkStatus: status }
      await idb.put('sessions', updated)
      setSessions(list => list.map(s => (s.id === sessionId ? updated : s)))
      if (changed) {
        // Veli bildirimi: konuşmaya otomatik mesaj düşer; ilgili öğretmen, yönetici ve rehber okunmamış olarak görür.
        const note: Message = {
          id: uid('m'),
          studentId: student.id,
          senderId: user.id,
          senderName: user.name,
          senderRole: 'parent',
          toTeacherId: session.teacherId,
          text: `${status === 'done' ? '✅ Ev çalışması yapıldı' : '⏳ Ev çalışması yapılamadı'}: ${session.homework.slice(0, 120)}`,
          createdAt: new Date().toISOString(),
          readBy: [user.id],
          mediaIds: [],
        }
        await idb.put('messages', note)
        setMessages(list => [...list, note])
      }
      await log('seans', status === 'done' ? 'Ev çalışması yapıldı' : 'Ev çalışması yapılamadı', student.name)
    },

    addGuidance: async input => {
      const user = requireMe()
      if (user.role !== 'counselor' && user.role !== 'admin') throw new Error('Rehberlik kaydı yalnızca rehber veya yönetici tarafından girilebilir.')
      const student = latest.current.students.find(s => s.id === input.studentId)
      if (!canAccessStudent(user, student)) throw new Error('Öğrenci bulunamadı.')
      const note = input.note.trim()
      if (!note) throw new Error('Not boş olamaz.')
      const record: GuidanceNote = {
        id: uid('gd'),
        studentId: student.id,
        authorId: user.id,
        authorName: user.name,
        kind: input.kind,
        note,
        followUpDate: input.followUpDate || undefined,
        followUpDone: input.followUpDate ? false : undefined,
        sharedWithParent: input.sharedWithParent,
        sharedWithTeachers: input.sharedWithTeachers,
        createdAt: new Date().toISOString(),
      }
      await idb.put('guidance', record)
      setGuidanceAll(list => [record, ...list])
      await log('rehberlik', 'Rehberlik kaydı eklendi', `${student.name} · ${note.slice(0, 80)}`)
    },

    completeGuidance: async id => {
      const user = requireMe()
      if (user.role !== 'counselor' && user.role !== 'admin') throw new Error('Bu işlem için yetkiniz yok.')
      const target = guidanceAll.find(g => g.id === id)
      if (!target) return
      const updated = { ...target, followUpDone: true }
      await idb.put('guidance', updated)
      setGuidanceAll(list => list.map(g => (g.id === id ? updated : g)))
      await log('rehberlik', 'Takip tamamlandı', target.note.slice(0, 80))
    },
  }
}

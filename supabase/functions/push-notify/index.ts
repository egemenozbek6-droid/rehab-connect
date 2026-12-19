// Adım Adım · Anlık bildirim gönderici (Supabase Edge Function, Deno)
// İki yoldan çağrılır (ikisi de x-webhook-secret başlığıyla korunur):
//   1) Veritabanı tetikleyicileri (supabase/scripts/push_webhooks_ve_cron.sql): yeni mesaj, ders, randevu, duyuru, özel mesaj
//   2) ?mode=reminders → pg_cron her 15 dakikada çağırır: randevu hatırlatmaları (akşam 18:30 / sabah 08:00 / 1 saat kala), ev çalışması, haftalık özet
// Veli seans onayı (012_appointment_confirmation.sql):
//   "Geleceğiz" → kimseye push yok · "Gelemeyeceğiz" → yönetici + ilgili öğretmen (rehberliğe gitmez)
//   Aynı öğrenci takvim ayında 2. kez iptal ederse → rehberlik + yönetici (ayda bir kez)
// PR 2 (013_ram_reports.sql):
//   RAM raporu süre takibi → her gün 09:00–09:44 penceresinde: yöneticiye TEK özet push (yalnızca yeni aşamaya girenler),
//   veliye isimsiz genel hatırlatma (45 gün / 15 gün kala ve yeni dolanlar). push_log ile aynı aşama iki kez gitmez.
//   Randevu tarihi/saati değişince veli cevabı veritabanında sıfırlanır; veliye "zamanı değişti" bildirimi yine gider.
// Bildirim metni bilerek geneldir: çocuğun adı ve mesaj içeriği bildirime konmaz (KVKK aydınlatma metniyle uyumlu).
// Dağıtım:  supabase functions deploy push-notify --no-verify-jwt
// Gizli değerler: supabase secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:... PUSH_WEBHOOK_SECRET=...
import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const SECRET = Deno.env.get('PUSH_WEBHOOK_SECRET') ?? ''
webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT') ?? 'mailto:admin@example.com', Deno.env.get('VAPID_PUBLIC_KEY')!, Deno.env.get('VAPID_PRIVATE_KEY')!)

type Payload = { title: string; body: string; tag?: string; url?: string }
type Row = Record<string, any>

const chunk = <T,>(list: T[], size = 100): T[][] => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, i * size + size))
const uniq = <T,>(list: T[]) => [...new Set(list)]

async function sendTo(userIds: string[], payload: Payload) {
  const ids = uniq(userIds.filter(Boolean))
  if (!ids.length) return 0
  let sent = 0
  for (const part of chunk(ids)) {
    // Hesabı kapatılmış (arşivli) kişilere bildirim gitmez
    const { data: active } = await db.from('profiles').select('id').in('id', part).eq('archived', false)
    const okIds = (active ?? []).map((r: Row) => r.id as string)
    if (!okIds.length) continue
    const { data: subs } = await db.from('push_subscriptions').select('id, endpoint, p256dh, auth').in('user_id', okIds)
    for (const s of subs ?? []) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ url: '/', ...payload }), { TTL: 60 * 60 * 24 })
        sent++
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode
        if (code === 404 || code === 410) await db.from('push_subscriptions').delete().eq('id', s.id)
      }
    }
  }
  return sent
}

async function sendAll(payload: Payload) {
  const ids: string[] = []
  for (let from = 0; ; from += 1000) {
    const { data } = await db.from('push_subscriptions').select('user_id').range(from, from + 999)
    ids.push(...(data ?? []).map((r: Row) => r.user_id))
    if (!data || data.length < 1000) break
  }
  return sendTo(ids, payload)
}

/** Aynı hatırlatma iki kez gitmesin: push_log'a yazılabilirse gönder. */
async function claim(userId: string, kind: string, ref: string) {
  const { error } = await db.from('push_log').insert({ user_id: userId, kind, ref })
  return !error
}

/** Çok sayıda kaydı tek seferde talep eder; yalnızca YENİ yazılan (daha önce gönderilmemiş) ref'leri döndürür. */
async function claimMany(userId: string, kind: string, refs: string[]) {
  const fresh: string[] = []
  for (const part of chunk(uniq(refs), 500)) {
    const { data, error } = await db.from('push_log').upsert(part.map(ref => ({ user_id: userId, kind, ref })), { onConflict: 'user_id,kind,ref', ignoreDuplicates: true }).select('ref')
    if (error) throw new Error(`push_log: ${error.message}`)
    fresh.push(...(data ?? []).map((r: Row) => r.ref as string))
  }
  return fresh
}

const parentOf = async (studentId: string) => (await db.from('students').select('parent_id').eq('id', studentId).maybeSingle()).data?.parent_id as string | undefined
const teachersOf = async (studentId: string) => ((await db.from('student_teachers').select('teacher_id').eq('student_id', studentId)).data ?? []).map((r: Row) => r.teacher_id as string)
const admins = async () => ((await db.from('profiles').select('id').eq('role', 'admin').eq('archived', false)).data ?? []).map((r: Row) => r.id as string)
const counselors = async () => ((await db.from('profiles').select('id').eq('role', 'counselor').eq('archived', false)).data ?? []).map((r: Row) => r.id as string)

/** Birçok öğrencinin velisini tek sorguda getirir (öğrenci id → veli id). */
async function parentsOf(studentIds: string[]) {
  const map = new Map<string, string>()
  for (const part of chunk(uniq(studentIds))) {
    const { data } = await db.from('students').select('id, parent_id').in('id', part)
    for (const s of data ?? []) map.set(s.id as string, s.parent_id as string)
  }
  return map
}

/** Her alıcıya, her kayıt için bir kez gönderir (push_log ile tekilleştirme). */
async function sendOnce(userIds: string[], kind: string, ref: string, payload: Payload) {
  let sent = 0
  for (const id of uniq(userIds.filter(Boolean))) if (await claim(id, kind, ref)) sent += await sendTo([id], payload)
  return sent
}

/** "Gelemeyeceğiz" sonrası: yönetici + ilgili öğretmen anında; ayda 2+ iptalde rehberlik + yönetici. */
async function onNotComing(r: Row) {
  // Bildirim metni bilerek geneldir (çocuğun adı ve sebep bildirime konmaz; ayrıntı uygulamada).
  await sendOnce([...(await admins()), r.teacher_id], 'appt-no', r.id, { title: 'Randevu cevabı', body: 'Bir veli randevuya gelemeyeceğini bildirdi.', tag: 'appt-resp' })

  // Takvim ayı (randevu tarihine göre): aynı öğrencinin iptal sayısı
  const month = String(r.appt_date).slice(0, 7)
  const [y, m] = month.split('-').map(Number)
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`
  const { count } = await db.from('appointments').select('id', { count: 'exact', head: true })
    .eq('student_id', r.student_id).eq('parent_response', 'not_coming').eq('archived', false).gte('appt_date', `${month}-01`).lt('appt_date', next)
  if ((count ?? 0) >= 2) {
    await sendOnce([...(await counselors()), ...(await admins())], 'cancel-2x', `${r.student_id}:${month}`, { title: 'Sık iptal', body: 'Bir öğrenci bu ay ikinci kez randevu iptal etti. Dikkat panelinden bakabilirsiniz.', tag: 'appt-2x' })
  }
}

async function onWebhook(body: { type: string; table: string; record: Row; old_record: Row | null }) {
  const r = body.record
  if (!r) return
  const t = body.table
  if (t === 'messages' && body.type === 'INSERT') {
    if (r.archived) return
    const parent = await parentOf(r.student_id)
    let to: string[] = []
    if (!r.channel) to = r.sender_role === 'parent' ? (r.to_teacher_id ? [r.to_teacher_id] : await teachersOf(r.student_id)) : parent ? [parent] : []
    else if (!r.staff_teacher_id) to = r.sender_role === 'parent' ? await admins() : parent ? [parent] : []
    else to = r.sender_role === 'admin' ? [r.staff_teacher_id] : await admins()
    await sendTo(to.filter(id => id !== r.sender_id), { title: 'Yeni mesaj', body: 'Uygulamada yeni bir mesajınız var.', tag: 'msg' })
  } else if (t === 'sessions' && body.type === 'INSERT') {
    const parent = await parentOf(r.student_id)
    if (parent) await sendTo([parent], { title: 'Yeni ders kaydı', body: r.homework ? 'Ders kaydedildi. Evde yapılacak çalışma var.' : 'Ders kaydedildi.', tag: 'session' })
  } else if (t === 'appointments') {
    const parent = await parentOf(r.student_id)
    if (!parent || r.archived) return
    if (body.type === 'INSERT') await sendTo([parent], { title: 'Yeni randevu', body: 'Yeni bir randevunuz oluşturuldu.', tag: 'appt' })
    else if (body.type === 'UPDATE' && body.old_record) {
      const o = body.old_record
      const moved = o.appt_date !== r.appt_date || o.appt_time !== r.appt_time
      const cancelled = o.status !== 'cancelled' && r.status === 'cancelled'
      // Önce "zaman değişti / iptal": 013 tetikleyicisi tarih-saat değişince veli cevabını da sıfırlar,
      // bu yüzden cevap değişimi kontrolü bunun önüne geçmemeli (veli yine haberdar edilir).
      if (moved || cancelled) {
        await sendTo([parent], { title: 'Randevu güncellendi', body: cancelled ? 'Bir randevunuz iptal edildi.' : 'Bir randevunuzun zamanı değişti.', tag: 'appt' })
        return
      }
      // "Geleceğiz" → kimseye bildirim yok (takvimde yeşil tik görünür); "Gelemeyeceğiz" → yönetici + öğretmen
      if (o.parent_response !== r.parent_response && r.parent_response === 'not_coming') await onNotComing(r)
    }
  } else if (t === 'announcements' && body.type === 'INSERT') {
    await sendAll({ title: 'Yeni duyuru', body: 'Kurumdan yeni bir duyuru var.', tag: 'ann' })
  } else if (t === 'direct_messages' && body.type === 'INSERT') {
    await sendTo([r.recipient_id], { title: 'Yeni özel mesaj', body: 'Uygulamada yeni bir özel mesajınız var.', tag: 'dm' })
  }
}

// Türkiye UTC+3 (yaz saati uygulaması yok)
async function reminders() {
  const now = new Date()
  const ist = new Date(now.getTime() + 3 * 3600_000)
  const today = ist.toISOString().slice(0, 10)
  const hour = ist.getUTCHours()
  const nowMin = hour * 60 + ist.getUTCMinutes()
  const tomorrow = new Date(ist.getTime() + 86400_000).toISOString().slice(0, 10)
  const out = { eve: 0, morning: 0, hourBefore: 0, homework: 0, weekly: 0, ramAdmin: 0, ramParents: 0 }

  // 1) Akşam 18:30: yarınki TÜM planlı randevular için veliye tek bildirim (veli başına günde bir)
  //    Cron her 15 dk çalıştığı için 18:30–19:14 penceresi; push_log aynı veliye ikinci kez gitmesini önler.
  if (nowMin >= 18 * 60 + 30 && nowMin < 19 * 60 + 15) {
    const { data } = await db.from('appointments').select('id, student_id').eq('appt_date', tomorrow).eq('status', 'planned').eq('archived', false)
    const parents = await parentsOf((data ?? []).map((a: Row) => a.student_id as string))
    for (const parent of uniq([...parents.values()])) {
      if (await claim(parent, 'appt-eve', tomorrow)) out.eve += await sendTo([parent], { title: 'Yarın randevunuz var', body: 'Lütfen uygulamadan "Geliyoruz" veya "Gelemeyeceğiz" olarak yanıtlayın.', tag: 'appt-eve' })
    }
  }
  // 2) Sabah 08:00: bugünkü randevulardan hâlâ YANITSIZ olanların velilerine ikinci hatırlatma (08:00–08:44)
  if (nowMin >= 8 * 60 && nowMin < 8 * 60 + 45) {
    const { data } = await db.from('appointments').select('id, student_id, appt_time').eq('appt_date', today).eq('status', 'planned').eq('archived', false).is('parent_response', null)
    const upcoming = (data ?? []).filter((a: Row) => { const [h, m] = String(a.appt_time).split(':').map(Number); return h * 60 + m > nowMin })
    const parents = await parentsOf(upcoming.map((a: Row) => a.student_id as string))
    for (const parent of uniq([...parents.values()])) {
      if (await claim(parent, 'appt-am', today)) out.morning += await sendTo([parent], { title: 'Randevu yanıtı bekleniyor', body: 'Bugünkü randevunuz için henüz yanıt vermediniz. Lütfen uygulamadan yanıtlayın.', tag: 'appt-am' })
    }
  }
  // 3) Yaklaşık 1 saat kala (45–75 dk). Veli "Gelemeyeceğiz" demişse ne veliye ne öğretmene gönderilir.
  const { data: todays } = await db.from('appointments').select('id, student_id, teacher_id, appt_time, parent_response').eq('appt_date', today).eq('status', 'planned').eq('archived', false)
  for (const a of todays ?? []) {
    const [h, m] = String(a.appt_time).split(':').map(Number)
    const diff = h * 60 + m - nowMin
    if (diff < 45 || diff > 75) continue
    // Veli "Gelemeyeceğiz" demişse seans gerçekleşmeyecek: ne veliye ne öğretmene "1 saat kala" gider.
    if (a.parent_response === 'not_coming') continue
    const parent = await parentOf(a.student_id)
    if (parent && (await claim(parent, 'appt-hour', a.id))) out.hourBefore += await sendTo([parent], { title: 'Randevu yaklaşıyor', body: 'Yaklaşık bir saat sonra randevunuz var.', tag: 'appt-' + a.id })
    if (await claim(a.teacher_id, 'appt-hour-t', a.id)) await sendTo([a.teacher_id], { title: 'Seans yaklaşıyor', body: 'Yaklaşık bir saat sonra seansınız var.', tag: 'appt-t-' + a.id })
  }
  // 4) Yapılmamış/işaretlenmemiş ev çalışması: 1–2 gün önceki dersler, akşam 17:00–20:00
  if (hour >= 17 && hour < 20) {
    const from = new Date(now.getTime() - 48 * 3600_000).toISOString()
    const to = new Date(now.getTime() - 24 * 3600_000).toISOString()
    const { data } = await db.from('sessions').select('id, student_id, homework').gte('created_at', from).lte('created_at', to).is('homework_status', null).eq('archived', false)
    for (const s of (data ?? []).filter((x: Row) => x.homework)) {
      const parent = await parentOf(s.student_id)
      if (parent && (await claim(parent, 'hw', s.id))) out.homework += await sendTo([parent], { title: 'Ev çalışması', body: 'Evde yapılacak çalışma sizi bekliyor. Yaptıysanız uygulamadan işaretleyebilirsiniz.', tag: 'hw' })
    }
  }
  // 5) Haftalık özet: pazar 18:00–20:00
  if (ist.getUTCDay() === 0 && hour >= 18 && hour < 20) {
    const since = new Date(now.getTime() - 7 * 86400_000).toISOString()
    const { data } = await db.from('sessions').select('student_id').gte('created_at', since).eq('archived', false)
    const studentIds = uniq((data ?? []).map((s: Row) => s.student_id as string))
    const parents: string[] = []
    for (const part of chunk(studentIds)) {
      const { data: kids } = await db.from('students').select('parent_id').in('id', part)
      parents.push(...(kids ?? []).map((k: Row) => k.parent_id as string))
    }
    for (const parent of uniq(parents)) {
      if (await claim(parent, 'weekly', today)) out.weekly += await sendTo([parent], { title: 'Haftalık özet hazır', body: 'Bu haftanın özetini uygulamadan görebilirsiniz.', tag: 'weekly' })
    }
  }
  // 6) RAM raporu süre takibi: her gün 09:00–09:44 (cron 15 dk'da bir çalışır; push_log tekrarı önler)
  if (nowMin >= 9 * 60 && nowMin < 9 * 60 + 45) {
    const ram = await ramReminders(today)
    out.ramAdmin = ram.admin
    out.ramParents = ram.parents
  }
  return out
}

// ───────────── RAM raporu süre takibi ─────────────
type RamStage = 'd45' | 'd15' | 'expired'
const DAY_MS = 86_400_000
const dayNum = (d: string) => Math.floor(Date.parse(String(d).slice(0, 10) + 'T00:00:00Z') / DAY_MS)
/** Kalan güne göre aşama: süresi dolmuş (<0), 15 gün içinde (0–15), 45 gün içinde (16–45). Src/lib/ram.ts ile aynı kural. */
const ramStage = (daysLeft: number): RamStage | null => (daysLeft < 0 ? 'expired' : daysLeft <= 15 ? 'd15' : daysLeft <= 45 ? 'd45' : null)
const STAGE_RANK: Record<RamStage, number> = { expired: 3, d15: 2, d45: 1 }
// Veliye, import ile gelen ESKİ dolmuş raporlar için toplu bildirim gitmesin: yalnızca son 7 günde dolanlar bildirilir.
const PARENT_EXPIRED_WINDOW_DAYS = 7

async function ramReminders(today: string) {
  const out = { admin: 0, parents: 0 }
  const reports: { student_id: string; end_date: string }[] = []
  for (let from = 0; ; from += 1000) {
    const { data } = await db.from('student_ram_reports').select('student_id, end_date').range(from, from + 999)
    reports.push(...((data ?? []) as { student_id: string; end_date: string }[]))
    if (!data || data.length < 1000) break
  }
  if (!reports.length) return out

  // Arşivlenmiş öğrenciler hariç
  const activeIds = new Set<string>()
  for (const part of chunk(reports.map(r => r.student_id))) {
    const { data } = await db.from('students').select('id').in('id', part).eq('archived', false)
    for (const s of data ?? []) activeIds.add(s.id as string)
  }
  const todayNum = dayNum(today)
  const staged = reports
    .filter(r => activeIds.has(r.student_id))
    .map(r => { const daysLeft = dayNum(r.end_date) - todayNum; return { studentId: r.student_id, endDate: String(r.end_date).slice(0, 10), daysLeft, stage: ramStage(daysLeft) } })
    .filter((r): r is typeof r & { stage: RamStage } => r.stage !== null)
  if (!staged.length) return out
  const refOf = (r: { studentId: string; endDate: string; stage: RamStage }) => `${r.studentId}:${r.endDate}:${r.stage}`

  // Yönetici: yalnızca bu aşamaya YENİ girenlerden tek özet (çocuk adı yok; ayrıntı Dikkat panelinde)
  for (const admin of await admins()) {
    const fresh = new Set(await claimMany(admin, 'ram-a', staged.map(refOf)))
    if (!fresh.size) continue
    const count = (st: RamStage) => staged.filter(r => r.stage === st && fresh.has(refOf(r))).length
    const parts = [
      count('expired') ? `süresi dolan: ${count('expired')}` : '',
      count('d15') ? `15 gün içinde bitecek: ${count('d15')}` : '',
      count('d45') ? `45 gün içinde bitecek: ${count('d45')}` : '',
    ].filter(Boolean)
    out.admin += await sendTo([admin], { title: 'RAM raporu süre takibi', body: `${parts.join(' · ')}. Ayrıntı için Dikkat paneline bakın.`, tag: 'ram-admin' })
  }

  // Veli: çocuk adı geçmeden genel hatırlatma; veli başına tek bildirim (kardeşlerde en acil aşama)
  const candidates = staged.filter(r => r.stage !== 'expired' || r.daysLeft >= -PARENT_EXPIRED_WINDOW_DAYS)
  const parentOfStudent = await parentsOf(candidates.map(r => r.studentId))
  const byParent = new Map<string, typeof candidates>()
  for (const r of candidates) {
    const pid = parentOfStudent.get(r.studentId)
    if (pid) byParent.set(pid, [...(byParent.get(pid) ?? []), r])
  }
  const BODY: Record<RamStage, string> = {
    d45: 'RAM raporunuzun bitiş tarihi yaklaşıyor. Yenileme için kurumla iletişime geçebilirsiniz.',
    d15: 'RAM raporunuzun süresi 15 gün içinde doluyor. Lütfen yenileme için kurumla görüşün.',
    expired: 'RAM raporunuzun süresi dolmuş görünüyor. Lütfen kurumla görüşün.',
  }
  for (const [parent, list] of byParent) {
    const fresh = new Set(await claimMany(parent, 'ram-p', list.map(refOf)))
    const mine = list.filter(r => fresh.has(refOf(r)))
    if (!mine.length) continue
    const worst = mine.reduce((a, b) => (STAGE_RANK[b.stage] > STAGE_RANK[a.stage] ? b : a)).stage
    out.parents += await sendTo([parent], { title: 'Rapor hatırlatması', body: BODY[worst], tag: 'ram' })
  }
  return out
}

Deno.serve(async req => {
  if (!SECRET || req.headers.get('x-webhook-secret') !== SECRET) return new Response('unauthorized', { status: 401 })
  try {
    const url = new URL(req.url)
    if (url.searchParams.get('mode') === 'reminders') return Response.json({ ok: true, ...(await reminders()) })
    await onWebhook(await req.json())
    return Response.json({ ok: true })
  } catch (e) {
    console.error(e)
    return Response.json({ ok: false, error: String(e) }, { status: 500 })
  }
})

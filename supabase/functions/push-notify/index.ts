// Adım Adım · Anlık bildirim gönderici (Supabase Edge Function, Deno)
// İki yoldan çağrılır (ikisi de x-webhook-secret başlığıyla korunur):
//   1) Veritabanı tetikleyicileri (supabase/scripts/push_webhooks_ve_cron.sql): yeni mesaj, ders, randevu, duyuru, özel mesaj
//   2) ?mode=reminders → pg_cron her 15 dakikada çağırır: randevu hatırlatması, ev çalışması, haftalık özet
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
    const { data: subs } = await db.from('push_subscriptions').select('id, endpoint, p256dh, auth').in('user_id', part)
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

const parentOf = async (studentId: string) => (await db.from('students').select('parent_id').eq('id', studentId).maybeSingle()).data?.parent_id as string | undefined
const teachersOf = async (studentId: string) => ((await db.from('student_teachers').select('teacher_id').eq('student_id', studentId)).data ?? []).map((r: Row) => r.teacher_id as string)
const admins = async () => ((await db.from('profiles').select('id').eq('role', 'admin').eq('archived', false)).data ?? []).map((r: Row) => r.id as string)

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
      if (o.parent_response !== r.parent_response) {
        if (r.parent_response === 'not_coming') await sendTo([r.teacher_id], { title: 'Randevu cevabı', body: 'Bir veli randevuya gelemeyeceğini bildirdi.', tag: 'appt-resp' })
        return
      }
      const moved = o.appt_date !== r.appt_date || o.appt_time !== r.appt_time
      const cancelled = o.status !== 'cancelled' && r.status === 'cancelled'
      if (moved || cancelled) await sendTo([parent], { title: 'Randevu güncellendi', body: cancelled ? 'Bir randevunuz iptal edildi.' : 'Bir randevunuzun zamanı değişti.', tag: 'appt' })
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
  const out = { dayBefore: 0, hourBefore: 0, homework: 0, weekly: 0 }

  // 1) Yarınki randevular: akşam 18:00–21:00 arası, bir kez
  if (hour >= 18 && hour < 21) {
    const { data } = await db.from('appointments').select('id, student_id').eq('appt_date', tomorrow).eq('status', 'planned').eq('archived', false)
    for (const a of data ?? []) {
      const parent = await parentOf(a.student_id)
      if (parent && (await claim(parent, 'appt-day', a.id))) out.dayBefore += await sendTo([parent], { title: 'Yarın randevunuz var', body: 'Yarınki randevunuzu uygulamadan görebilirsiniz.', tag: 'appt-' + a.id })
    }
  }
  // 2) Yaklaşık 1 saat kala (45–75 dk)
  const { data: todays } = await db.from('appointments').select('id, student_id, teacher_id, appt_time').eq('appt_date', today).eq('status', 'planned').eq('archived', false)
  for (const a of todays ?? []) {
    const [h, m] = String(a.appt_time).split(':').map(Number)
    const diff = h * 60 + m - nowMin
    if (diff < 45 || diff > 75) continue
    const parent = await parentOf(a.student_id)
    if (parent && (await claim(parent, 'appt-hour', a.id))) out.hourBefore += await sendTo([parent], { title: 'Randevu yaklaşıyor', body: 'Yaklaşık bir saat sonra randevunuz var.', tag: 'appt-' + a.id })
    if (await claim(a.teacher_id, 'appt-hour-t', a.id)) await sendTo([a.teacher_id], { title: 'Seans yaklaşıyor', body: 'Yaklaşık bir saat sonra seansınız var.', tag: 'appt-t-' + a.id })
  }
  // 3) Yapılmamış/işaretlenmemiş ev çalışması: 1–2 gün önceki dersler, akşam 17:00–20:00
  if (hour >= 17 && hour < 20) {
    const from = new Date(now.getTime() - 48 * 3600_000).toISOString()
    const to = new Date(now.getTime() - 24 * 3600_000).toISOString()
    const { data } = await db.from('sessions').select('id, student_id, homework').gte('created_at', from).lte('created_at', to).is('homework_status', null).eq('archived', false)
    for (const s of (data ?? []).filter((x: Row) => x.homework)) {
      const parent = await parentOf(s.student_id)
      if (parent && (await claim(parent, 'hw', s.id))) out.homework += await sendTo([parent], { title: 'Ev çalışması', body: 'Evde yapılacak çalışma sizi bekliyor. Yaptıysanız uygulamadan işaretleyebilirsiniz.', tag: 'hw' })
    }
  }
  // 4) Haftalık özet: pazar 18:00–20:00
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

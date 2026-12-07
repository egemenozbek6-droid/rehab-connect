// Adım Adım · Hesap açma (Supabase Edge Function)
// Yetki: müdür ve rehber veli/öğrenci kaydı açar; öğretmen/rehber/yönetici hesabını yalnızca müdür açar.
// Gizli anahtarlar (SUPABASE_SERVICE_ROLE_KEY vb.) Supabase tarafından fonksiyona otomatik verilir; kimseyle paylaşılmaz.
import { createClient } from 'jsr:@supabase/supabase-js@2'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
const fail = (message: string, status = 400) => json({ error: message }, status)

// Karışıklığa yol açan karakterler (0/O, 1/l/I) yok
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
function makePassword(length = 8) {
  const bytes = crypto.getRandomValues(new Uint8Array(length))
  return Array.from(bytes, b => ALPHABET[b % ALPHABET.length]).join('')
}
// Telefondan giriş adı: son 10 hane + sahte alan adı (e-postası olmayan veliler için). İstemcideki phoneLogin.ts ile aynı kural.
const phoneToEmail = (phone: string) => `${phone.replace(/\D/g, '').slice(-10)}@veli.local`

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return fail('Geçersiz istek.', 405)

  const url = Deno.env.get('SUPABASE_URL')!
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

  // 1) Çağıran kim? Belirteci sunucuda doğrula, rolünü profilden oku.
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  const { data: auth } = await admin.auth.getUser(token)
  if (!auth?.user) return fail('Oturum geçersiz. Lütfen yeniden giriş yapın.', 401)
  const { data: caller, error: callerErr } = await admin.from('profiles').select('role, name, archived').eq('id', auth.user.id).maybeSingle()
  if (callerErr) {
    // Yetki sorunu değil, sunucunun profil tablosunu okuyamaması (genelde tablo izni eksik). Gerçek nedeni göster.
    console.error('profil okunamadı:', callerErr.message)
    return fail(`Sunucu hatası: profil okunamadı (${callerErr.message}).`, 500)
  }
  if (!caller || caller.archived || !['admin', 'counselor'].includes(caller.role)) return fail('Bu işlem için yetkiniz yok.', 403)

  let body: Record<string, any>
  try { body = await req.json() } catch { return fail('İstek okunamadı.') }
  const action = String(body.action ?? '')
  const clean = (v: unknown) => String(v ?? '').trim()

  // Denetim kaydı: id ve at açıkça verilir; hata olursa sessizce yutulmaz (Supabase → Edge Functions → Logs'ta görünür).
  const audit = async (detail: string, actionName: string) => {
    const { error } = await admin.from('audit_log').insert({
      id: `log-${crypto.randomUUID()}`, at: new Date().toISOString(),
      actor_id: auth.user.id, actor_name: caller.name, actor_role: caller.role, category: 'yonetim', action: actionName, detail,
    })
    if (error) console.error('audit_log yazılamadı:', error.message)
  }

  // Öğrenci + öğretmen atamaları (veli zaten var)
  async function addStudent(parentId: string, s: Record<string, any>) {
    const name = clean(s?.name)
    const age = Number(s?.age)
    if (!name || !Number.isFinite(age) || age < 0 || age > 30) throw new Error('Öğrenci adı ve yaşını kontrol edin.')
    const teacherIds = [...new Set([clean(s?.teacherId), ...((s?.teacherIds ?? []) as string[]).map(clean)].filter(Boolean))]
    if (teacherIds.length) {
      const { data: ok } = await admin.from('profiles').select('id').in('id', teacherIds).eq('role', 'teacher').eq('archived', false)
      if ((ok?.length ?? 0) !== teacherIds.length) throw new Error('Seçilen öğretmenlerden biri geçersiz.')
    }
    const { data: student, error } = await admin.from('students').insert({ name, age: Math.round(age), parent_id: parentId, kind: s?.kind === 'private' ? 'private' : 'official' }).select('id').single()
    if (error) throw new Error(error.message)
    if (teacherIds.length) {
      const { error: linkErr } = await admin.from('student_teachers').insert(teacherIds.map((t, i) => ({ student_id: student.id, teacher_id: t, is_primary: i === 0 })))
      if (linkErr) { await admin.from('students').delete().eq('id', student.id); throw new Error(linkErr.message) }
    }
    return { id: student.id as string, name }
  }

  // Giriş hesabı + profil
  async function createUser(role: string, name: string, loginEmail: string, phone: string, title: string, password: string) {
    const { data, error } = await admin.auth.admin.createUser({ email: loginEmail, password, email_confirm: true })
    if (error || !data.user) {
      throw new Error(/already|registered|exists/i.test(error?.message ?? '') ? 'Bu telefon/e-posta ile kayıtlı bir hesap zaten var. Kardeş eklemek için "Kayıtlı veliye öğrenci ekle"yi kullanın.' : (error?.message ?? 'Hesap açılamadı.'))
    }
    const { error: profErr } = await admin.from('profiles').insert({ id: data.user.id, role, name, email: loginEmail, phone: phone || null, title: title || null })
    if (profErr) { await admin.auth.admin.deleteUser(data.user.id); throw new Error(profErr.message) }
    return data.user.id
  }

  try {
    if (action === 'createParent') {
      const name = clean(body.name)
      const phone = clean(body.phone)
      const email = clean(body.email).toLowerCase()
      if (!name || name.length > 120) return fail('Veli adını yazın.')
      if (email && !/^\S+@\S+\.\S+$/.test(email)) return fail('Geçerli bir e-posta yazın ya da boş bırakıp telefon girin.')
      if (!email && phone.replace(/\D/g, '').length < 10) return fail('Telefon numarası (en az 10 hane) ya da e-posta yazın.')
      const loginEmail = email || phoneToEmail(phone)
      const password = clean(body.password) || makePassword()
      if (password.length < 8) return fail('Şifre en az 8 karakter olmalı.')
      const parentId = await createUser('parent', name, loginEmail, phone, '', password)
      let student: { id: string; name: string } | null = null
      if (body.student) {
        try { student = await addStudent(parentId, body.student) } catch (e) { await admin.from('students').delete().eq('parent_id', parentId); await admin.from('profiles').delete().eq('id', parentId); await admin.auth.admin.deleteUser(parentId); throw e }
      }
      await audit(`${name}${student ? ` · ${student.name}` : ''}`, 'Yeni veli kaydı açıldı')
      return json({ ok: true, parentId, studentId: student?.id ?? null, username: email || phone.replace(/\D/g, '').slice(-10), password })
    }

    if (action === 'addStudent') {
      const parentId = clean(body.parentId)
      const { data: parent } = await admin.from('profiles').select('id, name').eq('id', parentId).eq('role', 'parent').single()
      if (!parent) return fail('Veli bulunamadı.')
      const student = await addStudent(parentId, body.student)
      await audit(`${student.name} · veli: ${parent.name}`, 'Yeni öğrenci eklendi')
      return json({ ok: true, studentId: student.id })
    }

    if (action === 'createStaff') {
      if (caller.role !== 'admin') return fail('Personel hesabını yalnızca müdür açabilir.', 403)
      const role = clean(body.role)
      if (!['teacher', 'counselor', 'admin'].includes(role)) return fail('Rol geçersiz.')
      const name = clean(body.name)
      const email = clean(body.email).toLowerCase()
      if (!name || !/^\S+@\S+\.\S+$/.test(email)) return fail('Ad ve geçerli bir e-posta yazın.')
      const password = clean(body.password) || makePassword(10)
      if (password.length < 8) return fail('Şifre en az 8 karakter olmalı.')
      await createUser(role, name, email, clean(body.phone), clean(body.title), password)
      await audit(`${name} (${role})`, 'Yeni personel hesabı açıldı')
      return json({ ok: true, username: email, password })
    }

    if (action === 'changeEmail') {
      // Giriş e-postası auth.users tablosunda durur; profil e-postasıyla birlikte değiştirilir. Yalnızca müdür.
      if (caller.role !== 'admin') return fail('E-posta değiştirme yalnızca müdür içindir.', 403)
      const userId = clean(body.userId)
      const email = clean(body.email).toLowerCase()
      if (!/^\S+@\S+\.\S+$/.test(email)) return fail('Geçerli bir e-posta yazın.')
      const { data: target, error: tErr } = await admin.from('profiles').select('id, name, email').eq('id', userId).maybeSingle()
      if (tErr) return fail(`Sunucu hatası: ${tErr.message}`, 500)
      if (!target) return fail('Kullanıcı bulunamadı.')
      if (target.email === email) return json({ ok: true })
      const { data: dup } = await admin.from('profiles').select('id').eq('email', email).neq('id', userId).maybeSingle()
      if (dup) return fail('Bu e-posta başka bir hesapta kullanılıyor.')
      const { error: authErr } = await admin.auth.admin.updateUserById(userId, { email, email_confirm: true })
      if (authErr) return fail(`E-posta değiştirilemedi: ${authErr.message}`)
      const { error: pErr } = await admin.from('profiles').update({ email }).eq('id', userId)
      if (pErr) {
        await admin.auth.admin.updateUserById(userId, { email: target.email, email_confirm: true }) // geri al
        return fail(`Profil güncellenemedi: ${pErr.message}`, 500)
      }
      await audit(`${target.name}: ${target.email} → ${email}`, 'E-posta değiştirildi')
      return json({ ok: true })
    }

    return fail('Bilinmeyen işlem.')
  } catch (e) {
    return fail(e instanceof Error ? e.message : 'İşlem başarısız.', 400)
  }
})

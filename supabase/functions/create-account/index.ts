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


// ───────────── Toplu kayıt (Excel/CSV yükleme) ─────────────
type BulkRam = { start?: string; end?: string; modules?: string[] }
type BulkStudent = { line?: number; name?: string; age?: number | string; kind?: string; teacher?: string; teacher2?: string; ram?: BulkRam; categories?: string[] }
type BulkFamily = { name?: string; phone?: string; email?: string; students?: BulkStudent[] }
type BulkResult = { name: string; username: string; password?: string; newParent: boolean; created: string[]; skipped: string[]; errors: string[]; ramSaved?: number }

// Öğrencinin aldığı dersler (014_student_categories.sql). src/lib/catalog.ts'deki kategori adlarıyla aynı olmalı.
const CATEGORIES = ['Öğrenme Güçlüğü Olan Bireyler', 'Otizm Spektrum Bozukluğu Olan Bireyler', 'Dil ve Konuşma Bozukluğu Olan Bireyler', 'Bedensel Yetersizliği Olan Bireyler', 'Zihinsel Yetersizliği Olan Bireyler']
const cleanCategories = (v: unknown): string[] => Array.from(new Set((Array.isArray(v) ? v : []).map(x => String(x ?? '').trim()).filter(c => CATEGORIES.includes(c))))
const noColumn = (m: string) => /categories|schema cache|does not exist/i.test(m) ? "'014_student_categories.sql' çalıştırılmamış" : m

// Türkçe harf farkından bağımsız ad karşılaştırma ("Şahin" = "sahin")
const nameKey = (v: string) => v.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').replace(/[^a-z0-9]/g, '')
const validEmail = (v: string) => /^\S+@\S+\.\S+$/.test(v)

// RAM raporu (013_ram_reports.sql): yalnızca bitiş tarihi zorunlu; başlangıç ve modüller opsiyonel.
const validYmd = (v: unknown): v is string => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  const y = Number(v.slice(0, 4))
  const d = new Date(`${v}T00:00:00Z`)
  return y >= 2000 && y <= 2100 && !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v
}
const cleanRam = (r: BulkRam | undefined): { start: string | null; end: string; modules: string[] } | { error: string } | null => {
  if (!r) return null
  if (!validYmd(r.end)) return { error: 'RAM bitiş tarihi geçersiz; RAM kaydı yazılmadı' }
  if (r.start && !validYmd(r.start)) return { error: 'RAM başlangıç tarihi geçersiz; RAM kaydı yazılmadı' }
  if (r.start && r.start > r.end) return { error: 'RAM başlangıç tarihi bitişten sonra olamaz; RAM kaydı yazılmadı' }
  const modules = Array.from(new Set((Array.isArray(r.modules) ? r.modules : []).map(m => String(m ?? '').trim().slice(0, 80)).filter(Boolean))).slice(0, 30)
  return { start: r.start || null, end: r.end, modules }
}

async function bulkCreateFamilies(admin: any, families: BulkFamily[]): Promise<BulkResult[]> {
  const str = (v: unknown, max = 200) => String(v ?? '').trim().slice(0, max)

  // Öğretmenler bir kez okunur: e-posta ya da ad ile eşleşir
  const { data: teachers, error: tErr } = await admin.from('profiles').select('id, name, email').eq('role', 'teacher').eq('archived', false)
  if (tErr) throw new Error(`Öğretmen listesi okunamadı: ${tErr.message}`)
  const byEmail = new Map<string, string>((teachers ?? []).map((t: any) => [String(t.email).toLowerCase(), t.id as string]))
  const byName = new Map<string, string[]>()
  for (const t of teachers ?? []) byName.set(nameKey(t.name), [...(byName.get(nameKey(t.name)) ?? []), t.id])
  const resolveTeacher = (raw: string): { id?: string; error?: string } => {
    const v = raw.trim()
    if (!v) return {}
    if (v.includes('@')) { const id = byEmail.get(v.toLowerCase()); return id ? { id } : { error: `"${v}" e-postasıyla kayıtlı öğretmen yok` } }
    const ids = byName.get(nameKey(v)) ?? []
    if (ids.length === 1) return { id: ids[0] }
    return { error: ids.length > 1 ? `"${v}" adıyla birden fazla öğretmen var; e-posta yazın` : `"${v}" adıyla öğretmen bulunamadı` }
  }

  const results: BulkResult[] = []
  for (const f of families) {
    const name = str(f.name, 120)
    const email = str(f.email).toLowerCase()
    const phone = str(f.phone, 40)
    const digits = phone.replace(/\D/g, '')
    const res: BulkResult = { name, username: email || digits.slice(-10), newParent: false, created: [], skipped: [], errors: [] }
    results.push(res)

    if (!name) { res.errors.push('Veli adı boş'); continue }
    if (email && !validEmail(email)) { res.errors.push(`"${email}" geçerli bir e-posta değil`); continue }
    if (!email && digits.length < 10) { res.errors.push('Telefon (en az 10 hane) ya da e-posta gerekli'); continue }
    const loginEmail = email || phoneToEmail(phone)

    // Öğrencileri doğrula
    const valid: { name: string; age: number; kind: string; teacherIds: string[]; ram: ReturnType<typeof cleanRam>; categories: string[] }[] = []
    for (const s of (f.students ?? []).slice(0, 10)) {
      const label = `Satır ${s.line ?? '?'} (${str(s.name, 60) || 'adsız'})`
      const sName = str(s.name, 120)
      const age = Number(String(s.age ?? '').replace(',', '.'))
      if (!sName) { res.errors.push(`${label}: öğrenci adı boş`); continue }
      if (!Number.isFinite(age) || age < 0 || age > 30) { res.errors.push(`${label}: yaş geçersiz`); continue }
      const t1 = resolveTeacher(str(s.teacher))
      if (!str(s.teacher)) { res.errors.push(`${label}: öğretmen yazılmamış`); continue }
      if (t1.error) { res.errors.push(`${label}: ${t1.error}`); continue }
      const t2 = resolveTeacher(str(s.teacher2))
      if (t2.error) { res.errors.push(`${label}: 2. öğretmen için ${t2.error}`); continue }
      const kindRaw = nameKey(str(s.kind))
      valid.push({ name: sName, age: Math.round(age), kind: kindRaw.startsWith('ozel') || kindRaw === 'private' ? 'private' : 'official', teacherIds: [...new Set([t1.id!, t2.id].filter(Boolean) as string[])], ram: cleanRam(s.ram), categories: cleanCategories(s.categories) })
    }
    if (valid.length === 0) { res.errors.push('Eklenecek geçerli öğrenci kalmadığı için bu veli atlandı'); continue }

    // Veli zaten var mı? (kardeş / yeniden yükleme: öğrenci eklenir, hesap yenilenmez)
    const { data: existing, error: exErr } = await admin.from('profiles').select('id, role, archived').eq('email', loginEmail).maybeSingle()
    if (exErr) { res.errors.push(`Veli aranamadı: ${exErr.message}`); continue }
    if (existing && existing.role !== 'parent') { res.errors.push('Bu e-posta/telefon başka bir (personel) hesapta kullanılıyor'); continue }
    if (existing?.archived) { res.errors.push('Bu veli arşivde; önce Yönetim\'den geri alın'); continue }

    let parentId: string = existing?.id
    if (!existing) {
      const password = makePassword()
      const { data: created, error: cErr } = await admin.auth.admin.createUser({ email: loginEmail, password, email_confirm: true })
      if (cErr || !created?.user) { res.errors.push(cErr?.message ?? 'Hesap açılamadı'); continue }
      const { error: pErr } = await admin.from('profiles').insert({ id: created.user.id, role: 'parent', name, email: loginEmail, phone: phone || null })
      if (pErr) { await admin.auth.admin.deleteUser(created.user.id); res.errors.push(`Profil yazılamadı: ${pErr.message}`); continue }
      parentId = created.user.id
      res.newParent = true
      res.password = password
    }

    const { data: have } = existing ? await admin.from('students').select('id, name').eq('parent_id', parentId) : { data: [] as any[] }
    const haveKeys = new Set<string>((have ?? []).map((h: any) => nameKey(h.name)))
    const haveIds = new Map<string, string>((have ?? []).map((h: any) => [nameKey(h.name), h.id as string]))
    // RAM kaydı: öğrenci yeni de olsa, daha önce yüklenmiş de olsa (yeniden yükleme) tarihler güncellenir.
    const saveRam = async (studentId: string, s: (typeof valid)[number]) => {
      if (!s.ram) return
      if ('error' in s.ram) { res.errors.push(`${s.name}: ${s.ram.error}`); return }
      const { error: rErr } = await admin.from('student_ram_reports').upsert({ student_id: studentId, start_date: s.ram.start, end_date: s.ram.end, modules: s.ram.modules })
      if (rErr) res.errors.push(`${s.name}: RAM raporu yazılamadı (${/student_ram_reports|schema cache|does not exist/i.test(rErr.message) ? "'013_ram_reports.sql' çalıştırılmamış" : rErr.message})`)
      else res.ramSaved = (res.ramSaved ?? 0) + 1
    }
    for (const s of valid) {
      if (haveKeys.has(nameKey(s.name))) {
        res.skipped.push(s.name)
        const existingId = haveIds.get(nameKey(s.name))
        if (existingId) await saveRam(existingId, s)
        if (existingId && s.categories.length) {
          const { error: cErr } = await admin.from('students').update({ categories: s.categories }).eq('id', existingId)
          if (cErr) res.errors.push(`${s.name}: dersleri yazılamadı (${noColumn(cErr.message)})`)
        }
        continue
      }
      const { data: st, error: sErr } = await admin.from('students').insert({ name: s.name, age: s.age, parent_id: parentId, kind: s.kind, ...(s.categories.length ? { categories: s.categories } : {}) }).select('id').single()
      if (sErr || !st) { res.errors.push(`${s.name}: ${sErr?.message ?? 'öğrenci eklenemedi'}`); continue }
      const { error: lErr } = await admin.from('student_teachers').insert(s.teacherIds.map((t, i) => ({ student_id: st.id, teacher_id: t, is_primary: i === 0 })))
      if (lErr) { await admin.from('students').delete().eq('id', st.id); res.errors.push(`${s.name}: öğretmen atanamadı (${lErr.message})`); continue }
      haveKeys.add(nameKey(s.name))
      haveIds.set(nameKey(s.name), st.id)
      res.created.push(s.name)
      await saveRam(st.id, s)
    }

    // Yeni açılan veliye hiç öğrenci eklenemediyse hesabı da geri al (yetim hesap kalmasın)
    if (res.newParent && res.created.length === 0) {
      await admin.from('students').delete().eq('parent_id', parentId)
      await admin.from('profiles').delete().eq('id', parentId)
      await admin.auth.admin.deleteUser(parentId)
      res.newParent = false
      delete res.password
      res.errors.push('Hiçbir öğrenci eklenemediği için veli hesabı da açılmadı')
    }
  }
  return results
}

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
      id: crypto.randomUUID(), at: new Date().toISOString(),
      actor_id: auth.user.id, actor_name: caller.name, actor_role: caller.role, category: 'yonetim', action: actionName, detail,
    })
    if (error) console.error('audit_log yazılamadı:', error.message)
  }

  // Öğrenci + öğretmen atamaları (veli zaten var)
  async function addStudent(parentId: string, s: Record<string, any>) {
    const name = clean(s?.name)
    const age = Number(s?.age)
    if (!name || !Number.isFinite(age) || age < 0 || age > 30) throw new Error('Öğrenci adı ve yaşını kontrol edin.')
    const cats = cleanCategories(s?.categories)
    const teacherIds = [...new Set([clean(s?.teacherId), ...((s?.teacherIds ?? []) as string[]).map(clean)].filter(Boolean))]
    if (teacherIds.length) {
      const { data: ok } = await admin.from('profiles').select('id').in('id', teacherIds).eq('role', 'teacher').eq('archived', false)
      if ((ok?.length ?? 0) !== teacherIds.length) throw new Error('Seçilen öğretmenlerden biri geçersiz.')
    }
    const { data: student, error } = await admin.from('students').insert({ name, age: Math.round(age), parent_id: parentId, kind: s?.kind === 'private' ? 'private' : 'official', ...(cats.length ? { categories: cats } : {}) }).select('id').single()
    if (error) throw new Error(noColumn(error.message))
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

    if (action === 'setStudentCategories') {
      const studentId = clean(body.studentId)
      const cats = cleanCategories(body.categories)
      const { data: st } = await admin.from('students').select('id, name').eq('id', studentId).maybeSingle()
      if (!st) return fail('Öğrenci bulunamadı.')
      const { error: upErr } = await admin.from('students').update({ categories: cats }).eq('id', studentId)
      if (upErr) return fail(noColumn(upErr.message), 500)
      await audit(`${st.name} · ${cats.length ? cats.join(', ') : 'tanımsız'}`, 'Öğrencinin dersleri güncellendi')
      return json({ ok: true })
    }

    // Hesabı kapat / geri aç (silme YOK: tüm kayıtlar kalır). Kapatılan kişi giremez, bildirim almaz.
    if (action === 'setAccountActive') {
      if (caller.role !== 'admin') return fail('Hesabı yalnızca müdür kapatabilir veya açabilir.', 403)
      const userId = clean(body.userId)
      const active = body.active === true
      const withStudents = body.withStudents === true
      if (!userId) return fail('Hesap seçilmedi.')
      if (userId === auth.user.id) return fail('Kendi hesabınızı kapatamazsınız.')
      const { data: target } = await admin.from('profiles').select('id, name, role, archived').eq('id', userId).maybeSingle()
      if (!target) return fail('Hesap bulunamadı.', 404)
      if (!active && target.role === 'admin') {
        const { count } = await admin.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'admin').eq('archived', false)
        if ((count ?? 0) <= 1) return fail('Son yönetici hesabı kapatılamaz.')
      }
      const { error: pErr } = await admin.from('profiles').update({ archived: !active }).eq('id', userId)
      if (pErr) return fail(pErr.message, 500)
      // Supabase girişini de kapat (ban) / aç; ban, yenileme belirtecini de geçersiz kılar
      const { error: bErr } = await admin.auth.admin.updateUserById(userId, { ban_duration: active ? 'none' : '876000h' })
      if (bErr) {
        await admin.from('profiles').update({ archived: target.archived }).eq('id', userId)
        return fail(`Giriş kapatılamadı: ${bErr.message}`, 500)
      }
      if (!active) await admin.from('push_subscriptions').delete().eq('user_id', userId)
      let kids = 0
      if (withStudents && target.role === 'parent') {
        const { data: moved } = await admin.from('students').update({ archived: !active }).eq('parent_id', userId).select('id')
        kids = moved?.length ?? 0
      }
      await audit(`${target.name} (${target.role})${kids ? ` · ${kids} öğrenci de ${active ? 'geri açıldı' : 'arşivlendi'}` : ''}`, active ? 'Hesap geri açıldı' : 'Hesap kapatıldı')
      return json({ ok: true })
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

    if (action === 'bulkCreate') {
      // Excel/CSV'den toplu kayıt: en fazla 25 aile / istek (istemci parça parça gönderir). Müdür ve rehber.
      const families = Array.isArray(body.families) ? (body.families as BulkFamily[]) : []
      if (families.length === 0) return fail('Yüklenecek aile yok.')
      if (families.length > 25) return fail('Tek istekte en fazla 25 aile gönderilebilir.')
      const results = await bulkCreateFamilies(admin, families)
      const nParents = results.filter(r => r.newParent).length
      const nStudents = results.reduce((n, r) => n + r.created.length, 0)
      const nErrors = results.reduce((n, r) => n + r.errors.length, 0)
      await audit(`${families.length} aile işlendi: ${nParents} yeni veli, ${nStudents} öğrenci, ${nErrors} hata`, 'Toplu yükleme')
      return json({ ok: true, results })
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

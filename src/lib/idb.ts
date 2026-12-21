// Veri katmanı: eski IndexedDB arayüzünü (getAll/get/put/remove) korur, ama veriyi Supabase'e yazıp okur.
// Yetki kontrolünü sunucudaki RLS kuralları yapar; istemci yalnızca kendi görebildiği kayıtları alır.
import { supabase } from './supabase'

export const STORES = ['users', 'students', 'sessions', 'messages', 'media', 'blobs', 'audit', 'announcements', 'guidance', 'appointments', 'profiles', 'assessments', 'dm', 'ram'] as const
export type StoreName = (typeof STORES)[number]

type Row = Record<string, unknown>
type Cfg = { table: string; cols: string[]; rename?: Record<string, string> }

const CFG: Partial<Record<StoreName, Cfg>> = {
  sessions: { table: 'sessions', cols: ['id', 'student_id', 'teacher_id', 'modules', 'progress', 'homework', 'development_note', 'lesson_note', 'homework_status', 'created_at', 'archived'] },
  messages: { table: 'messages', cols: ['id', 'student_id', 'sender_id', 'sender_name', 'sender_role', 'body', 'read_by', 'media_ids', 'session_id', 'channel', 'staff_teacher_id', 'to_teacher_id', 'created_at', 'archived'], rename: { text: 'body' } },
  media: { table: 'media', cols: ['id', 'student_id', 'sender_id', 'sender_name', 'kind', 'name', 'mime', 'size', 'width', 'height', 'duration', 'has_thumb', 'caption', 'session_id', 'message_id', 'created_at', 'archived'] },
  announcements: { table: 'announcements', cols: ['id', 'body', 'author_name', 'created_at'], rename: { text: 'body' } },
  audit: { table: 'audit_log', cols: ['id', 'at', 'actor_id', 'actor_name', 'actor_role', 'category', 'action', 'detail'] },
  guidance: { table: 'guidance_notes', cols: ['id', 'student_id', 'author_id', 'author_name', 'kind', 'note', 'follow_up_date', 'follow_up_done', 'shared_with_parent', 'shared_with_teachers', 'created_at', 'archived'] },
  dm: { table: 'direct_messages', cols: ['id', 'sender_id', 'recipient_id', 'sender_name', 'body', 'read_at', 'created_at'], rename: { text: 'body' } },
  appointments: { table: 'appointments', cols: ['id', 'student_id', 'teacher_id', 'appt_date', 'appt_time', 'status', 'note', 'parent_response', 'responded_at', 'cancel_reason', 'cancel_note', 'created_at', 'archived'], rename: { date: 'appt_date', time: 'appt_time' } },
}
const FORM_TABLE: Partial<Record<StoreName, string>> = { profiles: 'student_profiles', assessments: 'assessments' }

const snake = (k: string) => k.replace(/[A-Z]/g, m => '_' + m.toLowerCase())
const camel = (k: string) => k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase())
const isUuid = (v: unknown) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
const fail = (e: { message: string }): never => { throw new Error(e.message) }
const iso = (v: unknown) => (typeof v === 'string' ? new Date(v).toISOString() : v)

function toDb(cfg: Cfg, obj: Row): Row {
  const row: Row = {}
  for (const [k, v] of Object.entries(obj)) {
    const col = cfg.rename?.[k] ?? snake(k)
    if (!cfg.cols.includes(col) || v === undefined) continue
    row[col] = col === 'actor_id' && !isUuid(v) ? null : v
  }
  return row
}

function fromDb(cfg: Cfg, row: Row): Row {
  const inv = Object.fromEntries(Object.entries(cfg.rename ?? {}).map(([a, b]) => [b, a]))
  const out: Row = {}
  for (const [col, v] of Object.entries(row)) {
    if (v === null) continue
    out[inv[col] ?? camel(col)] = col === 'at' || col.endsWith('_at') ? iso(v) : v
  }
  return out
}

const BY_STUDENT = new Set(['student_profiles', 'assessments', 'student_ram_reports'])

// Supabase tek istekte en fazla 1000 satır döner; sayfa sayfa çekeriz.
type Filter = { col: string; since: string } | { col: string; eq: string }
async function fetchAll(table: string, filter?: Filter): Promise<Row[]> {
  const all: Row[] = []
  for (let from = 0; ; from += 1000) {
    const base = supabase.from(table).select('*')
    const filtered = !filter ? base : 'since' in filter ? base.gte(filter.col, filter.since) : base.eq(filter.col, filter.eq)
    // Sabit sıralama olmadan sayfalar arasında satır atlanabilir veya tekrar gelebilir.
    const ordered = table === 'student_teachers' ? filtered.order('student_id').order('teacher_id')
      : filtered.order(BY_STUDENT.has(table) ? 'student_id' : 'id')
    const { data, error } = await ordered.range(from, from + 999)
    if (error) fail(error)
    all.push(...((data ?? []) as Row[]))
    if (!data || data.length < 1000) return all
  }
}

// Dosyalar Supabase Storage'daki özel 'media' kovasında tutulur: {öğrenci}/{dosya}. Erişimi kova kuralları (RLS) denetler.
const mediaStudent = new Map<string, string>()
const blobCache = new Map<string, Blob>()
const blobPath = (id: string) => {
  const student = mediaStudent.get(id.split(':')[0])
  return student ? `${student}/${id.replace(':', '_')}` : null
}

const known: Record<string, Set<string>> = {}
const knownSet = (store: string) => (known[store] ??= new Set<string>())

async function putStudent(s: Row & { id: string; teacherId: string; teacherIds?: string[]; categories?: string[] }) {
  const row = { id: s.id, name: s.name, age: s.age, parent_id: s.parentId, kind: s.kind ?? 'official', archived: s.archived ?? false, ...(s.categories ? { categories: s.categories } : {}) }
  const { error } = await supabase.from('students').upsert(row)
  if (error) fail(error)
  const teachers = [s.teacherId, ...(s.teacherIds ?? [])].filter((id, i, a) => !!id && a.indexOf(id) === i)
  const { error: delErr } = await supabase.from('student_teachers').delete().eq('student_id', s.id).not('teacher_id', 'in', `(${teachers.join(',')})`)
  if (delErr) fail(delErr)
  const { error: insErr } = await supabase.from('student_teachers').upsert(teachers.map((t, i) => ({ student_id: s.id, teacher_id: t, is_primary: i === 0 })))
  if (insErr) fail(insErr)
}

export const idb = {
  async getAll<T>(store: StoreName, opts?: { since?: string }): Promise<T[]> {
    if (store === 'blobs') return []
    if (store === 'users') {
      const rows = await fetchAll('profiles')
      return rows.map(r => ({ id: r.id, role: r.role, name: r.name, email: r.email, phone: r.phone ?? undefined, title: r.title ?? undefined, archived: r.archived })) as T[]
    }
    if (store === 'students') {
      const [rows, links] = await Promise.all([fetchAll('students'), fetchAll('student_teachers')])
      return rows.map(r => {
        const mine = links.filter(l => l.student_id === r.id).sort((a, b) => Number(b.is_primary) - Number(a.is_primary)).map(l => l.teacher_id as string)
        return { id: r.id, name: r.name, age: r.age, parentId: r.parent_id, teacherId: mine[0] ?? '', teacherIds: mine.slice(1), kind: r.kind, categories: r.categories ?? [], archived: r.archived }
      }) as T[]
    }
    if (store === 'ram') {
      // 013 migration: yalnızca müdür ve rehber okuyabilir (RLS); diğer roller boş liste alır.
      const rows = await fetchAll('student_ram_reports')
      return rows.map(r => ({ studentId: r.student_id, startDate: r.start_date ?? undefined, endDate: r.end_date, modules: r.modules ?? [], note: r.note ?? undefined, updatedAt: iso(r.updated_at) })) as T[]
    }
    const formTable = FORM_TABLE[store]
    if (formTable) {
      const rows = await fetchAll(formTable)
      return rows.map(r => ({ id: r.student_id, studentId: r.student_id, fields: r.fields, updatedAt: iso(r.updated_at), updatedBy: r.updated_by })) as T[]
    }
    const cfg = CFG[store]
    if (!cfg) return []
    let raw: Row[]
    if (store === 'audit') {
      // Günlük hızla büyür: yalnızca son 300 kayıt alınır (eski kayıtlar sunucuda durur).
      const { data, error } = await supabase.from(cfg.table).select('*').order('at', { ascending: false }).limit(300)
      if (error) fail(error)
      raw = (data ?? []) as Row[]
    } else {
      // Büyük tablolarda (yönetici/rehber) yalnızca son günler yüklenir; eskiler öğrenci açılınca gelir.
      const windowed = opts?.since && (store === 'sessions' || store === 'messages' || store === 'media' || store === 'appointments')
      const filter: Filter | undefined = windowed ? (store === 'appointments' ? { col: 'appt_date', since: opts.since!.slice(0, 10) } : { col: 'created_at', since: opts.since! }) : undefined
      raw = await fetchAll(cfg.table, filter)
    }
    const rows = raw.map(r => fromDb(cfg, r))
    rows.forEach(r => {
      knownSet(store).add(r.id as string)
      if (store === 'media') mediaStudent.set(r.id as string, r.studentId as string)
    })
    return rows as T[]
  },

  /** Bir öğrencinin tüm geçmiş kayıtları (yönetici/rehber için, öğrenci açılınca). */
  async getByStudent<T>(store: StoreName, studentId: string): Promise<T[]> {
    const cfg = CFG[store]
    if (!cfg) return []
    const rows = (await fetchAll(cfg.table, { col: 'student_id', eq: studentId })).map(r => fromDb(cfg, r))
    rows.forEach(r => {
      knownSet(store).add(r.id as string)
      if (store === 'media') mediaStudent.set(r.id as string, r.studentId as string)
    })
    return rows as T[]
  },

  /** Tek çağrıda tüm tabloların değişenleri (sunucuda changes_since fonksiyonu kuruluysa; yoksa null). */
  async changesSince(cursors: Record<string, string>): Promise<Partial<Record<StoreName, { rows: unknown[]; cursor: string; more: boolean }>> | null> {
    const tableOf: Partial<Record<StoreName, string>> = { sessions: 'sessions', messages: 'messages', media: 'media', guidance: 'guidance_notes', appointments: 'appointments', announcements: 'announcements', audit: 'audit_log', dm: 'direct_messages' }
    const since: Record<string, string> = {}
    for (const [store, table] of Object.entries(tableOf)) if (cursors[store]) since[table!] = cursors[store]
    const { data, error } = await supabase.rpc('changes_since', { since })
    if (error) {
      if (/changes_since|schema cache|does not exist/i.test(error.message)) return null
      fail(error)
    }
    const out: Partial<Record<StoreName, { rows: unknown[]; cursor: string; more: boolean }>> = {}
    for (const [store, table] of Object.entries(tableOf) as [StoreName, string][]) {
      const part = (data as Record<string, { rows: Row[]; cursor: string; more: boolean }>)[table]
      const cfg = CFG[store]
      if (!part || !cfg) continue
      const rows = part.rows.map(r => fromDb(cfg, r))
      rows.forEach(r => {
        knownSet(store).add(r.id as string)
        if (store === 'media') mediaStudent.set(r.id as string, r.studentId as string)
      })
      out[store] = { rows, cursor: part.cursor, more: part.more }
    }
    return out
  },

  /** Verilen zamandan sonra değişen satırlar (updated_at; günlükte at). Hafif yenileme için. */
  async getChanged<T>(store: StoreName, since: string): Promise<T[]> {
    const cfg = CFG[store]
    if (!cfg) return []
    const col = store === 'audit' ? 'at' : 'updated_at'
    const raw: Row[] = []
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from(cfg.table).select('*').gte(col, since).order(col, { ascending: true }).order('id').range(from, from + 999)
      if (error) fail(error)
      raw.push(...((data ?? []) as Row[]))
      if (!data || data.length < 1000) break
    }
    const rows = raw.map(r => fromDb(cfg, r))
    rows.forEach(r => {
      knownSet(store).add(r.id as string)
      if (store === 'media') mediaStudent.set(r.id as string, r.studentId as string)
    })
    return rows as T[]
  },

  async get<T>(store: StoreName, id: string): Promise<T | undefined> {
    if (store === 'blobs') {
      const cached = blobCache.get(id)
      if (cached) return { id, blob: cached } as T
      const path = blobPath(id)
      if (!path) return undefined
      const { data, error } = await supabase.storage.from('media').download(path)
      if (error || !data) return undefined
      if (data.size < 3 * 1024 * 1024) blobCache.set(id, data) // küçük dosyalar (önizleme, fotoğraf) tekrar indirilmez
      return { id, blob: data } as T
    }
    return (await this.getAll<T & { id: string }>(store)).find(r => r.id === id)
  },

  async put<T extends { id: string }>(store: StoreName, value: T): Promise<void> {
    const v = value as unknown as Row & { id: string }
    if (store === 'blobs') {
      const studentId = v.studentId as string | undefined
      if (!studentId) throw new Error('Dosya için öğrenci bilgisi eksik.')
      mediaStudent.set(v.id.split(':')[0], studentId)
      const path = blobPath(v.id)
      if (!path) throw new Error('Dosya yolu oluşturulamadı.')
      const blob = v.blob as Blob
      const { error } = await supabase.storage.from('media').upload(path, blob, { contentType: blob.type || 'application/octet-stream' })
      if (error) fail(error)
      return
    }
    if (store === 'students') return putStudent(v as Row & { id: string; teacherId: string })
    if (store === 'ram') {
      const { error } = await supabase.from('student_ram_reports').upsert({ student_id: v.studentId, start_date: v.startDate || null, end_date: v.endDate, modules: v.modules ?? [], note: v.note || null, updated_by: v.updatedBy ?? null })
      if (error) fail(error)
      return
    }
    if (store === 'users') {
      const { data, error } = await supabase.from('profiles').update({ name: v.name, phone: v.phone ?? null, title: v.title ?? null, archived: v.archived ?? false, role: v.role }).eq('id', v.id).select('id')
      if (error) fail(error)
      if (!data?.length) throw new Error('Kullanıcı hesapları şimdilik Supabase panelinden açılıyor.')
      return
    }
    const formTable = FORM_TABLE[store]
    if (formTable) {
      const { error } = await supabase.from(formTable).upsert({ student_id: v.studentId, fields: v.fields, updated_at: v.updatedAt, updated_by: v.updatedBy })
      if (error) fail(error)
      return
    }
    const cfg = CFG[store]
    if (!cfg) return
    const row = toDb(cfg, v)
    const update = async () => {
      const { data, error } = await supabase.from(cfg.table).update(row).eq('id', v.id).select('id')
      if (error) fail(error)
      if (!data?.length) throw new Error('Bu işlem için yetkiniz yok.')
    }
    if (knownSet(store).has(v.id)) await update()
    else {
      const { error } = await supabase.from(cfg.table).insert(row)
      if (error?.code === '23505') await update()
      else if (error) fail(error)
    }
    knownSet(store).add(v.id)
  },

  async remove(store: StoreName, id: string): Promise<void> {
    // Kayıtlar silinmez, arşivlenir; yalnızca yarım kalan dosya yüklemesi temizlenir.
    if (store !== 'blobs') return
    const path = blobPath(id)
    if (path) await supabase.storage.from('media').remove([path])
  },
  async clear(_store: StoreName): Promise<void> {
    /* Sunucu verisi istemciden toplu silinmez. */
  },
}

/** Her kişinin son giriş zamanı (yalnızca yönetici için dolu döner). Fonksiyon kurulu değilse null. */
export async function fetchLastLogins(): Promise<Record<string, string> | null> {
  const { data, error } = await supabase.rpc('last_logins')
  if (error || !Array.isArray(data)) return null
  return Object.fromEntries((data as { actor_id: string; last_at: string }[]).map(r => [r.actor_id, new Date(r.last_at).toISOString()]))
}

export async function resetAll(): Promise<void> {
  /* Sunucu verisi istemciden toplu silinmez. */
}
export async function requestPersistence(): Promise<boolean> {
  return false
}
export async function storageEstimate(): Promise<{ usage: number; quota: number } | null> {
  return null
}

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import { useStore } from '../store'
import { LEGAL_FLAGS, docVersion, type DocId } from './legalConfig'
import { PrivacyCtx, type Consent, type ConsentKind, type DataRequest, type Decision, type Missing, type Privacy } from './privacyContext'

type Row = Record<string, unknown>

async function fetchPaged(table: string, orderCol: string): Promise<Row[]> {
  const all: Row[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from(table).select('*').order(orderCol, { ascending: true }).order('id').range(from, from + 999)
    if (error) throw error
    all.push(...((data ?? []) as Row[]))
    if (!data || data.length < 1000) return all
  }
}

const toConsent = (r: Row): Consent => ({
  id: r.id as string,
  userId: r.user_id as string,
  studentId: (r.student_id as string | null) ?? undefined,
  kind: r.kind as ConsentKind,
  docVersion: r.doc_version as string,
  granted: r.granted as boolean,
  channel: r.channel as 'app' | 'paper',
  recordedBy: (r.recorded_by as string | null) ?? undefined,
  note: (r.note as string) ?? '',
  createdAt: r.created_at as string,
})
const toRequest = (r: Row): DataRequest => ({
  id: r.id as string,
  requesterId: r.requester_id as string,
  requesterName: (r.requester_name as string) ?? '',
  studentId: (r.student_id as string | null) ?? undefined,
  kind: r.kind as DataRequest['kind'],
  message: (r.message as string) ?? '',
  status: r.status as DataRequest['status'],
  adminNote: (r.admin_note as string) ?? '',
  dueAt: r.due_at as string,
  createdAt: r.created_at as string,
  updatedAt: r.updated_at as string,
})

const isMissingTable = (message: string) => /does not exist|schema cache|relation .* not/i.test(message)
const NOT_SETUP = "KVKK tabloları kurulmamış: 'supabase/migrations/008_kvkk_consents_requests.sql' dosyasını çalıştırın."

export function PrivacyProvider({ children }: { children: ReactNode }) {
  const { me, students } = useStore()
  const [available, setAvailable] = useState(true)
  const [ready, setReady] = useState(false)
  const [consents, setConsents] = useState<Consent[]>([])
  const [requests, setRequests] = useState<DataRequest[]>([])
  const meId = me?.id

  const reload = useCallback(async () => {
    if (!meId) return
    try {
      const [c, r] = await Promise.all([fetchPaged('consent_records', 'created_at'), fetchPaged('data_requests', 'created_at')])
      setConsents(c.map(toConsent))
      setRequests(r.map(toRequest).reverse())
      setAvailable(true)
    } catch (error) {
      const message = error instanceof Error ? error.message : (error as { message?: string })?.message ?? ''
      if (isMissingTable(message)) setAvailable(false)
    } finally {
      setReady(true)
    }
  }, [meId])

  useEffect(() => {
    setReady(false)
    setConsents([])
    setRequests([])
    void reload()
  }, [reload])

  const latest = useCallback<Privacy['latest']>((kind, scope) => {
    let found: Consent | undefined
    for (const c of consents) {
      if (c.kind !== kind) continue
      if (scope.userId && c.userId !== scope.userId) continue
      if (scope.studentId && c.studentId !== scope.studentId) continue
      if (!found || c.createdAt >= found.createdAt) found = c
    }
    return found
  }, [consents])

  const mediaState = useCallback<Privacy['mediaState']>(studentId => {
    const c = latest('medya', { studentId })
    return !c ? 'unknown' : c.granted ? 'granted' : 'denied'
  }, [latest])

  const missing = useMemo<Missing | null>(() => {
    if (!me || !ready || !available) return null
    const current = (kind: ConsentKind, doc: DocId, scope: { userId?: string; studentId?: string }) => latest(kind, scope)?.docVersion === docVersion(doc)
    if (me.role === 'parent') {
      const kids = students.filter(s => s.parentId === me.id && !s.archived)
      const result: Missing = {
        aydinlatma: current('aydinlatma', 'veli-aydinlatma', { userId: me.id }) ? null : 'veli-aydinlatma',
        taahhut: null,
        // Rıza verilmiş/verilmemiş fark etmez: karar bir kez alınır; metin sürümü değişirse yeniden sorulur.
        mediaChildren: kids.filter(k => !current('medya', 'veli-medya-riza', { studentId: k.id })),
        ozelChildren: LEGAL_FLAGS.ozelRiza ? kids.filter(k => !current('ozel_nitelikli', 'veli-ozel-riza', { studentId: k.id })) : [],
      }
      return result.aydinlatma || result.mediaChildren.length || result.ozelChildren.length ? result : null
    }
    const result: Missing = {
      aydinlatma: current('aydinlatma', 'personel-aydinlatma', { userId: me.id }) ? null : 'personel-aydinlatma',
      taahhut: current('gizlilik_taahhut', 'personel-taahhut', { userId: me.id }) ? null : 'personel-taahhut',
      mediaChildren: [],
      ozelChildren: [],
    }
    return result.aydinlatma || result.taahhut ? result : null
  }, [me, ready, available, students, latest])

  const insert = useCallback(async (userId: string, decisions: Decision[], channel: 'app' | 'paper', note: string) => {
    if (!me) throw new Error('Oturum açmanız gerekiyor.')
    if (!decisions.length) return
    const rows = decisions.map(d => ({ user_id: userId, student_id: d.studentId ?? null, kind: d.kind, doc_version: docVersion(d.doc), granted: d.granted, channel, recorded_by: me.id, note }))
    const { data, error } = await supabase.from('consent_records').insert(rows).select()
    if (error) throw new Error(isMissingTable(error.message) ? NOT_SETUP : 'Kayıt yapılamadı: ' + error.message)
    setConsents(list => [...list, ...((data ?? []) as Row[]).map(toConsent)])
  }, [me])

  const value = useMemo<Privacy>(() => ({
    available,
    ready,
    consents,
    requests,
    missing,
    latest,
    mediaState,
    save: decisions => insert(me?.id ?? '', decisions, 'app', ''),
    recordPaper: (userId, decisions, note) => insert(userId, decisions, 'paper', note.slice(0, 500)),
    submitRequest: async ({ kind, message, studentId }) => {
      if (!me) throw new Error('Oturum açmanız gerekiyor.')
      const { data, error } = await supabase.from('data_requests').insert({ requester_id: me.id, requester_name: me.name, student_id: studentId ?? null, kind, message: message.trim().slice(0, 4000) }).select().single()
      if (error) throw new Error(isMissingTable(error.message) ? NOT_SETUP : 'Başvuru gönderilemedi: ' + error.message)
      setRequests(list => [toRequest(data as Row), ...list])
    },
    updateRequest: async (id, patch) => {
      const body: Row = {}
      if (patch.status) body.status = patch.status
      if (patch.adminNote !== undefined) body.admin_note = patch.adminNote.slice(0, 4000)
      const { data, error } = await supabase.from('data_requests').update(body).eq('id', id).select().single()
      if (error) throw new Error('Güncellenemedi: ' + error.message)
      setRequests(list => list.map(r => (r.id === id ? toRequest(data as Row) : r)))
    },
    reload,
  }), [available, ready, consents, requests, missing, latest, mediaState, insert, me, reload])

  return <PrivacyCtx.Provider value={value}>{children}</PrivacyCtx.Provider>
}

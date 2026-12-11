import { createContext, useContext } from 'react'
import type { Student } from '../types'
import type { DocId } from './legalConfig'

export type ConsentKind = 'aydinlatma' | 'gizlilik_taahhut' | 'medya' | 'ozel_nitelikli'
export type Consent = {
  id: string
  userId: string
  studentId?: string
  kind: ConsentKind
  docVersion: string
  granted: boolean
  channel: 'app' | 'paper'
  recordedBy?: string
  note: string
  createdAt: string
}

export type RequestKind = 'bilgi' | 'erisim' | 'duzeltme' | 'silme' | 'itiraz' | 'riza_geri_cekme' | 'diger'
export type RequestStatus = 'open' | 'in_progress' | 'done' | 'rejected'
export type DataRequest = {
  id: string
  requesterId: string
  requesterName: string
  studentId?: string
  kind: RequestKind
  message: string
  status: RequestStatus
  adminNote: string
  dueAt: string
  createdAt: string
  updatedAt: string
}

export const REQUEST_KIND_LABEL: Record<RequestKind, string> = {
  bilgi: 'Verilerimin işlenip işlenmediğini öğrenmek',
  erisim: 'Verilerimin bir kopyasını almak',
  duzeltme: 'Bir bilginin düzeltilmesi',
  silme: 'Verilerin silinmesi / yok edilmesi',
  itiraz: 'Bir işleme itiraz',
  riza_geri_cekme: 'Verdiğim izni geri çekmek',
  diger: 'Diğer',
}
export const REQUEST_STATUS_LABEL: Record<RequestStatus, string> = { open: 'Alındı', in_progress: 'İnceleniyor', done: 'Tamamlandı', rejected: 'Reddedildi' }

export type Decision = { kind: ConsentKind; studentId?: string; granted: boolean; doc: DocId }

/** Onay akışının (ConsentGate) hâlâ istediği şeyler. null = hiçbir şey eksik değil. */
export type Missing = {
  aydinlatma: DocId | null
  taahhut: DocId | null
  mediaChildren: Student[]
  ozelChildren: Student[]
}

export type Privacy = {
  /** false: 008 migration'ı çalıştırılmamış; onay akışı devre dışı kalır, uygulama bozulmaz. */
  available: boolean
  ready: boolean
  consents: Consent[]
  requests: DataRequest[]
  missing: Missing | null
  latest: (kind: ConsentKind, scope: { userId?: string; studentId?: string }) => Consent | undefined
  /** granted: izin var · denied: izin yok / geri çekildi · unknown: hiç karar verilmemiş */
  mediaState: (studentId: string) => 'granted' | 'denied' | 'unknown'
  save: (decisions: Decision[]) => Promise<void>
  recordPaper: (userId: string, decisions: Decision[], note: string) => Promise<void>
  submitRequest: (input: { kind: RequestKind; message: string; studentId?: string }) => Promise<void>
  updateRequest: (id: string, patch: { status?: RequestStatus; adminNote?: string }) => Promise<void>
  reload: () => Promise<void>
}

const none: Privacy = {
  available: false,
  ready: false,
  consents: [],
  requests: [],
  missing: null,
  latest: () => undefined,
  mediaState: () => 'unknown',
  save: async () => undefined,
  recordPaper: async () => undefined,
  submitRequest: async () => undefined,
  updateRequest: async () => undefined,
  reload: async () => undefined,
}
export const PrivacyCtx = createContext<Privacy>(none)
export const usePrivacy = () => useContext(PrivacyCtx)

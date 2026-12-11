import { useMemo, useState } from 'react'
import { Empty, Field, Header, Sheet } from '../components/ui'
import { useNav } from '../lib/navContext'
import { useToast } from '../lib/toastContext'
import { fmtDate } from '../lib/dates'
import { useStore } from '../store'
import { DOCS } from './legalDocs'
import { LegalText } from './LegalText'
import { REVIEWED, YURT_DISI_TAMAM, docVersion, unfilledPlaceholders, type DocId } from './legalConfig'
import { REQUEST_KIND_LABEL, REQUEST_STATUS_LABEL, usePrivacy, type DataRequest, type RequestKind, type RequestStatus } from './privacyContext'

const kinds = Object.keys(REQUEST_KIND_LABEL) as RequestKind[]
const statuses = Object.keys(REQUEST_STATUS_LABEL) as RequestStatus[]
const isOverdue = (r: DataRequest) => (r.status === 'open' || r.status === 'in_progress') && new Date(r.dueAt).getTime() < Date.now()

function RequestForm({ onDone }: { onDone: () => void }) {
  const { submitRequest } = usePrivacy()
  const toast = useToast()
  const [kind, setKind] = useState<RequestKind>('bilgi')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const send = async () => {
    setBusy(true)
    try {
      await submitRequest({ kind, message })
      toast('Başvurunuz alındı. En geç 30 gün içinde yanıtlanır.')
      onDone()
    } catch (e) { toast(e instanceof Error ? e.message : 'Gönderilemedi.', 'error') } finally { setBusy(false) }
  }
  return (
    <>
      <Field label="Talebiniz">
        <select className="input" value={kind} onChange={e => setKind(e.target.value as RequestKind)}>
          {kinds.map(k => <option key={k} value={k}>{REQUEST_KIND_LABEL[k]}</option>)}
        </select>
      </Field>
      <Field label="Açıklama (isteğe bağlı)"><textarea className="input" value={message} maxLength={4000} onChange={e => setMessage(e.target.value)} /></Field>
      <p className="card-sub">Başvurunuz kurum yöneticisine iletilir ve en geç otuz gün içinde yanıtlanır.</p>
      <button className="btn btn-primary" disabled={busy} onClick={send}>{busy ? 'Gönderiliyor…' : 'Başvuruyu gönder'}</button>
    </>
  )
}

function AdminPrivacy() {
  const { users, students } = useStore()
  const { consents, requests, latest, updateRequest, recordPaper } = usePrivacy()
  const toast = useToast()
  const [paperOpen, setPaperOpen] = useState(false)
  const [parentId, setParentId] = useState('')
  const [info, setInfo] = useState(true)
  const [mediaPick, setMediaPick] = useState<Record<string, 'yes' | 'no'>>({})
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [notes, setNotes] = useState<Record<string, string>>({})

  const parents = useMemo(() => users.filter(u => u.role === 'parent' && !u.archived).sort((a, b) => a.name.localeCompare(b.name, 'tr')), [users])
  const kids = students.filter(s => s.parentId === parentId && !s.archived)
  const cov = useMemo(() => {
    const done = parents.filter(p => latest('aydinlatma', { userId: p.id })?.docVersion === docVersion('veli-aydinlatma')).length
    const active = students.filter(s => !s.archived)
    const granted = active.filter(s => latest('medya', { studentId: s.id })?.granted).length
    const undecided = active.filter(s => !latest('medya', { studentId: s.id })).length
    return { done, parents: parents.length, granted, undecided, kids: active.length }
  }, [parents, students, latest, consents])
  const missingFields = unfilledPlaceholders()
  const open = requests.filter(r => r.status === 'open' || r.status === 'in_progress')

  const savePaper = async () => {
    setBusy(true)
    try {
      const decisions = [
        ...(info ? [{ kind: 'aydinlatma' as const, granted: true, doc: 'veli-aydinlatma' as DocId }] : []),
        ...kids.filter(k => mediaPick[k.id]).map(k => ({ kind: 'medya' as const, studentId: k.id, granted: mediaPick[k.id] === 'yes', doc: 'veli-medya-riza' as DocId })),
      ]
      await recordPaper(parentId, decisions, note || 'Kâğıt form')
      toast('Kâğıt formdaki tercihler kaydedildi.')
      setPaperOpen(false); setParentId(''); setMediaPick({}); setNote('')
    } catch (e) { toast(e instanceof Error ? e.message : 'Kaydedilemedi.', 'error') } finally { setBusy(false) }
  }

  return (
    <>
      <h3 className="section-heading">Yönetici: KVKK durumu</h3>
      {(!REVIEWED || missingFields.length > 0 || !YURT_DISI_TAMAM) ? (
        <div className="privacy-warn">
          <strong>Canlıya çıkmadan önce tamamlanmalı:</strong>
          <ul className="legal-list" style={{ marginTop: 4 }}>
            {missingFields.length > 0 && <li>Kurum bilgileri boş: {missingFields.join(', ')} (src/privacy/legalConfig.ts)</li>}
            {!REVIEWED && <li>Metinler hukuk danışmanınca onaylanmadı (REVIEWED = false).</li>}
            {!YURT_DISI_TAMAM && <li>Yurt dışı aktarım için standart sözleşme ve Kurul bildirimi tamamlanmadı.</li>}
          </ul>
        </div>
      ) : <div className="privacy-ok">Kurum bilgileri, hukuki inceleme ve yurt dışı aktarım adımları işaretli.</div>}

      <div className="card">
        <div className="card-title">Onay durumu</div>
        <div className="list-item"><span>Aydınlatmayı onaylayan veli</span><span className="muted-right">{cov.done} / {cov.parents}</span></div>
        <div className="list-item"><span>Foto/video izni olan çocuk</span><span className="muted-right">{cov.granted} / {cov.kids}</span></div>
        <div className="list-item"><span>Henüz karar verilmemiş çocuk</span><span className="muted-right">{cov.undecided}</span></div>
        <button className="btn btn-outline" style={{ marginTop: 10 }} onClick={() => setPaperOpen(true)}>📝 Kâğıt formdan onay işle</button>
      </div>

      <div className="card">
        <div className="card-title">Başvurular ({open.length} açık)</div>
        {requests.length === 0 && <p className="card-sub">Henüz başvuru yok.</p>}
        {requests.map(r => (
          <div key={r.id} className="req-row">
            <strong>{REQUEST_KIND_LABEL[r.kind]}</strong>
            <div className="req-meta">{r.requesterName} · {fmtDate(r.createdAt)} · son yanıt: {fmtDate(r.dueAt)}{isOverdue(r) ? ' ⚠️ süre geçti' : ''}</div>
            {r.message && <p className="card-sub" style={{ margin: '4px 0' }}>{r.message}</p>}
            <select className="input" value={r.status} onChange={e => { void updateRequest(r.id, { status: e.target.value as RequestStatus }).catch(err => toast(err.message, 'error')) }}>
              {statuses.map(s => <option key={s} value={s}>{REQUEST_STATUS_LABEL[s]}</option>)}
            </select>
            <textarea className="input" style={{ minHeight: 56, marginTop: 6 }} placeholder="Yanıt / not (başvuru sahibi görür)" value={notes[r.id] ?? r.adminNote} onChange={e => setNotes(n => ({ ...n, [r.id]: e.target.value }))} />
            {notes[r.id] !== undefined && notes[r.id] !== r.adminNote && (
              <button className="btn btn-outline btn-sm" style={{ marginTop: 6 }} onClick={() => { void updateRequest(r.id, { adminNote: notes[r.id] }).then(() => setNotes(n => { const { [r.id]: _, ...rest } = n; return rest })).catch(err => toast(err.message, 'error')) }}>Notu kaydet</button>
            )}
          </div>
        ))}
      </div>

      {paperOpen && (
        <Sheet title="Kâğıt formdan onay işle" onClose={() => setPaperOpen(false)}>
          <Field label="Veli">
            <select className="input" value={parentId} onChange={e => { setParentId(e.target.value); setMediaPick({}) }}>
              <option value="">Seçin…</option>
              {parents.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
          {parentId && (
            <>
              <label className="check-row"><input type="checkbox" checked={info} onChange={e => setInfo(e.target.checked)} /><span>Aydınlatma metni velinin imzasıyla teslim edildi.</span></label>
              {kids.map(k => (
                <div key={k.id} className="gate-child">
                  <strong>{k.name} · fotoğraf/video</strong>
                  <div className="choice-row">
                    <button type="button" className={'choice yes' + (mediaPick[k.id] === 'yes' ? ' active' : '')} onClick={() => setMediaPick(m => ({ ...m, [k.id]: 'yes' }))}>✅ Veriyor</button>
                    <button type="button" className={'choice no' + (mediaPick[k.id] === 'no' ? ' active' : '')} onClick={() => setMediaPick(m => ({ ...m, [k.id]: 'no' }))}>🚫 Vermiyor</button>
                  </div>
                </div>
              ))}
              <Field label="Not (form tarihi, dosya no)"><input className="input" maxLength={500} value={note} onChange={e => setNote(e.target.value)} /></Field>
              <button className="btn btn-primary" disabled={busy} onClick={savePaper}>{busy ? 'Kaydediliyor…' : 'Kaydet'}</button>
            </>
          )}
        </Sheet>
      )}
    </>
  )
}

export function PrivacyScreen() {
  const { me, students } = useStore()
  const { openProfile } = useNav()
  const { requests, mediaState, save, available } = usePrivacy()
  const toast = useToast()
  const [doc, setDoc] = useState<DocId | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [busy, setBusy] = useState('')
  if (!me) return null

  const isParent = me.role === 'parent'
  const kids = students.filter(s => s.parentId === me.id && !s.archived)
  const mine = requests.filter(r => r.requesterId === me.id)
  const docs: DocId[] = isParent ? ['veli-aydinlatma', 'veli-medya-riza'] : ['personel-aydinlatma', 'personel-taahhut']

  const toggle = async (studentId: string, granted: boolean) => {
    setBusy(studentId)
    try {
      await save([{ kind: 'medya', studentId, granted, doc: 'veli-medya-riza' }])
      toast(granted ? 'Fotoğraf/video izni verildi.' : 'İzin geri çekildi. Yeni fotoğraf/video yüklenmeyecek.')
    } catch (e) { toast(e instanceof Error ? e.message : 'Kaydedilemedi.', 'error') } finally { setBusy('') }
  }

  return (
    <>
      <Header title="Gizlilik ve haklarım" role={me.role} onBack={openProfile} />
      <div className="content">
        {!available && <div className="privacy-warn">KVKK tabloları henüz kurulmamış (008 migration).</div>}

        <div className="card">
          <div className="card-title">Metinler</div>
          {docs.map(id => <button key={id} type="button" className="link-btn" style={{ display: 'block' }} onClick={() => setDoc(id)}>📄 {DOCS[id].title}</button>)}
        </div>

        {isParent && kids.length > 0 && (
          <div className="card">
            <div className="card-title">Fotoğraf ve video izni</div>
            <p className="card-sub">Seçiminizi istediğiniz zaman değiştirebilirsiniz. İzni kapatırsanız yeni fotoğraf/video yüklenmez.</p>
            {kids.map(k => {
              const state = mediaState(k.id)
              return (
                <div key={k.id} className="gate-child">
                  <strong>{k.name}</strong>
                  <div className="card-sub" style={{ margin: '2px 0 0' }}>{state === 'granted' ? 'İzin veriyorsunuz' : state === 'denied' ? 'İzin vermiyorsunuz' : 'Henüz seçilmedi'}</div>
                  <div className="choice-row">
                    <button type="button" disabled={busy === k.id} className={'choice yes' + (state === 'granted' ? ' active' : '')} onClick={() => state !== 'granted' && void toggle(k.id, true)}>✅ İzin ver</button>
                    <button type="button" disabled={busy === k.id} className={'choice no' + (state === 'denied' ? ' active' : '')} onClick={() => state !== 'denied' && void toggle(k.id, false)}>🚫 İzni kapat</button>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        <div className="card">
          <div className="card-title">Haklarım</div>
          <p className="card-sub">Verilerinizin işlenip işlenmediğini öğrenme, kopyasını isteme, düzeltme, silme ve itiraz haklarınızı buradan kullanabilirsiniz.</p>
          <button className="btn btn-primary" onClick={() => setFormOpen(true)}>Başvuru yap</button>
        </div>

        <div className="card">
          <div className="card-title">Başvurularım</div>
          {mine.length === 0 && <Empty icon="📭" title="Başvurunuz yok" />}
          {mine.map(r => (
            <div key={r.id} className="req-row">
              <strong>{REQUEST_KIND_LABEL[r.kind]}</strong>
              <div className="req-meta">{fmtDate(r.createdAt)} · Durum: {REQUEST_STATUS_LABEL[r.status]}</div>
              {r.adminNote && <p className="card-sub" style={{ margin: '4px 0 0' }}>Yanıt: {r.adminNote}</p>}
            </div>
          ))}
        </div>

        {me.role === 'admin' && <AdminPrivacy />}
      </div>

      {doc && <Sheet title={DOCS[doc].title} onClose={() => setDoc(null)}><LegalText md={DOCS[doc].md} /></Sheet>}
      {formOpen && <Sheet title="Başvuru yap" onClose={() => setFormOpen(false)}><RequestForm onDone={() => setFormOpen(false)} /></Sheet>}
    </>
  )
}

/** Fotoğraf/video eklemeden önce gösterilen uyarı; personel için izin yoksa yükleme kapatılır. */
export function useMediaPermission(studentId: string | undefined) {
  const { me } = useStore()
  const { mediaState, available, ready } = usePrivacy()
  if (!studentId || !me || me.role === 'parent' || !available || !ready) return { allowed: true, reason: '' }
  const state = mediaState(studentId)
  if (state === 'granted') return { allowed: true, reason: '' }
  return {
    allowed: false,
    reason: state === 'denied' ? 'Veli fotoğraf/video iznini vermedi (veya geri çekti). Bu çocuk için dosya eklenemez.' : 'Bu çocuk için veli henüz fotoğraf/video izni vermedi. İzin gelene kadar dosya eklenemez.',
  }
}

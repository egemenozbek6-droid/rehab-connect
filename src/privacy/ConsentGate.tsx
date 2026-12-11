import { useState } from 'react'
import { Sheet } from '../components/ui'
import { useStore } from '../store'
import { useToast } from '../lib/toastContext'
import { APP_NAME, APP_SHORT } from '../lib/brand'
import { DOCS } from './legalDocs'
import { LegalText } from './LegalText'
import { PARENT_SUMMARY, STAFF_SUMMARY, type DocId } from './legalConfig'
import { usePrivacy, type Decision } from './privacyContext'

type Choice = 'yes' | 'no'

/** Girişten sonra, eksik KVKK adımı varsa uygulamanın önüne geçen tek ekran. */
export function ConsentGate() {
  const { me, logout } = useStore()
  const { missing, save } = usePrivacy()
  const toast = useToast()
  const [openDoc, setOpenDoc] = useState<DocId | null>(null)
  const [ackInfo, setAckInfo] = useState(false)
  const [ackPledge, setAckPledge] = useState(false)
  const [media, setMedia] = useState<Record<string, Choice>>({})
  const [special, setSpecial] = useState<Record<string, Choice>>({})
  const [busy, setBusy] = useState(false)
  if (!me || !missing) return null

  const isParent = me.role === 'parent'
  const ready =
    (!missing.aydinlatma || ackInfo) &&
    (!missing.taahhut || ackPledge) &&
    missing.mediaChildren.every(c => media[c.id]) &&
    missing.ozelChildren.every(c => special[c.id])

  const submit = async () => {
    const decisions: Decision[] = []
    if (missing.aydinlatma) decisions.push({ kind: 'aydinlatma', granted: true, doc: missing.aydinlatma })
    if (missing.taahhut) decisions.push({ kind: 'gizlilik_taahhut', granted: true, doc: missing.taahhut })
    for (const c of missing.mediaChildren) decisions.push({ kind: 'medya', studentId: c.id, granted: media[c.id] === 'yes', doc: 'veli-medya-riza' })
    for (const c of missing.ozelChildren) decisions.push({ kind: 'ozel_nitelikli', studentId: c.id, granted: special[c.id] === 'yes', doc: 'veli-ozel-riza' })
    setBusy(true)
    try {
      await save(decisions)
      toast('Tercihleriniz kaydedildi. Teşekkürler.')
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Kaydedilemedi.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const choiceRow = (value: Choice | undefined, set: (v: Choice) => void, name: string) => (
    <div className="choice-row" role="radiogroup" aria-label={name}>
      <button type="button" role="radio" aria-checked={value === 'yes'} className={'choice yes' + (value === 'yes' ? ' active' : '')} onClick={() => set('yes')}>✅ İzin veriyorum</button>
      <button type="button" role="radio" aria-checked={value === 'no'} className={'choice no' + (value === 'no' ? ' active' : '')} onClick={() => set('no')}>🚫 İzin vermiyorum</button>
    </div>
  )

  return (
    <div className="gate">
      <div className="gate-head">
        <div className="brand-mark header-brand-mark has-logo"><span className="logo-fallback">{APP_SHORT}</span></div>
        <div>
          <h1>{isParent ? 'Kişisel verileriniz' : 'Gizlilik ve veri güvenliği'}</h1>
          <p>{APP_NAME} · devam etmeden önce kısa bir bilgilendirme</p>
        </div>
      </div>

      {(missing.aydinlatma || missing.taahhut) && (
        <div className="card">
          <div className="card-title">Kısaca</div>
          <ul className="legal-list" style={{ marginTop: 6 }}>
            {(isParent ? PARENT_SUMMARY : STAFF_SUMMARY).map(line => <li key={line}>{line}</li>)}
          </ul>
        </div>
      )}

      {missing.aydinlatma && (
        <div className="card">
          <div className="card-title">1 · Aydınlatma metni</div>
          <p className="card-sub">Hangi bilgilerin neden işlendiğini, kimlerle paylaşıldığını ve haklarınızı anlatır. Bu bir <strong>rıza formu değildir</strong>; sizi bilgilendirir.</p>
          <button type="button" className="link-btn" onClick={() => setOpenDoc(missing.aydinlatma)}>📄 Metnin tamamını oku</button>
          <label className="check-row">
            <input type="checkbox" checked={ackInfo} onChange={e => setAckInfo(e.target.checked)} />
            <span>Aydınlatma metnini okudum, bilgilendirildim.</span>
          </label>
        </div>
      )}

      {missing.taahhut && (
        <div className="card">
          <div className="card-title">2 · Gizlilik taahhüdü</div>
          <p className="card-sub">Çocukların bilgilerini korumaya ilişkin kısa taahhüt.</p>
          <button type="button" className="link-btn" onClick={() => setOpenDoc(missing.taahhut)}>📄 Taahhüdün tamamını oku</button>
          <label className="check-row">
            <input type="checkbox" checked={ackPledge} onChange={e => setAckPledge(e.target.checked)} />
            <span>Gizlilik ve veri güvenliği taahhüdünü okudum, kabul ediyorum.</span>
          </label>
        </div>
      )}

      {missing.mediaChildren.length > 0 && (
        <div className="card">
          <div className="card-title">{missing.aydinlatma ? '2' : '1'} · Fotoğraf ve video izni</div>
          <p className="card-sub">Öğretmenler çalışma sırasında çocuğunuzun fotoğraf/videosunu çekip yalnızca <strong>size</strong> göstermek için yükleyebilir. Diğer velilere gösterilmez, tanıtımda kullanılmaz. <strong>İzin vermemeniz hizmeti etkilemez.</strong> Seçiminizi istediğiniz zaman Profil → Gizlilik ve haklarım bölümünden değiştirebilirsiniz.</p>
          <button type="button" className="link-btn" onClick={() => setOpenDoc('veli-medya-riza')}>📄 Açık rıza metnini oku</button>
          {missing.mediaChildren.map(child => (
            <div key={child.id} className="gate-child">
              <strong>{child.name}</strong>
              {choiceRow(media[child.id], v => setMedia(m => ({ ...m, [child.id]: v })), `${child.name} için fotoğraf ve video izni`)}
            </div>
          ))}
        </div>
      )}

      {missing.ozelChildren.length > 0 && (
        <div className="card">
          <div className="card-title">Gelişim ve sağlık bilgileri</div>
          <p className="card-sub">Çocuğunuzun gelişimsel ve sağlık bilgilerinin işlenmesine ilişkin açık rıza.</p>
          <button type="button" className="link-btn" onClick={() => setOpenDoc('veli-ozel-riza')}>📄 Açık rıza metnini oku</button>
          {missing.ozelChildren.map(child => (
            <div key={child.id} className="gate-child">
              <strong>{child.name}</strong>
              {choiceRow(special[child.id], v => setSpecial(m => ({ ...m, [child.id]: v })), `${child.name} için gelişim ve sağlık bilgileri izni`)}
            </div>
          ))}
        </div>
      )}

      <button className="btn btn-primary" disabled={!ready || busy} onClick={submit}>{busy ? 'Kaydediliyor…' : 'Kaydet ve devam et'}</button>
      {!ready && <p className="card-sub" style={{ textAlign: 'center', marginTop: 8 }}>Devam etmek için yukarıdaki seçimleri tamamlayın.</p>}
      <button className="link-btn" style={{ display: 'block', margin: '10px auto 0' }} onClick={() => void logout()}>Çıkış yap</button>

      {openDoc && (
        <Sheet title={DOCS[openDoc].title} onClose={() => setOpenDoc(null)}>
          <LegalText md={DOCS[openDoc].md} />
        </Sheet>
      )}
    </div>
  )
}

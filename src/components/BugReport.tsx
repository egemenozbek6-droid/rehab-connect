import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useStore } from '../store'
import { useToast } from '../lib/toastContext'
import { Empty, Field, Header, Segmented, Sheet, roleName } from './ui'
import { fmtDateTime } from '../lib/dates'

/** Supabase hataları Error örneği değil, düz nesnedir; gerçek mesajı göster. */
const errText = (e: unknown, fallback: string) => (e instanceof Error ? e.message : (e as { message?: string })?.message || fallback)

export type BugCategory = 'istek' | 'genel' | 'giris' | 'mesaj' | 'seans' | 'takvim' | 'diger'

export type BugReportItem = {
  id: string
  reporter_id: string
  reporter_name: string
  reporter_role: string
  category: BugCategory
  screen_name: string
  description: string
  status: 'open' | 'resolved'
  admin_note: string
  created_at: string
}

const CATEGORY_LABELS: Record<BugCategory, string> = {
  istek: 'İstek / öneri',
  genel: 'Genel sorun',
  giris: 'Giriş / şifre',
  mesaj: 'Mesajlar',
  seans: 'Seans / çalışma',
  takvim: 'Takvim / randevu',
  diger: 'Diğer',
}

function dayGroup(iso: string): string {
  const d = new Date(iso)
  const today = new Date()
  const startToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
  const startMsg = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const diff = Math.round((startToday - startMsg) / 86400000)
  if (diff === 0) return 'Bugün'
  if (diff === 1) return 'Dün'
  if (diff < 7) return 'Bu hafta'
  return 'Daha eski'
}

export function BugReportSheet({
  defaultScreen = '',
  onClose,
}: {
  defaultScreen?: string
  onClose: () => void
}) {
  const { me } = useStore()
  const toast = useToast()
  const [category, setCategory] = useState<BugCategory>('istek')
  const [screenName, setScreenName] = useState(defaultScreen)
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const isRequest = category === 'istek'

  const submit = async () => {
    if (!me) return
    const clean = description.trim()
    if (!clean) {
      setError('Lütfen mesajınızı kısaca yazın.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const deviceInfo = typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 120) : ''
      const { error: dbErr } = await supabase.from('bug_reports').insert({
        reporter_id: me.id,
        reporter_name: me.name,
        reporter_role: me.role,
        category,
        screen_name: isRequest ? (screenName.trim() || '') : (screenName.trim() || deviceInfo),
        description: clean,
      })
      if (dbErr) throw dbErr
      toast('Bildiriminiz yöneticilere iletildi. Teşekkürler!')
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Bildirim gönderilemedi.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet title="Sorun / istek bildir" onClose={onClose}>
      <p className="card-sub" style={{ marginBottom: 10 }}>
        Mesajınız yöneticilere iletilir. Kimliğiniz listede görünmez.
      </p>
      <Field label="Konu">
        <select
          className="input"
          value={category}
          onChange={e => setCategory(e.target.value as BugCategory)}
        >
          {(Object.keys(CATEGORY_LABELS) as BugCategory[]).map(k => (
            <option key={k} value={k}>
              {CATEGORY_LABELS[k]}
            </option>
          ))}
        </select>
      </Field>
      {!isRequest && (
        <Field label="Hangi ekranda oldu? (isteğe bağlı)">
          <input
            className="input"
            placeholder="Örn: Mesajlar, Seans Gir, Profil…"
            value={screenName}
            onChange={e => setScreenName(e.target.value)}
          />
        </Field>
      )}
      <Field label="Mesajınız">
        <textarea
          className="input"
          rows={4}
          placeholder={isRequest ? 'İsteğinizi veya önerinizi yazın…' : 'Ne yapmaya çalışırken ne oldu?'}
          value={description}
          onChange={e => setDescription(e.target.value)}
          autoFocus
        />
      </Field>
      {error && (
        <p className="form-warning" role="alert">
          {error}
        </p>
      )}
      <button className="btn btn-primary" disabled={busy || !description.trim()} onClick={() => void submit()}>
        {busy ? 'Gönderiliyor…' : 'Gönder'}
      </button>
    </Sheet>
  )
}

export function AdminBugReports({ onBack }: { onBack: () => void }) {
  const toast = useToast()
  const [items, setItems] = useState<BugReportItem[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<'open' | 'resolved'>('open')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [noteDraft, setNoteDraft] = useState<Record<string, string>>({})

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const { data, error } = await supabase
        .from('bug_reports')
        .select('id, reporter_role, category, screen_name, description, status, admin_note, created_at')
        .order('created_at', { ascending: false })
        .limit(200)
      if (error) throw error
      setItems((data ?? []) as BugReportItem[])
    } catch (e) {
      toast(errText(e, 'Bildirimler yüklenemedi.'), 'error')
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    void load()
  }, [load])

  const toggleStatus = async (item: BugReportItem) => {
    const nextStatus = item.status === 'open' ? 'resolved' : 'open'
    setBusyId(item.id)
    try {
      const { data, error } = await supabase
        .from('bug_reports')
        .update({ status: nextStatus })
        .eq('id', item.id)
        .select('id, status')
      if (error) throw error
      if (!data || data.length === 0) {
        throw new Error('Güncelleme yetkisi yok veya kayıt bulunamadı. Supabase\'te bug_reports update politikasını kontrol edin.')
      }
      setItems(prev => prev.map(x => (x.id === item.id ? { ...x, status: nextStatus } : x)))
      toast(nextStatus === 'resolved' ? 'Çözüldü olarak işaretlendi.' : 'Tekrar açık duruma alındı.')
    } catch (e) {
      const msg = errText(e, 'Durum güncellenemedi.')
      toast(msg, 'error')
    } finally {
      setBusyId(null)
    }
  }

  const saveNote = async (item: BugReportItem) => {
    const note = (noteDraft[item.id] ?? item.admin_note ?? '').trim()
    setBusyId(item.id)
    try {
      const { error } = await supabase
        .from('bug_reports')
        .update({ admin_note: note })
        .eq('id', item.id)
      if (error) throw error
      setItems(prev => prev.map(x => (x.id === item.id ? { ...x, admin_note: note } : x)))
      toast('İç not kaydedildi.')
    } catch (e) {
      toast(errText(e, 'Not kaydedilemedi.'), 'error')
    } finally {
      setBusyId(null)
    }
  }

  const visible = items.filter(x => x.status === filter)
  const openCount = items.filter(x => x.status === 'open').length

  let lastGroup = ''

  return (
    <>
      <Header title={`Sorun / istek (${openCount} açık)`} role="admin" onBack={onBack} />
      <div className="content">
        <Segmented
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'open', label: `Açık (${openCount})` },
            { value: 'resolved', label: `Çözülen (${items.length - openCount})` },
          ]}
        />

        {loading && <p className="card-sub">Yükleniyor…</p>}
        {!loading && visible.length === 0 && (
          <Empty
            icon={filter === 'open' ? '✅' : '📋'}
            title={filter === 'open' ? 'Açık bildirim yok' : 'Çözülen kayıt yok'}
            hint="Kullanıcılar profildeki bildirim formundan gönderdikçe burada listelenir."
          />
        )}

        {visible.map(item => {
          const group = dayGroup(item.created_at)
          const showGroup = group !== lastGroup
          lastGroup = group
          return (
            <div key={item.id}>
              {showGroup && <h3 className="section-heading">{group}</h3>}
              <div className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span className={'badge ' + (item.status === 'open' ? 'badge-blue' : 'badge-green')}>
                    {CATEGORY_LABELS[item.category] ?? item.category}
                  </span>
                  <span className="card-sub">{fmtDateTime(item.created_at)}</span>
                </div>

                <div className="card-title" style={{ marginTop: 8 }}>
                  {item.description}
                </div>

                <div className="card-sub" style={{ marginTop: 4 }}>
                  {item.reporter_role ? `Rol: ${roleName(item.reporter_role as never)}` : 'Anonim'}
                  {item.screen_name ? ` · ${item.screen_name}` : ''}
                  {' · Kimlik gizli'}
                </div>

                {item.admin_note && (
                  <p className="card-sub" style={{ marginTop: 8, fontStyle: 'italic' }}>
                    İç not: {item.admin_note}
                  </p>
                )}

                <Field label="İç not (yalnızca yöneticiler)">
                  <textarea
                    className="input"
                    rows={2}
                    placeholder="Takip notu ekleyin…"
                    value={noteDraft[item.id] ?? item.admin_note ?? ''}
                    onChange={e => setNoteDraft(prev => ({ ...prev, [item.id]: e.target.value }))}
                  />
                </Field>

                <div className="btn-row" style={{ marginTop: 10 }}>
                  <button
                    className="btn btn-outline btn-sm"
                    disabled={busyId === item.id}
                    onClick={() => void saveNote(item)}
                  >
                    Notu kaydet
                  </button>
                  <button
                    className="btn btn-outline btn-sm"
                    disabled={busyId === item.id}
                    onClick={() => void toggleStatus(item)}
                  >
                    {item.status === 'open' ? '✓ Çözüldü' : '↩ Aç'}
                  </button>
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </>
  )
}

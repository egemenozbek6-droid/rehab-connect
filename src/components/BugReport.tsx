import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useStore } from '../store'
import { useToast } from '../lib/toastContext'
import { Empty, Field, Header, Segmented, Sheet, roleName } from './ui'
import { fmtDateTime } from '../lib/dates'

export type BugCategory = 'genel' | 'giris' | 'mesaj' | 'seans' | 'takvim' | 'diger'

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
  genel: 'Genel',
  giris: 'Giriş / Şifre',
  mesaj: 'Mesajlar',
  seans: 'Seans / Çalışma',
  takvim: 'Takvim / Randevu',
  diger: 'Diğer',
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
  const [category, setCategory] = useState<BugCategory>('genel')
  const [screenName, setScreenName] = useState(defaultScreen)
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async () => {
    if (!me) return
    const clean = description.trim()
    if (!clean) {
      setError('Lütfen yaşadığınız sorunu kısaca yazın.')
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
        screen_name: screenName.trim() || deviceInfo,
        description: clean,
      })
      if (dbErr) throw dbErr
      toast('Sorun bildiriminiz yöneticilere iletildi. Teşekkürler!')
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
        Yaşadığınız sorunu, isteğinizi veya önerinizi kısaca yazın. Yöneticiler kimliğinizi görmeden bildirimi inceler.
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
      <Field label="Hangi ekranda oldu? (isteğe bağlı)">
        <input
          className="input"
          placeholder="Örn: Mesajlar, Seans Gir, Profil…"
          value={screenName}
          onChange={e => setScreenName(e.target.value)}
        />
      </Field>
      <Field label="Sorun açıklaması">
        <textarea
          className="input"
          rows={4}
          placeholder="Ne yapmaya çalışırken ne oldu? (Örn: Mesaj gönder butonu basmadı)"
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
      <button className="btn btn-primary" disabled={busy || !description.trim()} onClick={submit}>
        {busy ? 'Gönderiliyor…' : 'Bildirimi gönder'}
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

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const { data, error } = await supabase
        .from('bug_reports')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200)
      if (error) throw error
      setItems((data ?? []) as BugReportItem[])
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Bildirimler yüklenemedi.', 'error')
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
      const { error } = await supabase
        .from('bug_reports')
        .update({ status: nextStatus })
        .eq('id', item.id)
      if (error) throw error
      setItems(prev => prev.map(x => (x.id === item.id ? { ...x, status: nextStatus } : x)))
      toast(nextStatus === 'resolved' ? 'Çözüldü olarak işaretlendi.' : 'Tekrar açık duruma alındı.')
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Durum güncellenemedi.', 'error')
    } finally {
      setBusyId(null)
    }
  }

  const visible = items.filter(x => x.status === filter)
  const openCount = items.filter(x => x.status === 'open').length

  return (
    <>
      <Header title={`Sorun Bildirimleri (${openCount} açık)`} role="admin" onBack={onBack} />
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
            title={filter === 'open' ? 'Açık sorun bildirimi yok' : 'Çözülen kayıt yok'}
            hint="Kullanıcılar Sorun Bildir butonundan gönderdikçe burada listelenir."
          />
        )}

        {visible.map(item => (
          <div className="card" key={item.id}>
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
              {item.reporter_role ? `Rol: ${roleName(item.reporter_role as never)}` : 'Anonim bildirim'}
              {item.screen_name ? ` · Ekran: ${item.screen_name}` : ''}
              {' · Kimlik gizli'}
            </div>

            <div className="btn-row" style={{ marginTop: 10 }}>
              <button
                className="btn btn-outline btn-sm"
                disabled={busyId === item.id}
                onClick={() => void toggleStatus(item)}
              >
                {item.status === 'open' ? '✓ Çözüldü işaretle' : '↩ Açık duruma al'}
              </button>
            </div>
          </div>
        ))}
      </div>
    </>
  )
}

import { useEffect, useMemo, useRef, useState } from 'react'
import { useBackLayer } from '../lib/backLayer'
import { useStore } from '../store'
import { useToast } from '../lib/toastContext'
import { Avatar, Empty, Header, Segmented, roleName } from '../components/ui'
import { fmtDay, fmtTime } from '../lib/dates'
import type { DirectMessage } from '../types'

type View = 'students' | 'staff'

/** Personel arası özel mesajlaşma: yalnızca yazan ve yazılan görür (müdür dahil kimse göremez). */
export function StaffMessages({ onSwitch }: { onSwitch: (v: View) => void }) {
  const { me, users, directMessages, directUnread, userById, sendDirect, markDirectRead } = useStore()
  const toast = useToast()
  const [partner, setPartner] = useState<string | null>(null)
  useBackLayer(!!partner, () => setPartner(null))
  const [picking, setPicking] = useState(false)
  const [pick, setPick] = useState('')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const endRef = useRef<HTMLDivElement>(null)
  const myId = me?.id ?? ''

  const threads = useMemo(() => {
    const map = new Map<string, { last: DirectMessage; unread: number }>()
    for (const m of directMessages) {
      const other = m.senderId === myId ? m.recipientId : m.senderId
      const t = map.get(other) ?? { last: m, unread: 0 }
      if (m.createdAt >= t.last.createdAt) t.last = m
      if (m.recipientId === myId && !m.readAt) t.unread += 1
      map.set(other, t)
    }
    return [...map.entries()].sort((a, b) => b[1].last.createdAt.localeCompare(a[1].last.createdAt))
  }, [directMessages, myId])

  const convo = useMemo(
    () => directMessages.filter(m => (m.senderId === myId && m.recipientId === partner) || (m.senderId === partner && m.recipientId === myId)).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [directMessages, myId, partner],
  )
  const hasUnread = convo.some(m => m.recipientId === myId && !m.readAt)
  useEffect(() => { if (partner && hasUnread) void markDirectRead(partner) }, [partner, hasUnread, markDirectRead])
  useEffect(() => { endRef.current?.scrollIntoView?.({ block: 'end' }) }, [convo.length, partner])

  if (!me) return null
  const people = users.filter(u => ['admin', 'counselor', 'teacher'].includes(u.role) && !u.archived && u.id !== myId).sort((a, b) => a.role.localeCompare(b.role) || a.name.localeCompare(b.name, 'tr'))
  const nameOf = (id: string) => userById(id)?.name ?? 'Kullanıcı'
  const roleOf = (id: string) => { const u = userById(id); return u ? `${roleName(u.role)}${u.title ? ` · ${u.title}` : ''}` : '' }

  const send = async () => {
    if (!partner || !text.trim()) return
    setBusy(true)
    try { await sendDirect(partner, text); setText('') } catch (e) { toast(e instanceof Error ? e.message : 'Gönderilemedi.', 'error') } finally { setBusy(false) }
  }

  if (partner) {
    return (
      <>
        <Header title={nameOf(partner)} role={me.role} onBack={() => setPartner(null)} />
        <div className="content" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="card-sub">🔒 Bu yazışmayı yalnızca siz ve {nameOf(partner)} görebilirsiniz. Başka hiçbir kullanıcı (müdür dahil) göremez. · {roleOf(partner)}</div>
          {convo.length === 0 && <Empty icon="🔒" title="Henüz mesaj yok" hint="İlk mesajı aşağıdan yazın." />}
          {convo.map(m => {
            const own = m.senderId === myId
            return (
              <div key={m.id} style={{ alignSelf: own ? 'flex-end' : 'flex-start', maxWidth: '82%', background: own ? '#2563eb' : '#fff', color: own ? '#fff' : '#0f172a', border: own ? 'none' : '1px solid var(--border)', borderRadius: 14, padding: '8px 12px' }}>
                <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{m.text}</div>
                <div style={{ fontSize: 11, opacity: 0.75, textAlign: 'right', marginTop: 2 }}>{fmtDay(m.createdAt)} {fmtTime(m.createdAt)}{own && m.readAt ? ' · okundu' : ''}</div>
              </div>
            )
          })}
          <div ref={endRef} />
          <textarea className="input" rows={2} placeholder="Mesajınızı yazın…" value={text} onChange={e => setText(e.target.value)} />
          <button className="btn btn-primary" disabled={busy || !text.trim()} onClick={send}>{busy ? 'Gönderiliyor…' : 'Gönder'}</button>
        </div>
      </>
    )
  }

  return (
    <>
      <Header title="Personel Mesajları" role={me.role} />
      <div className="content">
        <Segmented value="staff" onChange={onSwitch} options={[{ value: 'students', label: '🧒 Öğrenci konuşmaları' }, { value: 'staff', label: `🔒 Personel${directUnread ? ` (${directUnread})` : ''}` }]} />
        <button className="btn btn-primary" style={{ margin: '8px 0' }} onClick={() => setPicking(p => !p)}>✏️ Yeni özel mesaj</button>
        {picking && (
          <div className="card">
            <label className="label" htmlFor="dm-to">Kime yazacaksınız?</label>
            <select id="dm-to" className="input" value={pick} onChange={e => setPick(e.target.value)}>
              <option value="">Seçin…</option>
              {people.map(p => <option key={p.id} value={p.id}>{roleName(p.role)} · {p.name}{p.title ? ` (${p.title})` : ''}</option>)}
            </select>
            <button className="btn btn-primary" style={{ marginTop: 8 }} disabled={!pick} onClick={() => { setPartner(pick); setPicking(false); setPick('') }}>Yazışmayı aç</button>
          </div>
        )}
        <div className="card-sub" style={{ marginBottom: 8 }}>🔒 Burada yazdıklarınızı yalnızca karşı taraf görür; diğer personel ve müdür dahil kimse göremez.</div>
        {threads.length === 0 && <Empty icon="🔒" title="Özel yazışma yok" hint="Rehber, öğretmen ve yöneticiyle birebir yazışmak için “Yeni özel mesaj”a basın." />}
        {threads.map(([id, t]) => (
          <button className="thread-row" key={id} onClick={() => setPartner(id)}>
            <Avatar name={nameOf(id)} />
            <div className="thread-row-main">
              <div className="thread-row-top"><strong>{nameOf(id)}</strong><small>{fmtDay(t.last.createdAt)}</small></div>
              <small className="thread-row-people">{roleOf(id)}</small>
              <span className="thread-row-preview">{t.last.senderId === myId ? 'Siz: ' : ''}{t.last.text.slice(0, 70)}</span>
            </div>
            {t.unread > 0 && <span className="count-badge" aria-label={`${t.unread} okunmamış`}>{t.unread}</span>}
          </button>
        ))}
      </div>
    </>
  )
}

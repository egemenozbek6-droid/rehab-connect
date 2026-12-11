import { useMemo, useState } from 'react'
import type { Session } from '../types'

const DAY = 86_400_000
const avg = (list: Session[]) => (list.length ? Math.round(list.reduce((t, s) => t + s.progress, 0) / list.length) : null)

/** "Bu hafta" kartı: son 7 günün dersleri, ev çalışması ve önceki haftaya göre ilerleme. */
export function WeekSummaryCard({ sessions }: { sessions: Session[] }) {
  const s = useMemo(() => {
    const now = Date.now()
    const live = sessions.filter(x => !x.archived)
    const week = live.filter(x => now - new Date(x.createdAt).getTime() < 7 * DAY)
    const prev = live.filter(x => { const age = now - new Date(x.createdAt).getTime(); return age >= 7 * DAY && age < 14 * DAY })
    const hw = week.filter(x => x.homework)
    const done = hw.filter(x => x.homeworkStatus === 'done').length
    const a = avg(week), b = avg(prev)
    const latestNote = [...week].sort((x, y) => y.createdAt.localeCompare(x.createdAt)).find(x => x.developmentNote)?.developmentNote
    return { count: week.length, hw: hw.length, done, a, delta: a !== null && b !== null ? a - b : null, latestNote }
  }, [sessions])

  return (
    <div className="card week-card">
      <div className="card-title">📅 Bu hafta</div>
      {s.count === 0 ? <p className="card-sub" style={{ margin: 0 }}>Son 7 günde ders kaydı yok.</p> : (
        <>
          <div className="week-grid">
            <div><strong>{s.count}</strong><span>ders</span></div>
            <div><strong>{s.hw ? `${s.done}/${s.hw}` : '—'}</strong><span>ev çalışması</span></div>
            <div><strong>{s.a !== null ? `%${s.a}` : '—'}</strong><span>ortalama ilerleme</span></div>
          </div>
          {s.delta !== null && s.delta !== 0 && <p className="trend">{s.delta > 0 ? '📈' : '📉'} Geçen haftaya göre {s.delta > 0 ? '+' : ''}{s.delta} puan</p>}
          {s.latestNote && <p className="card-sub" style={{ margin: '8px 0 0' }}>“{s.latestNote.length > 140 ? s.latestNote.slice(0, 140) + '…' : s.latestNote}”</p>}
        </>
      )}
    </div>
  )
}

const COLORS = ['#2563eb', '#16a34a', '#d97706', '#8b5cf6']

/** Ders ilerlemesi çizgi grafiği. Tümü veya tek bir modül seçilebilir. Bağımlılık yok (SVG). */
export function ProgressChart({ sessions, compact = false }: { sessions: Session[]; compact?: boolean }) {
  const live = useMemo(() => sessions.filter(x => !x.archived).sort((a, b) => a.createdAt.localeCompare(b.createdAt)), [sessions])
  const modules = useMemo(() => {
    const count = new Map<string, number>()
    for (const s of live) for (const m of s.modules) count.set(m.name, (count.get(m.name) ?? 0) + 1)
    return [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name]) => name)
  }, [live])
  const [pick, setPick] = useState<string>('all')
  const active = pick === 'all' || modules.includes(pick) ? pick : 'all'
  const series = (active === 'all' ? live : live.filter(s => s.modules.some(m => m.name === active))).slice(-12)

  if (live.length < 2) return <p className="card-sub" style={{ margin: 0 }}>Grafik, en az 2 ders kaydı olunca görünür.</p>

  const W = 320, H = compact ? 130 : 160, L = 28, R = 10, T = 10, B = 22
  const x = (i: number) => (series.length === 1 ? (L + W - R) / 2 : L + (i * (W - L - R)) / (series.length - 1))
  const y = (v: number) => T + ((100 - v) * (H - T - B)) / 100
  const path = series.map((s, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(s.progress).toFixed(1)}`).join(' ')
  const label = (iso: string) => new Date(iso).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' })
  const summary = series.length ? `İlerleme grafiği: ${label(series[0].createdAt)} tarihinde %${series[0].progress}, ${label(series[series.length - 1].createdAt)} tarihinde %${series[series.length - 1].progress}.` : ''

  return (
    <div>
      {modules.length > 1 && (
        <div className="chips" style={{ justifyContent: 'flex-start' }}>
          {['all', ...modules].map((m, i) => (
            <button key={m} className={'chip' + (active === m ? ' active' : '')} onClick={() => setPick(m)}>{m === 'all' ? 'Tümü' : m.length > 22 ? m.slice(0, 22) + '…' : m}{i > 0 && <span aria-hidden="true" style={{ marginLeft: 4, color: active === m ? '#fff' : COLORS[i % COLORS.length] }}>●</span>}</button>
          ))}
        </div>
      )}
      <div className="chart-wrap">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary}>
          {[0, 50, 100].map(v => (
            <g key={v}>
              <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="#e2e8f0" strokeWidth="1" />
              <text x={L - 4} y={y(v) + 3} fontSize="9" fill="#64748b" textAnchor="end">{v}</text>
            </g>
          ))}
          {series.length > 1 && <path d={path} fill="none" stroke={COLORS[Math.max(0, modules.indexOf(active) + 1) % COLORS.length] ?? COLORS[0]} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />}
          {series.map((s, i) => <circle key={s.id} cx={x(i)} cy={y(s.progress)} r="3.5" fill="#fff" stroke={COLORS[Math.max(0, modules.indexOf(active) + 1) % COLORS.length]} strokeWidth="2" />)}
          {series.length > 0 && <text x={x(0)} y={H - 6} fontSize="9" fill="#64748b" textAnchor={series.length === 1 ? 'middle' : 'start'}>{label(series[0].createdAt)}</text>}
          {series.length > 1 && <text x={x(series.length - 1)} y={H - 6} fontSize="9" fill="#64748b" textAnchor="end">{label(series[series.length - 1].createdAt)}</text>}
        </svg>
      </div>
    </div>
  )
}

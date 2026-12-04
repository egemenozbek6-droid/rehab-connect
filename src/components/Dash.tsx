import type { ReactNode } from 'react'

/** Müdür panelindeki tema: renkli üst kart, sayaç kutuları, hızlı eylem düğmeleri. Tüm roller aynısını kullanır. */
export function DashHero({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="dash-hero">
      <h2>{title}</h2>
      {subtitle && <p>{subtitle}</p>}
    </div>
  )
}

export type TileItem = { icon: string; label: string; value: ReactNode; tone?: 'a' | 'b' | 'c' | 'd' }

export function Tiles({ items }: { items: TileItem[] }) {
  return (
    <div className="tiles">
      {items.map((item, index) => (
        <div className={'tile tile-' + (item.tone ?? 'abcd'[index % 4])} key={item.label}>
          <span>{item.icon} {item.label}</span>
          <strong>{item.value}</strong>
        </div>
      ))}
    </div>
  )
}

export type QuickItem = { icon: string; label: string; onClick: () => void; badge?: number }

export function Quick({ items }: { items: QuickItem[] }) {
  return (
    <div className="quick" style={{ gridTemplateColumns: `repeat(${Math.min(items.length, 4)}, 1fr)` }}>
      {items.map(item => (
        <button key={item.label} onClick={item.onClick}>
          <span>{item.icon}</span>
          {item.label}
          {item.badge ? <i className="quick-badge">{item.badge}</i> : null}
        </button>
      ))}
    </div>
  )
}

export const todayLabel = () => new Date().toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' })

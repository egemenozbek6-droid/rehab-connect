import { useStore } from '../../store'
import { fmtDay } from '../../lib/dates'

export function Announcements() {
  const { announcements } = useStore()
  if (announcements.length === 0) return null
  return (
    <div className="announcements">
      {announcements.slice(0, 2).map(item => (
        <div className="announcement" key={item.id}>
          <span aria-hidden="true">📢</span>
          <div>
            <p>{item.text}</p>
            <small>{item.authorName} · {fmtDay(item.createdAt)}</small>
          </div>
        </div>
      ))}
    </div>
  )
}

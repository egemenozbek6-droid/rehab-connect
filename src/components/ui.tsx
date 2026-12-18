import { APP_SHORT } from '../lib/brand'
import { useBackLayer } from '../lib/backLayer'
import { useStore } from '../store'
import { useNav } from '../lib/navContext'
import { useEffect, type ReactNode } from 'react'
import type { Role } from '../types'

const roleLabel: Record<Role, string> = { parent: 'Veli', teacher: 'Öğretmen', admin: 'Yönetici', counselor: 'Rehber' }
export const roleName = (role: Role | 'system') => (role === 'system' ? 'Sistem' : roleLabel[role])

function ProfileButton({ role }: { role: Role }) {
  const { me } = useStore()
  const { openProfile, profileActive } = useNav()
  if (!me) return null
  return (
    <button className={'avatar-btn' + (profileActive ? ' active' : '')} onClick={openProfile} aria-label="Profil" aria-current={profileActive ? 'page' : undefined} title={`${me.name} · ${roleLabel[role]}`}>
      <Avatar name={me.name} size={36} />
    </button>
  )
}

export function Header({ title, role, onBack }: { title: string; role: Role; onBack?: () => void }) {
  return (
    <div className="header">
      <div className="header-brand">
        {onBack ? (
          <button className="back-btn" onClick={onBack} aria-label="Geri">‹</button>
        ) : (
          <div className="brand-mark header-brand-mark">
            <img src="/logo.png" alt="" onLoad={event => event.currentTarget.parentElement?.classList.add('has-logo')} onError={event => { event.currentTarget.style.display = 'none' }} />
            <span className="logo-fallback">{APP_SHORT}</span>
          </div>
        )}
        <h1>{title}</h1>
      </div>
      <ProfileButton role={role} />
    </div>
  )
}

export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  const initials = name.split(' ').filter(Boolean).slice(0, 2).map(part => part[0]).join('').toLocaleUpperCase('tr-TR')
  return <div className="avatar" style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}>{initials}</div>
}

export function Progress({ value }: { value: number }) {
  return (
    <div className="progress-bar" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
      <div className="progress-fill" style={{ width: value + '%' }} />
    </div>
  )
}

export function Empty({ icon, title, hint }: { icon: string; title: string; hint?: string }) {
  return (
    <div className="empty">
      <div className="empty-icon" aria-hidden="true">{icon}</div>
      <strong>{title}</strong>
      {hint && <p>{hint}</p>}
    </div>
  )
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useBackLayer(true, onClose)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={event => event.stopPropagation()}>
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="sheet-close" onClick={onClose} aria-label="Kapat">✕</button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  )
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span className="label">{label}</span>
      {children}
    </label>
  )
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (value: T) => void }) {
  return (
    <div className="segmented" role="tablist">
      {options.map(option => (
        <button key={option.value} role="tab" aria-selected={value === option.value} className={value === option.value ? 'active' : ''} onClick={() => onChange(option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  )
}

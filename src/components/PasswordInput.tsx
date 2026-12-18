import { useState, type KeyboardEventHandler } from 'react'

/** Şifre kutusu + "Göster/Gizle": telefonda 8 haneli rastgele şifreyi doğru yazmak için. */
export function PasswordInput({ id, value, onChange, autoComplete, onKeyDown }: { id?: string; value: string; onChange: (v: string) => void; autoComplete: 'current-password' | 'new-password'; onKeyDown?: KeyboardEventHandler<HTMLInputElement> }) {
  const [shown, setShown] = useState(false)
  return (
    <div className="pw-wrap">
      <input id={id} className="input" type={shown ? 'text' : 'password'} autoComplete={autoComplete} autoCapitalize="none" autoCorrect="off" spellCheck={false} value={value} onChange={e => onChange(e.target.value)} onKeyDown={onKeyDown} />
      <button type="button" className="pw-toggle" onClick={() => setShown(v => !v)} aria-pressed={shown} aria-label={shown ? 'Şifreyi gizle' : 'Şifreyi göster'}>{shown ? 'Gizle' : 'Göster'}</button>
    </div>
  )
}

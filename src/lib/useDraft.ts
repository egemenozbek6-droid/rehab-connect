// Gönderilmemiş yazılar telefonda saklanır: uygulama kapansa ya da internet gitse de kaybolmaz.
import { useCallback, useState } from 'react'

const PREFIX = 'aa-draft-'

function read<T>(key: string, empty: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key)
    return raw === null ? empty : (JSON.parse(raw) as T)
  } catch {
    return empty
  }
}

export function useDraft<T>(key: string, empty: T): [T, (next: T | ((cur: T) => T)) => void] {
  const [state, setState] = useState(() => ({ key, value: read(key, empty) }))
  // Anahtar değişince (başka konuşma / öğrenci) o anahtarın taslağı gelir.
  if (state.key !== key) setState({ key, value: read(key, empty) })
  const value = state.key === key ? state.value : read(key, empty)

  const set = useCallback((next: T | ((cur: T) => T)) => {
    setState(cur => {
      const base = cur.key === key ? cur.value : read(key, empty)
      const v = typeof next === 'function' ? (next as (c: T) => T)(base) : next
      try {
        if (JSON.stringify(v) === JSON.stringify(empty)) localStorage.removeItem(PREFIX + key)
        else localStorage.setItem(PREFIX + key, JSON.stringify(v))
      } catch { /* depolama kapalıysa yalnızca ekranda kalır */ }
      return { key, value: v }
    })
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  return [value, set]
}

/** Çıkışta çağrılır: ortak cihazda çocukla ilgili yazılar kalmasın. */
export function clearDrafts() {
  try {
    Object.keys(localStorage).filter(k => k.startsWith(PREFIX)).forEach(k => localStorage.removeItem(k))
  } catch { /* yok say */ }
}

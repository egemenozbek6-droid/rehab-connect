import { useEffect, useState } from 'react'

/** Her `ms` milisaniyede yenilenen "şimdi" (2 saat / 4 saat sınırları ekranda kendiliğinden güncellensin). */
export function useNow(ms = 30_000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), ms)
    return () => window.clearInterval(id)
  }, [ms])
  return now
}

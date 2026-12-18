// Telefonun geri tuşu / iPhone'da geri kaydırma: ekran içi detay görünümlerini (öğrenci dosyası, mesaj yazışması, açılır pencere)
// uygulamadan çıkmadan kapatır. Etkin olduğu sürece tarayıcı geçmişine bir kayıt ekler.
import { useEffect, useRef } from 'react'

let seq = 0

export function useBackLayer(active: boolean, close: () => void) {
  const closeRef = useRef(close)
  useEffect(() => {
    closeRef.current = close
  })
  useEffect(() => {
    if (!active) return
    const id = ++seq
    let pushed = false
    let popped = false
    // Bir sonraki turda it: React StrictMode'un (geliştirmede) çift çalıştırmasında boş yere geçmiş kaydı açılmasın.
    const timer = window.setTimeout(() => {
      window.history.pushState({ ...(window.history.state ?? {}), layer: id }, '')
      pushed = true
    }, 0)
    const onPop = () => {
      if (!pushed) return
      popped = true
      closeRef.current()
    }
    window.addEventListener('popstate', onPop)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('popstate', onPop)
      // Ekrandaki düğmeyle kapatıldıysa (geri tuşuyla değil) açtığımız kaydı geri al; başka sekmeye geçildiyse dokunma.
      if (pushed && !popped && window.history.state?.layer === id) window.history.back()
    }
  }, [active])
}

/** Bağlantı hatasında anlaşılır mesaj; diğer hatalarda asıl mesaj. */
export function sendError(error: unknown, fallback: string): string {
  const msg = error instanceof Error ? error.message : ''
  if (!navigator.onLine || /fetch|network|load failed/i.test(msg)) return 'İnternet bağlantısı yok. Yazınız saklandı, bağlanınca tekrar gönderin.'
  return msg || fallback
}

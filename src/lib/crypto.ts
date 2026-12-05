/** Yerel demo için şifre özeti. Gerçek backend'e geçince sunucu tarafı (Supabase Auth) devralır. */
export async function hashPassword(password: string): Promise<string> {
  const data = new TextEncoder().encode('rehabconnect:' + password)
  if (globalThis.crypto?.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', data)
    return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('')
  }
  let h = 5381
  for (const byte of data) h = ((h << 5) + h + byte) >>> 0
  return 'weak-' + h.toString(16)
}

// Sunucu (Postgres) UUID bekler; önek yalnızca eski çağrılarla uyumluluk için duruyor.
export const uid = (_prefix: string) => crypto.randomUUID()

/** Giriş adı: e-posta ise aynen; telefon numarasıysa son 10 haneden üretilen iç adres (e-postası olmayan veliler için). */
export function toLoginEmail(input: string): string {
  const v = input.trim()
  if (v.includes('@')) return v
  const digits = v.replace(/\D/g, '')
  return digits.length >= 10 ? `${digits.slice(-10)}@veli.local` : v
}

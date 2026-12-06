/** Giriş adı: e-posta ise aynen; telefon numarasıysa son 10 haneden üretilen iç adres (e-postası olmayan veliler için). */
export function toLoginEmail(input: string): string {
  const v = input.trim()
  if (v.includes('@')) return v
  const digits = v.replace(/\D/g, '')
  return digits.length >= 10 ? `${digits.slice(-10)}@veli.local` : v
}

const PHONE_DOMAIN = '@veli.local'
/** Telefonla açılan hesapların iç adresi mi? (kullanıcıya gösterilmez) */
export const isPhoneAccount = (email: string) => email.toLowerCase().endsWith(PHONE_DOMAIN)
/** Ekranda gösterilecek giriş adı: telefon hesabında yalnızca numara, diğerlerinde e-posta. */
export const loginName = (email: string) => (isPhoneAccount(email) ? email.slice(0, -PHONE_DOMAIN.length) : email)

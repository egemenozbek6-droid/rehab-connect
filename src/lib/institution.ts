// Kurum telefonu ("Kurumu arayın" butonu): önce VITE_INSTITUTION_PHONE, yoksa legalConfig.ts → KURUM_TELEFON.
// Köşeli parantezle başlayan değer ("[TELEFON]") doldurulmamış sayılır.
import { INSTITUTION } from '../privacy/legalConfig'

export function institutionPhone(): string | null {
  const env = (import.meta.env.VITE_INSTITUTION_PHONE as string | undefined)?.trim()
  const value = env || INSTITUTION.KURUM_TELEFON?.trim()
  return value && !value.startsWith('[') ? value : null
}
export const telHref = (phone: string) => 'tel:' + phone.replace(/[^\d+]/g, '')

import { supabase } from './supabase'

export async function invokeAccount<T = Record<string, unknown>>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('create-account', { body })
  if (error) {
    let message = 'İşlem başarısız. Bağlantıyı kontrol edin.'
    try {
      const j = await (error as { context?: Response }).context?.json()
      if (j?.error) message = j.error
    } catch {
      // varsayılan mesaj
    }
    throw new Error(message)
  }
  if (data?.error) throw new Error(data.error)
  return data as T
}

import { createClient } from '@supabase/supabase-js'

// Publishable (anon) anahtar tarayıcıda görünmek üzere tasarlanmıştır; erişimi veritabanındaki RLS kuralları sınırlar.
const URL = import.meta.env.VITE_SUPABASE_URL ?? 'https://negaspibjiafnahjfooz.supabase.co'
const KEY = import.meta.env.VITE_SUPABASE_KEY ?? 'sb_publishable_tdq7jlQDfAp-FPBIyOr0Dg_ZTmPKUy_'

export const supabase = createClient(URL, KEY, { auth: { persistSession: true, autoRefreshToken: true } })

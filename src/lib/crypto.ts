// Sunucu (Postgres) UUID bekler; önek yalnızca eski çağrılarla uyumluluk için duruyor.
// (Şifreler yalnızca Supabase Auth'ta tutulur; istemcide şifre özeti üretilmez.)
export const uid = (_prefix: string) => crypto.randomUUID()

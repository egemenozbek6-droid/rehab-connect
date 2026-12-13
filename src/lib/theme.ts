export type ThemePref = 'light' | 'dark' | 'auto'
const KEY = 'aa.theme'

export const getThemePref = (): ThemePref => {
  try { const v = localStorage.getItem(KEY); return v === 'dark' || v === 'auto' ? v : 'light' } catch { return 'light' }
}

const systemDark = () => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false

/** Seçime göre <html data-theme> ayarlanır; "auto" cihazın görünümünü izler. */
export function applyTheme(pref: ThemePref = getThemePref()) {
  const dark = pref === 'dark' || (pref === 'auto' && systemDark())
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#1d4ed8' : '#2563eb')
}

export function setThemePref(pref: ThemePref) {
  try { localStorage.setItem(KEY, pref) } catch { /* özel gezinme modu: yalnızca bu oturumda geçerli */ }
  applyTheme(pref)
}

/** "Otomatik" seçiliyken cihaz görünümü değişirse tema da değişir. */
export function watchSystemTheme() {
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener('change', () => { if (getThemePref() === 'auto') applyTheme('auto') })
}

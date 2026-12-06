export type TextSize = 'normal' | 'large' | 'xl'
const KEY = 'aa.textSize'
export const getTextSize = (): TextSize => {
  try { const v = localStorage.getItem(KEY); return v === 'large' || v === 'xl' ? v : 'normal' } catch { return 'normal' }
}
export function applyTextSize(size: TextSize = getTextSize()) {
  document.documentElement.dataset.text = size
  try { localStorage.setItem(KEY, size) } catch { /* özel gezinme modu */ }
}

import { CATEGORY_NAMES, categoryShort } from '../lib/categories'

/** Öğrencinin aldığı dersleri (kategori) işaretleme: hem otizm hem DKT alıyorsa ikisi de seçilir. */
export function CategoryPicker({ value, onChange }: { value: string[]; onChange: (next: string[]) => void }) {
  const toggle = (c: string) => onChange(value.includes(c) ? value.filter(x => x !== c) : [...value, c])
  return (
    <div className="module-options">
      {CATEGORY_NAMES.map(c => (
        <label key={c} className={'module-option ' + (value.includes(c) ? 'is-selected' : '')}>
          <input type="checkbox" checked={value.includes(c)} onChange={() => toggle(c)} />
          <span>{categoryShort(c)}</span>
        </label>
      ))}
    </div>
  )
}

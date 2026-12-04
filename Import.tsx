import { useState } from 'react'
import { useStore, type RosterResult, type RosterRow } from '../store'
import { Sheet } from '../components/ui'
import { downloadBlob } from '../lib/media'
import { useToast } from '../lib/toastContext'

const TEMPLATE = ['Öğrenci Adı;Yaş;Veli Adı;Veli E-posta;Veli Telefon;Öğretmen E-posta;İkinci Öğretmen E-posta;Tür (resmi/özel)', 'Ali Demir;7;Ayşe Demir;ayse.demir@mail.com;0541 100 00 01;ogretmen@rehab.com;mehmet.kaya@rehab.com;resmi', 'Zeynep Kara;5;Fatma Kara;fatma.kara@mail.com;;mehmet.kaya@rehab.com;;özel'].join('\r\n')

const norm = (t: string) => t.replace(/İ/g, 'i').replace(/ı/g, 'i').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '')
const ALIASES: Record<keyof RosterRow, string[]> = {
  studentName: ['ogrenciadi', 'ogrenci', 'ogrenciadsoyad', 'ogrencisoyadi'],
  age: ['yas'],
  parentName: ['veliadi', 'veli', 'veliadsoyad'],
  parentEmail: ['velieposta', 'veliepostasi', 'veliemail', 'velimail'],
  parentPhone: ['velitelefon', 'velitel', 'telefon'],
  teacherEmail: ['ogretmeneposta', 'ogretmenepostasi', 'ogretmenemail'],
  secondTeacherEmail: ['ikinciogretmeneposta', 'ikinciogretmenemail', '2ogretmeneposta'],
  kind: ['tur', 'turresmiozel', 'ogrencituru'],
}

/** Excel'in "CSV" çıktısı (; veya ,) ve tırnaklı hücreleri okur. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '')
  const first = src.split(/\r?\n/, 1)[0] ?? ''
  const delimiter = (first.match(/;/g)?.length ?? 0) >= (first.match(/,/g)?.length ?? 0) ? ';' : ','
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++ } else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"') quoted = true
    else if (c === delimiter) { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++
      row.push(cell); cell = ''
      if (row.some(x => x.trim())) rows.push(row)
      row = []
    } else cell += c
  }
  row.push(cell)
  if (row.some(x => x.trim())) rows.push(row)
  return rows
}

export function rowsToRoster(table: string[][]): { rows: RosterRow[]; missing: string[] } {
  const header = (table[0] ?? []).map(norm)
  const idx = (key: keyof RosterRow) => header.findIndex(h => ALIASES[key].includes(h))
  const cols = Object.fromEntries((Object.keys(ALIASES) as (keyof RosterRow)[]).map(k => [k, idx(k)])) as Record<keyof RosterRow, number>
  const required: (keyof RosterRow)[] = ['studentName', 'age', 'parentName', 'parentEmail', 'teacherEmail']
  const labels: Record<string, string> = { studentName: 'Öğrenci Adı', age: 'Yaş', parentName: 'Veli Adı', parentEmail: 'Veli E-posta', teacherEmail: 'Öğretmen E-posta' }
  const missing = required.filter(k => cols[k] < 0).map(k => labels[k])
  const get = (r: string[], k: keyof RosterRow) => (cols[k] >= 0 ? (r[cols[k]] ?? '').trim() : '')
  const rows: RosterRow[] = table.slice(1).map(r => ({
    studentName: get(r, 'studentName'),
    age: Number(get(r, 'age')),
    parentName: get(r, 'parentName'),
    parentEmail: get(r, 'parentEmail'),
    parentPhone: get(r, 'parentPhone'),
    teacherEmail: get(r, 'teacherEmail'),
    secondTeacherEmail: get(r, 'secondTeacherEmail'),
    kind: /^(o|ö|p)/i.test(get(r, 'kind').replace(/İ/g, 'i')) && /(zel|private)/i.test(get(r, 'kind')) ? 'private' : 'official',
  }))
  return { rows, missing }
}

async function readText(file: File): Promise<string> {
  const buffer = await file.arrayBuffer()
  const utf8 = new TextDecoder('utf-8').decode(buffer)
  return utf8.includes('\uFFFD') ? new TextDecoder('windows-1254').decode(buffer) : utf8
}

export function ImportSheet({ onClose }: { onClose: () => void }) {
  const { importRoster } = useStore()
  const toast = useToast()
  const [rows, setRows] = useState<RosterRow[] | null>(null)
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<RosterResult | null>(null)

  const load = async (file: File | undefined) => {
    if (!file) return
    setProblem(''); setRows(null); setResult(null)
    try {
      const { rows: parsed, missing } = rowsToRoster(parseCsv(await readText(file)))
      if (missing.length) { setProblem(`Eksik sütun: ${missing.join(', ')}. Şablonu indirip başlıkları aynen kullanın.`); return }
      if (parsed.length === 0) { setProblem('Dosyada satır bulunamadı.'); return }
      setRows(parsed)
    } catch { setProblem('Dosya okunamadı. Excel\'de "CSV UTF-8" olarak kaydedin.') }
  }

  const run = async () => {
    if (!rows) return
    setBusy(true)
    try { setResult(await importRoster(rows)) } catch (e) { toast(e instanceof Error ? e.message : 'Yükleme başarısız.', 'error') } finally { setBusy(false) }
  }

  const downloadCredentials = () => {
    if (!result) return
    const lines = ['Veli;E-posta;Geçici şifre', ...result.credentials.map(c => `${c.parent};${c.email};${c.password}`)]
    downloadBlob(new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }), 'veli-giris-bilgileri.csv')
  }

  return (
    <Sheet title="Toplu öğrenci yükleme" onClose={onClose}>
      {!result && (
        <>
          <p className="card-sub" style={{ marginBottom: 10 }}>Excel'de listeyi hazırlayıp <strong>CSV</strong> olarak kaydedin. Öğretmenler önce Yönetim'den eklenmiş olmalı; öğretmen e-postasıyla eşleştirilir. Yeni veliler için otomatik şifre üretilir.</p>
          <button className="btn btn-outline btn-sm" onClick={() => downloadBlob(new Blob(['\uFEFF' + TEMPLATE], { type: 'text/csv;charset=utf-8' }), 'ogrenci-sablonu.csv')}>⬇️ Örnek şablonu indir</button>
          <div className="import-drop" style={{ marginTop: 10 }}>
            <input type="file" accept=".csv,text/csv" onChange={e => { void load(e.target.files?.[0]); e.target.value = '' }} />
          </div>
          {problem && <p className="form-warning" role="alert">{problem}</p>}
          {rows && (
            <>
              <p className="card-sub"><strong>{rows.length}</strong> satır okundu. İlk satır: {rows[0].studentName} · {rows[0].parentName}</p>
              <button className="btn btn-primary" disabled={busy} onClick={run}>{busy ? 'Yükleniyor…' : `${rows.length} satırı yükle`}</button>
            </>
          )}
        </>
      )}
      {result && (
        <>
          <div className="tiles" style={{ marginTop: 4 }}>
            <div className="tile tile-b"><span>Öğrenci eklendi</span><strong>{result.students}</strong></div>
            <div className="tile tile-c"><span>Yeni veli</span><strong>{result.parents}</strong></div>
          </div>
          {result.skipped > 0 && <p className="card-sub">{result.skipped} öğrenci zaten kayıtlı olduğu için atlandı.</p>}
          {result.errors.length > 0 && <div className="import-errors"><strong>{result.errors.length} satır yüklenemedi:</strong>{result.errors.slice(0, 30).map(e => <div key={e}>{e}</div>)}</div>}
          {result.credentials.length > 0 && (
            <>
              <p className="form-warning">Veli şifreleri yalnızca şimdi görünür; sonradan geri okunamaz. Listeyi indirip velilere iletin.</p>
              <button className="btn btn-primary" onClick={downloadCredentials}>⬇️ Veli giriş bilgilerini indir</button>
            </>
          )}
          <button className="btn btn-outline" style={{ marginTop: 8 }} onClick={onClose}>Kapat</button>
        </>
      )}
    </Sheet>
  )
}

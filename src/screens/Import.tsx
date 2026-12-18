import { useState } from 'react'
import { useStore } from '../store'
import { Sheet } from '../components/ui'
import { downloadBlob } from '../lib/media'
import { useToast } from '../lib/toastContext'
import { readXlsx } from '../lib/xlsx'
import { invokeAccount } from '../lib/accountApi'
import { parseRamDate, parseRamModules } from '../lib/ram'
import { parseCategories } from '../lib/categories'

// Son üç sütun (RAM) opsiyoneldir. Tarih: GG.AA.YYYY (Excel tarih hücresi de olur). Modüller: | ile ayrılır.
const TEMPLATE = [
  'Öğrenci Adı;Yaş;Veli Adı;Veli Telefon;Veli E-posta;Öğretmen;İkinci Öğretmen;Tür (resmi/özel);RAM Başlangıç;RAM Bitiş;RAM Modül;Dersler',
  'Ali Demir;7;Ayşe Demir;0541 100 00 01;ayse.demir@mail.com;ogretmen@rehab.com;Mehmet Kaya;resmi;01.09.2025;31.08.2027;Sosyal Beceriler|Matematik;Otizm|DKT',
  'Zeynep Kara;5;Fatma Kara;0542 200 00 02;;Mehmet Kaya;;özel;;15.06.2027;;Zihinsel',
].join('\r\n')

type ParsedRow = {
  line: number
  studentName: string
  age: string
  parentName: string
  parentEmail: string
  parentPhone: string
  teacher: string
  teacher2: string
  kind: string
  ramStart: string
  ramEnd: string
  ramModules: string
  categories: string
}

type Ram = { start?: string; end?: string; modules?: string[] }
type BulkStudent = { line: number; name: string; age: string; kind: string; teacher: string; teacher2?: string; ram?: Ram; categories?: string[] }
type BulkFamily = { name: string; phone: string; email: string; students: BulkStudent[] }
type BulkResult = {
  name: string
  username: string
  password?: string
  newParent: boolean
  created: string[]
  skipped: string[]
  errors: string[]
  ramSaved?: number
}

const norm = (t: string) =>
  t
    .replace(/İ/g, 'i')
    .replace(/ı/g, 'i')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '')

const ALIASES: Record<Exclude<keyof ParsedRow, 'line'>, string[]> = {
  studentName: ['ogrenciadi', 'ogrenci', 'ogrenciadsoyad', 'ogrencisoyadi'],
  age: ['yas'],
  parentName: ['veliadi', 'veli', 'veliadsoyad'],
  parentEmail: ['velieposta', 'veliepostasi', 'veliemail', 'velimail', 'eposta'],
  parentPhone: ['velitelefon', 'velitel', 'telefon', 'tel'],
  teacher: ['ogretmen', 'ogretmenadi', 'ogretmeneposta', 'ogretmenepostasi', 'ogretmenemail'],
  teacher2: ['ikinciogretmen', 'ikinciogretmenadi', 'ikinciogretmeneposta', 'ikinciogretmenemail', '2ogretmen', '2ogretmeneposta'],
  kind: ['tur', 'turresmiozel', 'ogrencituru'],
  ramStart: ['rambaslangic', 'rambaslangictarihi', 'ramraporubaslangic', 'ramraporubaslangictarihi'],
  ramEnd: ['rambitis', 'rambitistarihi', 'ramraporubitis', 'ramraporubitistarihi'],
  categories: ['dersler', 'aldigidersler', 'alinandersler', 'alan', 'egitimalani', 'dersalani', 'kategori', 'kategoriler'],
  ramModules: ['rammodul', 'rammodulu', 'rammoduller', 'rammodulleri', 'ramegitimmodulleri'],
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
      if (c === '"' && src[i + 1] === '"') {
        cell += '"'
        i++
      } else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"') quoted = true
    else if (c === delimiter) {
      row.push(cell)
      cell = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++
      row.push(cell)
      cell = ''
      if (row.some(x => x.trim())) rows.push(row)
      row = []
    } else cell += c
  }
  row.push(cell)
  if (row.some(x => x.trim())) rows.push(row)
  return rows
}

function tableToRows(table: string[][]): { rows: ParsedRow[]; missing: string[] } {
  const header = (table[0] ?? []).map(norm)
  const keys = Object.keys(ALIASES) as Exclude<keyof ParsedRow, 'line'>[]
  const cols = Object.fromEntries(keys.map(k => [k, header.findIndex(h => ALIASES[k].includes(h))])) as Record<
    Exclude<keyof ParsedRow, 'line'>,
    number
  >

  const required: Exclude<keyof ParsedRow, 'line'>[] = ['studentName', 'age', 'parentName', 'teacher']
  const labels: Record<string, string> = {
    studentName: 'Öğrenci Adı',
    age: 'Yaş',
    parentName: 'Veli Adı',
    teacher: 'Öğretmen',
  }
  const missing = required.filter(k => cols[k] < 0).map(k => labels[k])
  if (cols.parentPhone < 0 && cols.parentEmail < 0) {
    missing.push('Veli Telefon veya Veli E-posta')
  }

  const get = (r: string[], k: Exclude<keyof ParsedRow, 'line'>) => (cols[k] >= 0 ? (r[cols[k]] ?? '').trim() : '')
  const rows: ParsedRow[] = []
  table.slice(1).forEach((r, idx) => {
    if (!r.some(c => c?.trim())) return
    rows.push({
      line: idx + 2,
      studentName: get(r, 'studentName'),
      age: get(r, 'age'),
      parentName: get(r, 'parentName'),
      parentEmail: get(r, 'parentEmail'),
      parentPhone: get(r, 'parentPhone'),
      teacher: get(r, 'teacher'),
      teacher2: get(r, 'teacher2'),
      kind: get(r, 'kind'),
      ramStart: get(r, 'ramStart'),
      ramEnd: get(r, 'ramEnd'),
      ramModules: get(r, 'ramModules'),
      categories: get(r, 'categories'),
    })
  })
  return { rows, missing }
}

/** Satırdaki opsiyonel RAM kolonları. Bitiş yoksa kayıt yazılmaz; tarih okunamazsa uyarı döner (öğrenci yine yüklenir). */
function ramOf(r: ParsedRow): { value?: Ram; warning?: string } {
  const start = parseRamDate(r.ramStart)
  const end = parseRamDate(r.ramEnd)
  const modules = parseRamModules(r.ramModules)
  if (!r.ramStart.trim() && !r.ramEnd.trim() && modules.length === 0) return {}
  if (start === null) return { warning: `RAM Başlangıç okunamadı ("${r.ramStart}"); GG.AA.YYYY yazın` }
  if (end === null) return { warning: `RAM Bitiş okunamadı ("${r.ramEnd}"); GG.AA.YYYY yazın` }
  if (!end) return { warning: 'RAM Bitiş boş; bitiş tarihi zorunlu olduğu için RAM kaydı yazılmadı' }
  if (start && start > end) return { warning: 'RAM Başlangıç, bitişten sonra olamaz; RAM kaydı yazılmadı' }
  return { value: { ...(start ? { start } : {}), end, ...(modules.length ? { modules } : {}) } }
}

/** Aynı veliye ait kardeş satırlarını tek aile altında gruplar. */
function groupByFamily(rows: ParsedRow[]): BulkFamily[] {
  const map = new Map<string, BulkFamily>()
  rows.forEach((r, i) => {
    const email = r.parentEmail.trim().toLowerCase()
    const digits = r.parentPhone.replace(/\D/g, '').slice(-10)
    const key = email ? `e:${email}` : digits.length >= 10 ? `p:${digits}` : `row:${i}`
    let fam = map.get(key)
    if (!fam) {
      fam = { name: r.parentName.trim(), phone: r.parentPhone.trim(), email, students: [] }
      map.set(key, fam)
    } else if (!fam.name && r.parentName.trim()) {
      fam.name = r.parentName.trim()
    }
    const ram = ramOf(r)
    const cats = parseCategories(r.categories).list
    fam.students.push({
      line: r.line,
      name: r.studentName.trim(),
      age: r.age.trim(),
      kind: r.kind.trim(),
      teacher: r.teacher.trim(),
      ...(r.teacher2.trim() ? { teacher2: r.teacher2.trim() } : {}),
      ...(ram.value ? { ram: ram.value } : {}),
      ...(cats.length ? { categories: cats } : {}),
    })
  })
  return Array.from(map.values())
}

async function readText(file: File): Promise<string> {
  const buffer = await file.arrayBuffer()
  const utf8 = new TextDecoder('utf-8').decode(buffer)
  return utf8.includes('\uFFFD') ? new TextDecoder('windows-1254').decode(buffer) : utf8
}

function escapeHtml(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

type Summary = {
  students: number
  parents: number
  skipped: number
  ram: number
  errors: string[]
  credentials: { parent: string; username: string; password: string; students: string }[]
}

export function ImportSheet({ onClose }: { onClose: () => void }) {
  const { reloadAll } = useStore()
  const toast = useToast()
  const [rows, setRows] = useState<ParsedRow[] | null>(null)
  const [fileName, setFileName] = useState('')
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [result, setResult] = useState<Summary | null>(null)

  const load = async (file: File | undefined) => {
    if (!file) return
    setProblem('')
    setRows(null)
    setResult(null)
    setFileName(file.name)
    try {
      const lower = file.name.toLowerCase()
      if (lower.endsWith('.xls')) { setProblem('Eski Excel biçimi (.xls) okunamıyor. Excel\'de "Farklı Kaydet" ile "Excel Çalışma Kitabı (.xlsx)" ya da CSV olarak kaydedip yükleyin.'); return }
      const table = lower.endsWith('.xlsx') ? await readXlsx(file) : parseCsv(await readText(file))
      const { rows: parsed, missing } = tableToRows(table)
      if (missing.length) {
        setProblem(`Eksik sütun: ${missing.join(', ')}. Şablonu indirip başlıkları aynen kullanın.`)
        return
      }
      if (parsed.length === 0) {
        setProblem('Dosyada veri satırı bulunamadı.')
        return
      }
      setRows(parsed)
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'Dosya okunamadı. Geçerli bir .xlsx veya CSV dosyası seçin.')
    }
  }

  const run = async () => {
    if (!rows) return
    setBusy(true)
    setProgress('')
    try {
      const families = groupByFamily(rows)
      const ramWarnings = rows.flatMap(r => {
        const w = ramOf(r).warning
        const bad = parseCategories(r.categories).unknown
        return [
          ...(w ? [`Satır ${r.line} (${r.studentName || 'adsız'}): ${w}`] : []),
          ...(bad.length ? [`Satır ${r.line} (${r.studentName || 'adsız'}): "${bad.join(', ')}" dersi tanınamadı (Otizm, DKT, Dil ve Konuşma, Bedensel, Zihinsel, Öğrenme Güçlüğü yazın)`] : []),
        ]
      })
      const allResults: BulkResult[] = []
      const CHUNK = 25

      for (let i = 0; i < families.length; i += CHUNK) {
        const batch = families.slice(i, i + CHUNK)
        if (families.length > CHUNK) {
          setProgress(`(${Math.min(i + CHUNK, families.length)}/${families.length} aile)`)
        }
        const res = await invokeAccount<{ ok: boolean; results: BulkResult[] }>({
          action: 'bulkCreate',
          families: batch,
        })
        allResults.push(...(res.results ?? []))
      }

      const summary: Summary = {
        students: allResults.reduce((n, r) => n + r.created.length, 0),
        parents: allResults.filter(r => r.newParent).length,
        skipped: allResults.reduce((n, r) => n + r.skipped.length, 0),
        ram: allResults.reduce((n, r) => n + (r.ramSaved ?? 0), 0),
        errors: [...ramWarnings, ...allResults.flatMap(r => r.errors.map(err => (r.name ? `${r.name}: ${err}` : err)))],
        credentials: allResults
          .filter(r => r.newParent && r.password)
          .map(r => ({
            parent: r.name,
            username: r.username,
            password: r.password!,
            students: r.created.join(', '),
          })),
      }

      await reloadAll().catch(() => undefined) // listeler (öğrenci/veli) yeni kayıtları hemen göstersin

      setResult(summary)
      toast(`${summary.students} öğrenci, ${summary.parents} yeni veli eklendi${summary.ram ? `, ${summary.ram} RAM raporu işlendi` : ''}.`)
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Yükleme başarısız.', 'error')
    } finally {
      setBusy(false)
      setProgress('')
    }
  }

  const downloadCredentials = () => {
    if (!result) return
    const lines = [
      'Veli;Öğrenci;Kullanıcı Adı (Telefon/E-posta);Geçici Şifre',
      ...result.credentials.map(c => `${c.parent};${c.students};${c.username};${c.password}`),
    ]
    downloadBlob(new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }), 'veli-giris-bilgileri.csv')
  }

  const printCards = () => {
    if (!result?.credentials.length) return
    const w = window.open('', '_blank', 'width=820,height=900')
    if (!w) {
      toast('Açılır pencere engellendi; tarayıcı izni verin veya CSV indirin.', 'error')
      return
    }
    const cards = result.credentials
      .map(
        c => `
      <div class="card">
        <div class="title">Veli Giriş Bilgileri</div>
        <div><strong>Veli:</strong> ${escapeHtml(c.parent)}</div>
        <div><strong>Öğrenci:</strong> ${escapeHtml(c.students)}</div>
        <div class="cred">Kullanıcı adı: <strong>${escapeHtml(c.username)}</strong></div>
        <div class="cred">Geçici şifre: <strong>${escapeHtml(c.password)}</strong></div>
        <div class="note">İlk girişte şifrenizi değiştirmeniz önerilir.</div>
      </div>`
      )
      .join('')
    w.document.write(`<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>Veli Giriş Kartları</title>
      <style>
        body{font-family:system-ui,-apple-system,sans-serif;padding:20px;color:#111}
        .grid{display:grid;grid-template-columns:repeat(2,1fr);gap:14px}
        .card{border:1px solid #cbd5e1;border-radius:10px;padding:14px;break-inside:avoid}
        .title{font-weight:700;font-size:15px;margin-bottom:8px;color:#1e3a8a}
        .cred{margin-top:6px;font-size:15px}
        .note{margin-top:8px;font-size:12px;color:#64748b}
        @media print{body{padding:0}}
      </style></head><body><div class="grid">${cards}</div><script>window.onload=()=>window.print()</script></body></html>`)
    w.document.close()
  }

  const familyCount = rows ? groupByFamily(rows).length : 0
  const ramCount = rows ? rows.filter(r => ramOf(r).value).length : 0
  const ramBad = rows ? rows.filter(r => ramOf(r).warning).length : 0

  return (
    <Sheet title="Toplu öğrenci yükleme" onClose={onClose}>
      {!result && (
        <>
          <p className="card-sub" style={{ marginBottom: 10 }}>
            Excel (<strong>.xlsx</strong>) veya <strong>CSV</strong> dosyanızı seçin. Veli için <strong>telefon</strong> veya{' '}
            <strong>e-posta</strong> yeterlidir; aynı veliye ait kardeşler otomatik birleştirilir. Öğretmenler ad veya e-posta
            ile eşleşir. RAM raporu için isteğe bağlı <strong>RAM Başlangıç</strong>, <strong>RAM Bitiş</strong> (GG.AA.YYYY) ve <strong>RAM Modül</strong> (birden çoksa <strong>|</strong> ile ayırın) sütunları, ayrıca öğrencinin aldığı <strong>Dersler</strong> sütunu (ör. <strong>Otizm|DKT</strong>) eklenebilir; mevcut öğrencilerin RAM tarihleri de bu dosyayla güncellenir.
          </p>
          <button
            className="btn btn-outline btn-sm"
            onClick={() => downloadBlob(new Blob(['\uFEFF' + TEMPLATE], { type: 'text/csv;charset=utf-8' }), 'ogrenci-sablonu.csv')}
          >
            ⬇️ Örnek şablonu indir
          </button>
          <div className="import-drop" style={{ marginTop: 10 }}>
            <input
              type="file"
              accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
              onChange={e => {
                void load(e.target.files?.[0])
                e.target.value = ''
              }}
            />
          </div>
          {problem && (
            <p className="form-warning" role="alert">
              {problem}
            </p>
          )}
          {rows && (
            <>
              <p className="card-sub" style={{ marginTop: 8 }}>
                <strong>{fileName}</strong>: <strong>{rows.length}</strong> öğrenci ({familyCount} veli) okundu. İlk satır:{' '}
                {rows[0].studentName} · {rows[0].parentName}
                {(ramCount > 0 || ramBad > 0) && <><br />RAM raporu olan satır: <strong>{ramCount}</strong>{ramBad > 0 && <> · okunamayan/eksik RAM satırı: <strong>{ramBad}</strong> (yükleme sonunda listelenir)</>}</>}
              </p>
              <button className="btn btn-primary" disabled={busy} onClick={run}>
                {busy ? `Yükleniyor… ${progress}` : `${rows.length} öğrenciyi sisteme yükle`}
              </button>
            </>
          )}
        </>
      )}
      {result && (
        <>
          <div className="tiles" style={{ marginTop: 4 }}>
            <div className="tile tile-b">
              <span>Öğrenci eklendi</span>
              <strong>{result.students}</strong>
            </div>
            <div className="tile tile-c">
              <span>Yeni veli</span>
              <strong>{result.parents}</strong>
            </div>
            {result.ram > 0 && (
              <div className="tile tile-b">
                <span>RAM raporu</span>
                <strong>{result.ram}</strong>
              </div>
            )}
          </div>
          {result.skipped > 0 && <p className="card-sub">{result.skipped} öğrenci zaten kayıtlı olduğu için atlandı.</p>}
          {result.errors.length > 0 && (
            <div className="import-errors">
              <strong>{result.errors.length} hata / uyarı:</strong>
              {result.errors.slice(0, 30).map((e, i) => (
                <div key={i}>{e}</div>
              ))}
            </div>
          )}
          {result.credentials.length > 0 && (
            <>
              <p className="form-warning">
                Veli şifreleri yalnızca şimdi görünür; sonradan geri okunamaz. Listeyi indirin veya kart olarak yazdırın.
              </p>
              <div className="btn-row" style={{ gap: 8, flexWrap: 'wrap' }}>
                <button className="btn btn-primary" onClick={downloadCredentials}>
                  ⬇️ Veli giriş bilgilerini indir (CSV)
                </button>
                <button className="btn btn-outline" onClick={printCards}>
                  🖨️ Giriş kartlarını yazdır
                </button>
              </div>
            </>
          )}
          <button className="btn btn-outline" style={{ marginTop: 8 }} onClick={onClose}>
            Kapat
          </button>
        </>
      )}
    </Sheet>
  )
}

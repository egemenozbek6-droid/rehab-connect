const SIG_EOCD = 0x06054b50
const SIG_CEN = 0x02014b50

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Bu tarayıcı Excel dosyasını açamıyor. Excel\'de "Farklı kaydet → CSV UTF-8" yapıp CSV yükleyin.')
  }
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

type Entry = { method: number; size: number; offset: number }

function readDirectory(buf: ArrayBuffer): Map<string, Entry> {
  const dv = new DataView(buf)
  let eocd = -1
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) {
    if (dv.getUint32(i, true) === SIG_EOCD) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new Error('Bu dosya geçerli bir Excel (.xlsx) dosyası değil.')
  const total = dv.getUint16(eocd + 10, true)
  let off = dv.getUint32(eocd + 16, true)
  const entries = new Map<string, Entry>()
  const dec = new TextDecoder()
  for (let n = 0; n < total; n++) {
    if (dv.getUint32(off, true) !== SIG_CEN) break
    const method = dv.getUint16(off + 10, true)
    const size = dv.getUint32(off + 20, true)
    const nameLen = dv.getUint16(off + 28, true)
    const extraLen = dv.getUint16(off + 30, true)
    const commentLen = dv.getUint16(off + 32, true)
    const offset = dv.getUint32(off + 42, true)
    if (size === 0xffffffff || offset === 0xffffffff) {
      throw new Error('Bu Excel dosyası çok büyük. Satır sayısını azaltıp tekrar deneyin.')
    }
    entries.set(dec.decode(new Uint8Array(buf, off + 46, nameLen)), { method, size, offset })
    off += 46 + nameLen + extraLen + commentLen
  }
  return entries
}

async function readEntry(buf: ArrayBuffer, e: Entry): Promise<Uint8Array> {
  const dv = new DataView(buf)
  const start = e.offset + 30 + dv.getUint16(e.offset + 26, true) + dv.getUint16(e.offset + 28, true)
  const raw = new Uint8Array(buf, start, e.size)
  if (e.method === 0) return raw
  if (e.method === 8) return inflateRaw(raw)
  throw new Error('Desteklenmeyen Excel sıkıştırma biçimi. CSV olarak kaydedip yükleyin.')
}

const parseXml = (bytes: Uint8Array) => new DOMParser().parseFromString(new TextDecoder().decode(bytes), 'application/xml')
const kids = (el: Element, name: string) => Array.from(el.children).filter(c => c.localName === name)
const all = (el: Document | Element, name: string) => Array.from(el.getElementsByTagNameNS('*', name))

function colIndex(ref: string): number {
  const letters = /^[A-Za-z]+/.exec(ref)?.[0].toUpperCase() ?? 'A'
  let n = 0
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64)
  return n - 1
}

function sharedStrings(doc: Document): string[] {
  return all(doc, 'si').map(si => {
    let text = ''
    for (const ch of Array.from(si.children)) {
      if (ch.localName === 't') text += ch.textContent ?? ''
      else if (ch.localName === 'r') text += kids(ch, 't').map(t => t.textContent ?? '').join('')
    }
    return text
  })
}

export async function readXlsx(file: File): Promise<string[][]> {
  const buf = await file.arrayBuffer()
  const dir = readDirectory(buf)
  const get = async (name: string) => {
    const e = dir.get(name)
    return e ? readEntry(buf, e) : null
  }

  let sheetPath = 'xl/worksheets/sheet1.xml'
  const wb = await get('xl/workbook.xml')
  const rels = await get('xl/_rels/workbook.xml.rels')
  if (wb && rels) {
    const first = all(parseXml(wb), 'sheet')[0]
    const rid =
      first?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') ??
      first?.getAttribute('r:id')
    const target = all(parseXml(rels), 'Relationship')
      .find(r => r.getAttribute('Id') === rid)
      ?.getAttribute('Target')
    if (target) sheetPath = target.startsWith('/') ? target.slice(1) : `xl/${target}`
  }
  const sheetBytes = await get(sheetPath)
  if (!sheetBytes) throw new Error('Excel dosyasında okunabilir bir sayfa bulunamadı.')
  const ssBytes = await get('xl/sharedStrings.xml')
  const strings = ssBytes ? sharedStrings(parseXml(ssBytes)) : []

  const rows: string[][] = []
  for (const row of all(parseXml(sheetBytes), 'row')) {
    const r = Number(row.getAttribute('r')) - 1
    const cells: string[] = []
    for (const c of kids(row, 'c')) {
      const ref = c.getAttribute('r') ?? ''
      const type = c.getAttribute('t')
      const v = kids(c, 'v')[0]?.textContent ?? ''
      let value = v
      if (type === 's') value = strings[Number(v)] ?? ''
      else if (type === 'inlineStr') value = all(c, 't').map(t => t.textContent ?? '').join('')
      else if (type === 'b') value = v === '1' ? 'DOĞRU' : 'YANLIŞ'
      else if (type === 'e') value = ''
      cells[ref ? colIndex(ref) : cells.length] = value
    }
    for (let i = 0; i < cells.length; i++) cells[i] ??= ''
    rows[Number.isFinite(r) && r >= 0 ? r : rows.length] = cells
  }
  for (let i = 0; i < rows.length; i++) rows[i] ??= []
  return rows
}

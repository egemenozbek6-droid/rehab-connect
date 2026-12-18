// Öğrencinin aldığı dersler (eğitim alanları): seans formundaki kategori listesini daraltır.
import { moduleCatalog } from './catalog'
import type { Student } from '../types'

export const CATEGORY_NAMES = moduleCatalog.map(c => c.category)

const SHORT: Record<string, string> = {
  'Öğrenme Güçlüğü Olan Bireyler': 'Öğrenme Güçlüğü',
  'Otizm Spektrum Bozukluğu Olan Bireyler': 'Otizm',
  'Dil ve Konuşma Bozukluğu Olan Bireyler': 'Dil ve Konuşma (DKT)',
  'Bedensel Yetersizliği Olan Bireyler': 'Bedensel',
  'Zihinsel Yetersizliği Olan Bireyler': 'Zihinsel',
}
export const categoryShort = (c: string) => SHORT[c] ?? c

/** Öğrencinin tanımlı kategorileri (katalogda olmayanlar atılır). Boş liste = tanımlanmamış. */
export const studentCategories = (s?: Pick<Student, 'categories'>) => (s?.categories ?? []).filter(c => CATEGORY_NAMES.includes(c))

const key = (t: string) => t.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').replace(/[^a-z0-9]/g, '')
const ALIASES: [string, string[]][] = [
  [CATEGORY_NAMES[0], ['ogrenmeguclugu', 'ozelogrenmeguclugu', 'ogrenme', 'oog', 'ogg', 'ozelogrenme']],
  [CATEGORY_NAMES[1], ['otizm', 'otizmspektrum', 'osb', 'otizmspektrumbozuklugu']],
  [CATEGORY_NAMES[2], ['dkt', 'dil', 'konusma', 'dilkonusma', 'dilvekonusma', 'dilvekonusmaterapisi', 'dilvekonusmabozuklugu']],
  [CATEGORY_NAMES[3], ['bedensel', 'bedenselyetersizlik', 'bedenselyetersizligi', 'fiziksel']],
  [CATEGORY_NAMES[4], ['zihinsel', 'zihinselyetersizlik', 'zihinselyetersizligi']],
]

/** Excel hücresi ("Otizm | DKT"): ayırıcı | ; , / + veya satır sonu. Tanınmayan parçalar ayrıca döner. */
export function parseCategories(raw: string): { list: string[]; unknown: string[] } {
  const list: string[] = []
  const unknown: string[] = []
  for (const part of raw.split(/[|;,/+\n]/).map(x => x.trim()).filter(Boolean)) {
    const k = key(part)
    const hit = ALIASES.find(([full, names]) => names.includes(k) || key(full) === k)
    if (!hit) unknown.push(part)
    else if (!list.includes(hit[0])) list.push(hit[0])
  }
  return { list, unknown }
}

import veliAydinlatma from './text/veli-aydinlatma.md?raw'
import veliMedyaRiza from './text/veli-medya-riza.md?raw'
import veliOzelRiza from './text/veli-ozel-riza.md?raw'
import personelAydinlatma from './text/personel-aydinlatma.md?raw'
import personelTaahhut from './text/personel-taahhut.md?raw'
import type { DocId } from './legalConfig'

export const DOCS: Record<DocId, { title: string; md: string }> = {
  'veli-aydinlatma': { title: 'Aydınlatma Metni', md: veliAydinlatma },
  'veli-medya-riza': { title: 'Fotoğraf ve Video Açık Rıza Metni', md: veliMedyaRiza },
  'veli-ozel-riza': { title: 'Gelişim ve Sağlık Bilgileri Açık Rıza Metni', md: veliOzelRiza },
  'personel-aydinlatma': { title: 'Personel Aydınlatma Metni', md: personelAydinlatma },
  'personel-taahhut': { title: 'Gizlilik ve Veri Güvenliği Taahhüdü', md: personelTaahhut },
}

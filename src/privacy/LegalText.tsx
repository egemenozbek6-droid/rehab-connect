import { Fragment, type ReactNode } from 'react'
import { INSTITUTION, LEGAL_FLAGS, appName } from './legalConfig'

/** Koşullu bloklar (<!--if:bayrak--> … <!--/if-->) ve {{YER_TUTUCU}} alanlarını işler. */
export function prepareLegalText(md: string): string {
  const withBlocks = md
    .replace(/<!--if:(\w+)-->\n?([\s\S]*?)<!--\/if-->\n?/g, (_, flag: string, body: string) => (LEGAL_FLAGS[flag] ? body : ''))
    .replace(/<!--ifnot:(\w+)-->\n?([\s\S]*?)<!--\/ifnot-->\n?/g, (_, flag: string, body: string) => (LEGAL_FLAGS[flag] ? '' : body))
  return withBlocks.replace(/\{\{(\w+)\}\}/g, (whole, key: string) => (key === 'APP_NAME' ? appName : (INSTITUTION[key] ?? whole)))
}

function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> : <Fragment key={i}>{part}</Fragment>,
  )
}

/** Küçük, bağımlılıksız Markdown gösterici: #, ##, "- " listeleri, **kalın**, paragraflar. */
export function LegalText({ md }: { md: string }) {
  const lines = prepareLegalText(md).split('\n')
  const out: ReactNode[] = []
  let list: string[] = []
  let para: string[] = []
  const flushList = () => { if (list.length) { out.push(<ul key={out.length} className="legal-list">{list.map((item, i) => <li key={i}>{inline(item)}</li>)}</ul>); list = [] } }
  const flushPara = () => { if (para.length) { out.push(<p key={out.length} className="legal-p">{inline(para.join(' '))}</p>); para = [] } }
  for (const raw of lines) {
    const line = raw.trimEnd()
    if (!line.trim()) { flushList(); flushPara(); continue }
    const heading = /^(#{1,3})\s+(.*)$/.exec(line)
    if (heading) {
      flushList(); flushPara()
      out.push(heading[1].length === 1 ? <h2 key={out.length} className="legal-h1">{heading[2]}</h2> : <h3 key={out.length} className="legal-h2">{heading[2]}</h3>)
      continue
    }
    if (line.startsWith('- ')) { flushPara(); list.push(line.slice(2)); continue }
    flushList(); para.push(line.trim())
  }
  flushList(); flushPara()
  return <div className="legal-text">{out}</div>
}

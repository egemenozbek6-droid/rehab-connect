import re, colorsys
SRC=['src/index.css','src/styles.css']
def parse_hex(t):
    t=t.strip().lower()
    if t=='white': return (255,255,255)
    if t=='black': return (0,0,0)
    m=re.fullmatch(r'#([0-9a-f]{3}|[0-9a-f]{6})',t)
    if not m: return None
    h=m.group(1)
    if len(h)==3: h=''.join(c*2 for c in h)
    return tuple(int(h[i:i+2],16) for i in (0,2,4))
def hls(rgb):
    r,g,b=[x/255 for x in rgb]; h,l,s=colorsys.rgb_to_hls(r,g,b); return h,l,s
def hexof(h,l,s):
    r,g,b=colorsys.hls_to_rgb(h,max(0,min(1,l)),max(0,min(1,s))); return '#%02x%02x%02x'%(round(r*255),round(g*255),round(b*255))
TOK=re.compile(r'#[0-9a-fA-F]{3,6}\b|\bwhite\b')
def map_bg(tok):
    rgb=parse_hex(tok)
    if not rgb: return tok
    h,l,s=hls(rgb)
    if l<0.72: return tok
    if s<0.08: return hexof(0.617,0.14+(1-l)*0.5,0.3)
    return hexof(h,0.14+(1-l)*0.5,s*0.6)
def map_border(tok):
    rgb=parse_hex(tok)
    if not rgb: return tok
    h,l,s=hls(rgb)
    if l<0.72: return tok
    if s<0.08: return hexof(0.617,0.2+(1-l)*0.45,0.25)
    return hexof(h,0.2+(1-l)*0.45,s*0.5)
def map_text(tok):
    rgb=parse_hex(tok)
    if not rgb: return tok
    h,l,s=hls(rgb)
    if l>0.6: return tok
    return hexof(h,0.97-l*0.75,s*0.9)
def strip_comments(s):
    s=re.sub(r'/\*.*?\*/','',s,flags=re.S)
    while True:
        i=s.find('@media print')
        if i<0: return s
        j=s.index('{',i); d=1; k=j+1
        while d:
            d+= (s[k]=='{') - (s[k]=='}'); k+=1
        s=s[:i]+s[k:]
out=[]
count=0
for f in SRC:
    css=strip_comments(open(f,encoding='utf-8').read())
    for m in re.finditer(r'([^{}]+)\{([^{}]*)\}',css):
        sel=m.group(1).strip(); body=m.group(2)
        if sel.startswith('@') or ':root' in sel or sel.startswith('html[') or 'keyframes' in sel or re.fullmatch(r'\d+%|from|to',sel): continue
        decls=[d.strip() for d in body.split(';') if ':' in d]
        props={}
        for d in decls:
            k,v=d.split(':',1); props[k.strip()]=v.strip()
        # mid-tone background → leave text alone
        mid=False
        for k in ('background','background-color'):
            if k in props:
                for t in TOK.findall(props[k]):
                    rgb=parse_hex(t)
                    if rgb:
                        l=hls(rgb)[1]
                        if 0.45<=l<0.72: mid=True
        new=[]
        for k,v in props.items():
            if 'var(' in v and not TOK.search(v): continue
            if k in ('background','background-color'):
                nv=TOK.sub(lambda mm:map_bg(mm.group(0)),v)
            elif k=='color' and not mid:
                nv=TOK.sub(lambda mm:map_text(mm.group(0)),v)
            elif k.startswith('border') or k=='outline':
                nv=TOK.sub(lambda mm:map_border(mm.group(0)),v)
            else: continue
            if nv!=v: new.append(f'{k}:{nv}')
        if new:
            sels=[x.strip() for x in sel.split(',')]
            out.append(','.join("html[data-theme='dark'] "+x for x in sels)+'{'+';'.join(new)+'}')
            count+=1
header="""/* Koyu tema (Profil → Görünüm). index.css ve styles.css'teki açık renkler otomatik çevrilerek üretildi (araç: bakım notlarına bakın),
   sondaki elle ayarlar üstüne yazar. Yalnızca ekranda geçerlidir; yazdırmada açık kalır. */
html[data-theme='dark']{
  color-scheme:dark;
  --primary:#3b82f6;--primary-dark:#2563eb;--success:#22c55e;--warning:#f59e0b;--danger:#ef4444;
  --bg:#111a2e;--card:#1a2438;--text:#e5eaf3;--text-muted:#94a3b8;--border:#2a3550;
}
@media screen{
"""
tail="""html[data-theme='dark'] body{background:#080d19!important}
html[data-theme='dark'] .header{background:#1d4ed8}
html[data-theme='dark'] .input,html[data-theme='dark'] select.input,html[data-theme='dark'] textarea.input{background:#111a2e;color:var(--text);border-color:#334155}
html[data-theme='dark'] .input::placeholder,html[data-theme='dark'] textarea::placeholder{color:#64748b}
html[data-theme='dark'] .nav-item{color:#94a3b8}
html[data-theme='dark'] .nav-item.active{color:#93c5fd}
html[data-theme='dark'] .btn-outline{background:transparent}
html[data-theme='dark'] :focus-visible{outline:3px solid #60a5fa}
html[data-theme='dark'] .chart-wrap line{stroke:#2a3550}
html[data-theme='dark'] .chart-wrap text{fill:#94a3b8}
html[data-theme='dark'] .chart-wrap circle{fill:#1a2438}
html[data-theme='dark'] img{filter:brightness(.92)}
html[data-theme='dark'] .avatar{filter:none}
html[data-theme='dark'] .badge-blue{color:#93c5fd}
}
"""
open('src/dark.css','w',encoding='utf-8').write(header+'\n'.join(out)+'\n'+tail)
print(count,'rules')

from pathlib import Path
import json,datetime
p=Path('index.html');t=p.read_text(); start=t.index('function bQ(){'); end=t.index('function ',start+15); seg=t[start:end]
a='className:"lg:hidden flex items-center gap-2.5 min-w-0","aria-label":"Inicio"'
b='className:"lg:hidden flex flex-1 items-center gap-2 min-w-0","aria-label":"Inicio"'
assert seg.count(a)==1;seg=seg.replace(a,b,1)
a='className:"block font-heading font-bold text-[15px] max-[359px]:text-[14px] text-text-primary leading-tight truncate",children:V.name'
b='className:"block font-heading font-bold text-[15px] max-[359px]:text-[14px] text-text-primary leading-tight",style:{display:"block",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"},title:V.name,children:V.name'
assert seg.count(a)==1;seg=seg.replace(a,b,1)
a='className:"block text-[11px] text-text-muted",children:[m2(p2(e.date))," ",kA(e.date)]'
b='className:"block text-[11px] text-text-muted",style:{whiteSpace:"nowrap",overflow:"hidden",textOverflow:"clip"},children:[m2(p2(e.date))," ",kA(e.date)]'
assert seg.count(a)==1;seg=seg.replace(a,b,1)
t=t[:start]+seg+t[end:]
start=t.index("return s.jsxs('svg',{...props,children:[s.jsx('path',{d:'M16 3h16v3")
end=t.index('}function PixelevenMarcador()',start)
new="""return s.jsxs('svg',{...props,children:[s.jsx('path',{d:'M16 3h16v3h6v4h4v6h3v16h-3v6h-4v4h-6v3H16v-3h-6v-4H6v-6H3V16h3v-6h4V6h6z',fill:'#613500'}),s.jsx('path',{d:'M16 6h16v3h6v6h3v18h-3v6h-6v3H16v-3h-6v-6H7V15h3V9h6z',fill:'#ffc83f'}),s.jsx('path',{d:'M16 7h15v3h5v4H12v-4h4z',fill:'#ffec90'}),s.jsx('path',{d:'M23 14h3l7 6-3 9-6 3-6-3-3-9z',fill:'#744315'}),s.jsx('path',{d:'M21 17h5l4 4-2 6-4 2-4-2-2-6z',fill:'#a96116'}),s.jsx('path',{d:'M19 5l-2 6 3 5M29 5l2 6-3 5M7 17l8 3M41 17l-8 3M9 34l9-6M39 34l-9-6M19 42l5-10 5 10',fill:'none',stroke:'#8b4c09',strokeWidth:'2.5',strokeLinejoin:'round'}),s.jsx('path',{d:'M10 15l3-5h5M8 20v3',fill:'none',stroke:'#fff3b0',strokeWidth:'2.5',strokeLinecap:'square'}),s.jsx('path',{d:'M11 34h3v3h3v3h-3v-2h-3zM34 34h3v3h-3z',fill:'#e59918'})]})"""
t=t[:start]+new+t[end:]
assert t.count('20261118-iconos-recursos')==2;t=t.replace('20261118-iconos-recursos','20261118-barra-balon')
p.write_text(t);Path('version.json').write_text(json.dumps({'build':'20261118-barra-balon','date':datetime.datetime.now(datetime.timezone.utc).isoformat()})+'\n')

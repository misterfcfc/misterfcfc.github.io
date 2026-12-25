from pathlib import Path
import json,datetime
p=Path('index.html');t=p.read_text()
a='className:"max-w-7xl mx-auto px-4 lg:px-8 h-16 flex items-center gap-3",children:[s.jsxs("button",{type:"button",onClick:()=>A("inicio")'
b='className:"px-cabecera-fila max-w-7xl mx-auto px-4 lg:px-8 h-16 flex items-center gap-3",children:[s.jsxs("button",{type:"button",onClick:()=>A("inicio")'
assert t.count(a)==1;t=t.replace(a,b,1)
a='className:"lg:hidden flex flex-1 items-center gap-2 min-w-0","aria-label":"Inicio"';b='className:"px-cabecera-club lg:hidden flex flex-1 items-center gap-2 min-w-0","aria-label":"Inicio"';assert t.count(a)==1;t=t.replace(a,b,1)
a='style:{display:"block",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"},title:V.name,children:V.name';b='style:{display:"block",whiteSpace:"normal",overflow:"visible",overflowWrap:"anywhere"},title:V.name,children:V.name';assert t.count(a)==1;t=t.replace(a,b,1)
a='className:"ml-auto flex items-center gap-1 sm:gap-2 shrink-0",children:[s.jsx(PixelevenMarcador,{})';b='className:"px-cabecera-acciones ml-auto flex items-center gap-1 sm:gap-2 shrink-0",children:[s.jsx(PixelevenMarcador,{})';assert t.count(a)==1;t=t.replace(a,b,1)
css='<style id="px-cabecera-ajustes">.arcade-topbar:after{display:none!important}@media(max-width:1023px){.px-cabecera-fila{height:auto!important;min-height:0;flex-wrap:wrap;row-gap:5px!important;padding-top:8px;padding-bottom:8px}.px-cabecera-club{flex:0 0 100%!important;width:100%;align-items:center}.px-cabecera-acciones{width:100%;margin-left:0!important;justify-content:flex-end;min-width:0}}</style>'
assert '</head>' in t;t=t.replace('</head>',css+'</head>',1)
start=t.index("return s.jsxs('svg',{...props,children:[s.jsx('path',{d:'M16 3h16v3")
end=t.index('}function PixelevenMarcador()',start)
new="""return s.jsxs('svg',{...props,children:[s.jsx('circle',{cx:'24',cy:'24',r:'21',fill:'#56300b'}),s.jsx('circle',{cx:'24',cy:'24',r:'19',fill:'#f8be32'}),s.jsx('path',{d:'M6 21C7 12 14 6 23 5c8-1 15 4 18 10C34 9 22 8 14 13c-3 2-6 5-8 8z',fill:'#ffe88c'}),s.jsx('path',{d:'M8 29c3 9 10 14 18 14 6 0 12-4 15-10-7 5-19 8-33-4z',fill:'#d98a17'}),s.jsx('path',{d:'M24 14l7 5-3 8h-8l-3-8z',fill:'#714008',stroke:'#603208',strokeWidth:'1.5',strokeLinejoin:'round'}),s.jsx('path',{d:'M17 19l-6-3-4 4M31 19l6-3 4 4M20 27l-4 7 3 7M28 27l4 7-3 7M24 14V6',fill:'none',stroke:'#824908',strokeWidth:'2',strokeLinejoin:'round'}),s.jsx('path',{d:'M11 15l3-5 5-2 5-2-2 5-5 4-4 1zM37 15l-3-5-5-2-5-2 2 5 5 4 4 1zM7 21l4-5 3 5-1 7-5 3-2-5zM41 21l-4-5-3 5 1 7 5 3 2-5zM17 37l2 4 5 2 5-2 2-4-7-4z',fill:'#8d4d0b'}),s.jsx('path',{d:'M9 17c2-4 5-7 9-9',fill:'none',stroke:'#fff5bf',strokeWidth:'2.5',strokeLinecap:'round'}),s.jsx('path',{d:'M13 23h3v3h-3z',fill:'#ffdc68',opacity:'.8'})]})"""
t=t[:start]+new+t[end:]
assert t.count('20261118-barra-balon')==2;t=t.replace('20261118-barra-balon','20261118-cabecera-completa')
p.write_text(t);Path('version.json').write_text(json.dumps({'build':'20261118-cabecera-completa','date':datetime.datetime.now(datetime.timezone.utc).isoformat()})+'\n')

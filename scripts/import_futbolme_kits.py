#!/usr/bin/env python3
"""Traduce las descripciones de camisetas de Futbolme a diseños del juego.
Solo se importa una descripción cuando sus colores y patrón se reconocen sin ambigüedad.
El JSON resultante se versiona: scripts/futbolme_raw.json es una caché local ignorada.
"""
import json, os, re
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
source = json.load(open(os.path.join(root, 'scripts/futbolme_raw.json')))
path = os.path.join(root, 'src/data/world/kit_fixes.json')
fixes = json.load(open(path))
colors = {'blanca':'#ffffff', 'roja':'#cf172e', 'azul':'#1451a2', 'azul celeste':'#6abbe8', 'azul marino':'#122d5d', 'verde':'#147b40', 'verde oscuro':'#145332', 'verde mar':'#138b80', 'amarilla':'#f1ce00', 'negra':'#191919', 'granate':'#801c33', 'morada':'#783e93', 'naranja':'#f57a17', 'amarillo fosforito':'#e4e914'}
pairs = {'rojiblanca':('roja','blanca'), 'blanquiazul':('blanca','azul'), 'azulgrana':('azul marino','granate'), 'rojinegra':('roja','negra'), 'verdiblanca':('verde','blanca'), 'blanquiverde':('blanca','verde'), 'blanquinegra':('blanca','negra'), 'gualdinegra':('amarilla','negra'), 'verdirroja':('verde','roja'), 'rojigualda':('roja','amarilla'), 'verdinegra':('verde','negra'), 'gualdiverde':('amarilla','verde')}

def convert(desc):
    s = re.split(r'[,.;]', desc.lower())[0].replace('camiseta ', '').strip()
    pair = next((v for k,v in pairs.items() if s.startswith(k)), None)
    pattern = None
    if pair:
        a,b = (colors[x] for x in pair)
        if 'rayas verticales' in s: pattern='stripes'
        elif 'rayas horizontales' in s: pattern='hoops'
        elif 'mitades verticales' in s: pattern='halves'
        elif 'arlequinada' in s or 'a cuadros' in s: pattern='checks'
    else:
        name=next((k for k in sorted(colors,key=len,reverse=True) if s == k or s.startswith(k+' ')),None)
        if not name: return None
        a=colors[name]; b=a
        if s == name: pattern='solid'
        elif 'franja diagonal ' in s:
            color=s.split('franja diagonal ',1)[1].split(' ')[0]
            if color in colors: b=colors[color]; pattern='sash'
        elif 'franja vertical ' in s:
            color=s.split('franja vertical ',1)[1].split(' ')[0]
            if color in colors: b=colors[color]; pattern='center'
        elif 'franja horizontal ' in s:
            color=s.split('franja horizontal ',1)[1].split(' ')[0]
            if color in colors: b=colors[color]; pattern='band'
        elif 'franjas verticales ' in s:
            color=s.split('franjas verticales ',1)[1].strip()
            if color in colors: b=colors[color]; pattern='stripes'
    if not pattern: return None
    rgb=[int(a[i:i+2],16) for i in (1,3,5)]
    number='#111111' if (0.299*rgb[0]+0.587*rgb[1]+0.114*rgb[2])>155 else '#ffffff'
    return {'pattern':pattern,'primary':a,'secondary':b,'number':number}

count=0
for id, t in source['teams'].items():
    key=str(12000000+int(id))
    if key in fixes: continue # no sobrescribir una corrección contrastada por el club
    k=convert(t.get('kit',''))
    if k: fixes[key]=k; count+=1
with open(path,'w') as f: json.dump(fixes,f,ensure_ascii=False,indent=2);f.write('\n')
print('Descripciones importadas:',count)

#!/usr/bin/env python3
"""Rehace solo algunos escudos de src/data/world/crests.json, sin regenerar los 4.000 (fetch_world_assets.py los
rehace todos si cambia su URL, pero crests.json está recomprimido con compact_crests.py y regenerarlo entero lo
engordaría).

  · scripts/crest_update.json {id: url}: escudos anticuados de ESPN cambiados por el actual de FotMob (Hull City,
    Sporting CP, Atalanta, Peterborough, Tottenham…). Se eligieron comparando cada escudo de ESPN con el de FotMob del
    mismo equipo (emparejados por nombre en su liga) y revisando a ojo los que cambian; los que FotMob tiene mal se
    quedan con el de ESPN (Goiás, Durban City, Ciudad de Bolívar).
  · REDO: escudos que se vuelven a procesar desde su misma imagen (fondo semitransparente o de color que no se quitó).
  · ALIAS: clubes que llevan el escudo de otro («=<id>»).

Cada escudo pasa por el mismo proceso que fetch_world_assets.crest() (sin fondo blanco, de color ni semitransparente,
recortado, cuadrado, 96 px) y se recomprime como compact_crests.py (WebP 75 %, transparencia 35). Actualiza también
crest_urls.json y crest_srcs.json, y vuelve a calcular crest_tone.json (trazo fino en el tema donde no se verían).
    python3 scripts/update_crests.py            (ONLY=id,id para rehacer solo esos)
"""
import base64, io, json, os, sys
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import fetch_world_assets as FA  # noqa: E402

OUT = FA.OUT
UPD = json.load(open(os.path.join(HERE, "crest_update.json")))
REDO = {"12952951",   # Espartano FC (Honduras): cuadrado con trama semitransparente (Sofascore)
        "12820755",   # Chabab Khénifra (Marruecos): cuadrado gris semitransparente (365scores)
        "12789823"}   # AC Saluzzo: rectángulo negro detrás del escudo (Flashscore)
ALIAS = {"4173026": "=100570"}   # Club NXT: el escudo del Club Brugge


def recompress(uri):
    raw = base64.b64decode(uri.split(",", 1)[1])
    im = Image.open(io.BytesIO(raw)).convert("RGBA")
    b = io.BytesIO()
    im.save(b, "WEBP", quality=75, alpha_quality=35, method=6)
    return "data:image/webp;base64," + base64.b64encode(b.getvalue()).decode("ascii") if b.tell() < len(raw) * 0.97 else uri


def main():
    crests = json.load(open(OUT, encoding="utf-8"))
    urls = json.load(open(os.path.join(HERE, "crest_urls.json")))
    srcs = json.load(open(FA.SRCS))
    jobs = {}
    for cid, url in UPD.items():
        if cid in crests or cid in urls:
            jobs[cid] = url
    for cid in REDO:
        jobs.setdefault(cid, urls[cid])
    only = set(x for x in os.environ.get("ONLY", "").split(",") if x)   # ONLY=id,id: solo esos
    if only:
        jobs = {cid: url for cid, url in jobs.items() if cid in only}
    print("escudos a rehacer:", len(jobs), flush=True)
    with ThreadPoolExecutor(8) as ex:
        res = dict(ex.map(FA.crest, jobs.items()))
    bad = [cid for cid, uri in res.items() if not uri]
    for cid, uri in res.items():
        if not uri:
            continue
        crests[cid] = recompress(uri)
        urls[cid] = srcs[cid] = jobs[cid]
    for cid, ref in ALIAS.items():
        crests[cid] = urls[cid] = srcs[cid] = ref
    json.dump(crests, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    json.dump(urls, open(os.path.join(HERE, "crest_urls.json"), "w"), indent=0)
    json.dump(dict(sorted(srcs.items())), open(FA.SRCS, "w"), indent=0, sort_keys=True)
    print(f"rehechos {len(res) - len(bad)} · alias {len(ALIAS)} · sin imagen {len(bad)} {bad[:10]} · crests.json "
          f"{os.path.getsize(OUT) / 1e6:.1f} MB")
    FA.crest_tones(crests)


if __name__ == "__main__":
    main()

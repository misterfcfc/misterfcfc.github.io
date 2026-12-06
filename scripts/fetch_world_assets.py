"""Escudos de los clubes del «Mundo» (logos ESPN) → WebP pequeño en data URI, y banderas que falten.

Salida: src/data/world/crests.json  {clubId: "data:image/webp;base64,..."}
        public/flags/{code}.svg      (banderas nuevas desde flagcdn)
"""
import base64, io, json, os, re, sys, time, concurrent.futures as cf, urllib.request
from collections import deque
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
URLS = json.load(open(os.path.join(HERE, "crest_urls.json")))
FLAGS = json.load(open(os.path.join(HERE, "flags_needed_world.json")))
CACHE = os.path.expanduser("~/.cache/world_crests")
OUT = os.path.join(ROOT, "src", "data", "world", "crests.json")
FLAG_DIR = os.path.join(ROOT, "public", "flags")
UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"
# Wikimedia exige un User-Agent descriptivo (con un navegador genérico responde 403)
UA_WIKI = "MisterFCAssetFetcher/1.0 (https://github.com/misterfc; misterfc.dev@gmail.com) curl/8.5"
SRCS = os.path.join(HERE, "crest_srcs.json")   # URL de la que salió cada escudo generado (para rehacerlo si cambia)
SIZE = 96      # mismo tamaño y calidad para todos los escudos (nítidos también en pantallas de alta densidad)
QUALITY = 85


def get(url, tries=3):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA_WIKI if "wikimedia.org" in url else UA})
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.read()
        except Exception:  # noqa
            time.sleep(1 + i)
    return None


# Escudos cuyo recuadro blanco forma parte del logo
KEEP_BG = {"3008632",    # Levski Sofia (el blanco interior del logo no está cerrado)
           "100127",     # Hamburgo (FotMob): el marco blanco del rectángulo azul es del escudo
           "121821"}     # One Knoxville (FotMob): el borde crema del escudo
# Escudos sobre un rectángulo opaco de otro color (no blanco): se quita el fondo de ese color unido al borde
FLAT_BG = {"12789823"}   # AC Saluzzo (Flashscore): escudo granate sobre un rectángulo negro
# Escudos con el interior blanco abierto al fondo: solo se quita el blanco que queda fuera de su envolvente convexa
HULL_BG = {"4428850",    # Doma United
           "12014046",   # FC Bidezarra
           "12165600",   # Barberian (Tanzania): logotipo negro sobre blanco, sin el blanco no se vería en el tema oscuro
           "12668397",   # INFOP (Honduras): letras negras sobre blanco
           "12120752"}   # Songea United (Tanzania): escudo blanco con letras negras, sobre fondo blanco
# Logotipos ya transparentes con letras negras que no se verían en el tema oscuro: se les pone detrás una placa blanca con la
# forma de su envolvente convexa (como si fuera el blanco de su escudo)
PLATE_BG = {"12668397"}  # INFOP (Honduras): la imagen de Sofascore ya viene sin fondo


def _plate(im):
    """Compone el logotipo sobre una placa blanca: envolvente convexa del contenido opaco, ensanchada y suavizada."""
    from PIL import ImageDraw, ImageFilter
    W, H = im.size
    pad = max(4, round(max(W, H) * 0.04))
    big = Image.new("RGBA", (W + 2 * pad, H + 2 * pad), (0, 0, 0, 0))
    big.paste(im, (pad, pad))
    px = big.load()
    pts = sorted({(x, y) for y in range(big.height) for x in range(big.width) if px[x, y][3] > 40})
    if len(pts) < 3:
        return im

    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lower, upper = [], []
    for p_ in pts:
        while len(lower) >= 2 and cross(lower[-2], lower[-1], p_) <= 0:
            lower.pop()
        lower.append(p_)
    for p_ in reversed(pts):
        while len(upper) >= 2 and cross(upper[-2], upper[-1], p_) <= 0:
            upper.pop()
        upper.append(p_)
    m = Image.new("L", big.size, 0)
    ImageDraw.Draw(m).polygon(lower[:-1] + upper[:-1], fill=255)
    m = m.filter(ImageFilter.MaxFilter(2 * (pad // 2) + 1)).filter(ImageFilter.GaussianBlur(pad / 3))
    plate = Image.new("RGBA", big.size, (255, 255, 255, 0))
    plate.putalpha(m)
    plate.alpha_composite(big)
    return plate


def _hull_mask(im):
    """Máscara (L) de la envolvente convexa del contenido no blanco, ensanchada 2 px."""
    from PIL import ImageDraw, ImageFilter
    W, H = im.size
    px = im.load()
    pts = sorted({(x, y) for y in range(H) for x in range(W) if px[x, y][3] > 60 and not _whiteish(px[x, y])})
    if len(pts) < 3:
        return None

    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lower, upper = [], []
    for p_ in pts:
        while len(lower) >= 2 and cross(lower[-2], lower[-1], p_) <= 0:
            lower.pop()
        lower.append(p_)
    for p_ in reversed(pts):
        while len(upper) >= 2 and cross(upper[-2], upper[-1], p_) <= 0:
            upper.pop()
        upper.append(p_)
    m = Image.new("L", (W, H), 0)
    ImageDraw.Draw(m).polygon(lower[:-1] + upper[:-1], fill=255)
    return m.filter(ImageFilter.MaxFilter(5))


def _whiteish(p, lo=200, sat=42, amin=60):
    r, g, b, a = p
    return a > amin and min(r, g, b) >= lo and max(r, g, b) - min(r, g, b) <= sat


def strip_bg(im, hull=False):
    """Quita el fondo opaco casi blanco que rodea el escudo (el que está unido a los bordes de la imagen).

    Solo actúa si al menos dos esquinas son blancas y opacas o si el 30 % del borde de la imagen es blanco (escudos sobre
    un cuadrado o un rectángulo redondeado blanco); los blancos del propio escudo quedan dentro de su contorno. El antialias del borde (mezcla del escudo con el blanco) pasa a
    semitransparencia («color a alfa») para que no quede un halo blanco sobre el fondo oscuro del juego."""
    W, H = im.size
    px = im.load()
    corners = [(0, 0), (W - 1, 0), (0, H - 1), (W - 1, H - 1)]
    border = [(x, y) for x in range(W) for y in (0, H - 1)] + [(x, y) for y in range(1, H - 1) for x in (0, W - 1)]
    if sum(1 for xy in corners if _whiteish(px[xy])) < 2 and sum(1 for xy in border if _whiteish(px[xy])) < 0.30 * len(border):
        return im
    seen = bytearray(W * H)
    q = deque()
    for x in range(W):
        for y in (0, H - 1):
            if not seen[y * W + x] and _whiteish(px[x, y]):
                seen[y * W + x] = 1
                q.append((x, y))
    for y in range(H):
        for x in (0, W - 1):
            if not seen[y * W + x] and _whiteish(px[x, y]):
                seen[y * W + x] = 1
                q.append((x, y))
    while q:
        x, y = q.popleft()
        for X, Y in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= X < W and 0 <= Y < H and not seen[Y * W + X] and _whiteish(px[X, Y]):
                seen[Y * W + X] = 1
                q.append((X, Y))
    if hull:
        hm = _hull_mask(im)
        if hm is not None:
            hp = hm.load()
            for i in range(W * H):
                if seen[i] and hp[i % W, i // W]:
                    seen[i] = 0
    ring = set()
    for i in range(W * H):
        if seen[i]:
            x, y = i % W, i // W
            px[x, y] = (255, 255, 255, 0)
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    X, Y = x + dx, y + dy
                    if 0 <= X < W and 0 <= Y < H and not seen[Y * W + X]:
                        ring.add((X, Y))
    # borde: color a alfa respecto al blanco en 2 px (solo píxeles claros: los contornos oscuros se quedan opacos)
    for _ in range(2):
        nxt = set()
        for x, y in ring:
            r, g, b, a = px[x, y]
            if a == 0 or min(r, g, b) < 110:
                continue
            al = max(255 - r, 255 - g, 255 - b) / 255
            if al >= 0.98:
                continue
            al = max(al, 0.04)
            un = lambda c: max(0, min(255, round((c - (1 - al) * 255) / al)))
            px[x, y] = (un(r), un(g), un(b), round(a * al))
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    X, Y = x + dx, y + dy
                    if 0 <= X < W and 0 <= Y < H and (X, Y) not in ring and px[X, Y][3] > 0:
                        nxt.add((X, Y))
        ring = nxt
    return im


def _flood(W, H, ok):
    """Píxeles unidos al borde de la imagen que cumplen ok(x, y) (relleno desde los cuatro lados)."""
    seen = bytearray(W * H)
    q = deque()
    for x in range(W):
        for y in (0, H - 1):
            if not seen[y * W + x] and ok(x, y):
                seen[y * W + x] = 1
                q.append((x, y))
    for y in range(H):
        for x in (0, W - 1):
            if not seen[y * W + x] and ok(x, y):
                seen[y * W + x] = 1
                q.append((x, y))
    while q:
        x, y = q.popleft()
        for X, Y in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= X < W and 0 <= Y < H and not seen[Y * W + X] and ok(X, Y):
                seen[Y * W + X] = 1
                q.append((X, Y))
    return seen


def strip_faint(im):
    """Quita el fondo semitransparente que rodea a algunos escudos: un cuadrado blanco, gris o con trama casi invisible
    (Sofascore, 365scores, algunos PNG de ESPN) que en el tema oscuro se ve como un recuadro más claro.

    Se mira el borde del recuadro del contenido: si casi todo él es visible pero tenue (el contorno de un escudo normal
    es opaco o solo lo toca en unos puntos), es un fondo: se borra la zona tenue unida al borde y el alfa del resto se
    reescala sobre ese nivel para que el antialias del escudo no deje un cerco claro."""
    bb = im.getbbox()
    if not bb:
        return im
    im = im.crop(bb)
    W, H = im.size
    if W < 8 or H < 8:
        return im
    ap = im.getchannel("A").load()
    border = [ap[x, y] for x in range(W) for y in (0, H - 1)] + [ap[x, y] for y in range(1, H - 1) for x in (0, W - 1)]
    vis = sorted(v for v in border if v >= 3)
    if len(vis) < 0.6 * len(border):
        return im
    lvl = vis[int(0.9 * (len(vis) - 1))]
    if lvl > 120:
        return im
    thr = min(200, int(lvl * 1.6) + 6)
    seen = _flood(W, H, lambda x, y: ap[x, y] <= thr)
    if sum(seen) < 0.08 * W * H:
        return im
    out = im.copy()
    px = out.load()
    for y in range(H):
        for x in range(W):
            r, g, b, a = px[x, y]
            if seen[y * W + x]:
                px[x, y] = (r, g, b, 0)
            elif a < 255:
                px[x, y] = (r, g, b, max(0, min(255, round((a - lvl) * 255 / (255 - lvl)))))
    return out


def strip_flat(im, tol=60):
    """Quita un fondo opaco de un solo color (negro, gris…) unido al borde del recuadro del contenido (FLAT_BG)."""
    bb = im.getbbox()
    if bb:
        im = im.crop(bb)
    W, H = im.size
    px = im.load()
    border = [(x, y) for x in range(W) for y in (0, H - 1)] + [(x, y) for y in range(1, H - 1) for x in (0, W - 1)]
    ops = [px[xy] for xy in border if px[xy][3] > 200]
    if len(ops) < 0.3 * len(border):
        return im
    ref = [sorted(p[i] for p in ops)[len(ops) // 2] for i in range(3)]

    def close(x, y):
        p = px[x, y]
        return p[3] == 0 or max(abs(p[i] - ref[i]) for i in range(3)) <= tol
    seen = _flood(W, H, close)
    for i in range(W * H):
        if seen[i]:
            x, y = i % W, i // W
            r, g, b, _ = px[x, y]
            px[x, y] = (r, g, b, 0)
    return im


def crest(item):
    cid, url = item
    path = os.path.join(CACHE, f"{cid}.png")
    meta = path + ".url"
    # la caché vale si es de esa misma URL (sin registro: imagen de antes de guardarlo, se vuelve a descargar)
    if not os.path.exists(path) or not os.path.exists(meta) or open(meta).read().strip() != url:
        data = get(url)
        if not data:
            return cid, None
        open(path, "wb").write(data)
        open(meta, "w").write(url)
    try:
        im = Image.open(path).convert("RGBA")
        if max(im.size) > 512:      # el resultado es de 96 px: se trabaja a 512 como mucho
            im.thumbnail((512, 512), Image.LANCZOS)
        # escudos sobre un cuadrado blanco u opaco (futbolme, JPG, algunos PNG de ESPN/FotMob/Wikipedia): fondo fuera
        if str(cid) not in KEEP_BG:
            im = strip_bg(im, hull=str(cid) in HULL_BG)
            if str(cid) in FLAT_BG:
                im = strip_flat(im)
            # y el fondo semitransparente (recuadro casi invisible) que queda en algunos
            im = strip_faint(im)
        if str(cid) in PLATE_BG:
            im = _plate(im)
        bbox = im.getbbox()
        if bbox:
            im = im.crop(bbox)
        w, h = im.size
        s = max(w, h)
        canvas = Image.new("RGBA", (s, s), (0, 0, 0, 0))
        canvas.paste(im, ((s - w) // 2, (s - h) // 2))
        canvas = canvas.resize((SIZE, SIZE), Image.LANCZOS)
        buf = io.BytesIO()
        canvas.save(buf, "WEBP", quality=QUALITY, method=6)
        return cid, "data:image/webp;base64," + base64.b64encode(buf.getvalue()).decode()
    except Exception as e:  # noqa
        print("  ! escudo", cid, e)
        return cid, None


def dominant_colors(path):
    """Dos colores dominantes del escudo (sin transparencias ni blancos/grises casi puros) para clubes sin colores."""
    im = Image.open(path).convert("RGBA").resize((48, 48))
    cnt = {}
    for r, g, b, a in (im.get_flattened_data() if hasattr(im, 'get_flattened_data') else im.getdata()):
        if a < 160:
            continue
        mx, mn = max(r, g, b), min(r, g, b)
        if mx > 235 and mn > 215:
            continue  # blanco
        key = (r // 32, g // 32, b // 32)
        e = cnt.setdefault(key, [0, 0, 0, 0])
        e[0] += 1; e[1] += r; e[2] += g; e[3] += b
    tops = sorted(cnt.values(), key=lambda e: -e[0])
    cols = []
    for n, r, g, b in tops:
        c = (r // n, g // n, b // n)
        if all(sum(abs(c[i] - d[i]) for i in range(3)) > 90 for d in cols):
            cols.append(c)
        if len(cols) == 2:
            break
    return ["#%02x%02x%02x" % c for c in cols]


TONE_OUT = os.path.join(ROOT, "src", "data", "world", "crest_tone.json")


def crest_tones(crests):
    """Escudos que no se verían bien sobre el fondo de uno de los temas: src/data/world/crest_tone.json {"d": [ids],
    "l": [ids]}. Crest() les pone un trazo muy fino del color contrario alrededor, solo en ese tema.

    · "d" (tema oscuro: fondos del color de la competición en un tono profundo): escudos cuyo contorno es oscuro o de un
      color apagado (Juventus, Liverpool, Nottingham Forest, Tottenham…). Se mira la franja exterior del escudo (y la de
      sus huecos), 2 px a 96 px: si menos de la mitad llega a un contraste WCAG de 3 frente al fondo, lleva trazo blanco.
    · "l" (tema claro): escudos casi blancos o amarillo claro (FC Lahti…), por el contraste de todo el escudo.
    Se incluyen los escudos propios de LaLiga (src/data/assets.js), que tienen prioridad sobre los de crests.json."""
    try:
        import numpy as np
    except ImportError:
        print("  (sin numpy: crest_tone.json no se actualiza)")
        return

    def rel_l(rgb):
        c = rgb / 255.0
        c = np.where(c <= 0.03928, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
        return 0.2126 * c[..., 0] + 0.7152 * c[..., 1] + 0.0722 * c[..., 2]

    def con(lum, bg):
        return (np.maximum(lum, bg) + 0.05) / (np.minimum(lum, bg) + 0.05)
    bg_d = 0.05   # fondo y tarjetas del tema oscuro (OKLCH L 0,33-0,38 del color de la competición)
    bg_l = rel_l(np.array([0xf3, 0xf6, 0xef], dtype=np.float64))   # fondo del tema claro
    imgs = dict(crests)
    try:
        js = open(os.path.join(ROOT, "src", "data", "assets.js"), encoding="utf-8").read()
        imgs.update(json.loads(re.search(r"export const CRESTS = (\{.*?\})\n", js, re.S).group(1)))
    except Exception as e:  # noqa
        print("  (sin los escudos de assets.js:", e, ")")
    dark, light = [], []
    for cid, uri in imgs.items():
        if not uri.startswith("data:"):
            continue
        try:
            im = Image.open(io.BytesIO(base64.b64decode(uri.split(",", 1)[1]))).convert("RGBA")
        except Exception:  # noqa
            continue
        if im.size != (SIZE, SIZE):
            im = im.resize((SIZE, SIZE), Image.LANCZOS)
        a = np.asarray(im).astype(np.float64)
        al = a[..., 3]
        op = a[al > 128][:, :3]
        if len(op) < 50:
            continue
        # franja exterior: píxeles opacos a 2 px o menos de uno transparente
        tr = np.pad(al < 60, 2, constant_values=True)
        near = np.zeros_like(al, dtype=bool)
        for dy in range(5):
            for dx in range(5):
                near |= tr[dy:dy + SIZE, dx:dx + SIZE]
        band = near & (al >= 160)
        if band.sum() >= 20 and (con(rel_l(a[band][:, :3]), bg_d) >= 3.0).mean() < 0.5:
            dark.append(cid)
        if (con(rel_l(op), bg_l) >= 1.6).mean() < 0.2:
            light.append(cid)
    json.dump({"d": sorted(dark, key=int), "l": sorted(light, key=int)}, open(TONE_OUT, "w"), separators=(",", ":"))
    print("escudos con trazo: tema oscuro", len(dark), "· tema claro", len(light))


def main():
    os.makedirs(CACHE, exist_ok=True)
    # se conservan los escudos ya generados (mismo tamaño y calidad); solo se descargan los de clubes nuevos
    # (FORCE=1 para regenerarlos todos)
    prev = {} if os.environ.get("FORCE") or not os.path.exists(OUT) else json.load(open(OUT))
    redo = os.environ.get("REDO")  # REDO=futbolme: regenera los escudos cuya URL contiene ese texto
    # REDO_IDS=1,2,3 o REDO_IDS=@fichero.json (lista de ids): regenera esos escudos (p. ej. tras quitarles el fondo)
    rid = os.environ.get("REDO_IDS", "")
    redo_ids = set(map(str, json.load(open(rid[1:])))) if rid.startswith("@") else set(x for x in rid.split(",") if x)
    srcs = json.load(open(SRCS)) if os.path.exists(SRCS) else {}
    # se rehacen los escudos cuya URL ha cambiado desde que se generaron (p. ej. una corrección en crest_fix.json)
    out = {cid: uri for cid, uri in prev.items()
           if cid in URLS and cid not in redo_ids and not (redo and redo in URLS[cid]) and srcs.get(cid, URLS[cid]) == URLS[cid]}
    # «=<id>»: el mismo escudo que ese club (filiales: el del primer equipo); se resuelve en el juego, sin imagen propia
    for cid, url in URLS.items():
        if url.startswith("="):
            out[cid] = url
    # mismo escudo que otro club ya generado (misma URL)
    by_url = {URLS[cid]: uri for cid, uri in out.items() if not uri.startswith("=")}
    for cid, url in URLS.items():
        if cid not in out and url in by_url:
            out[cid] = by_url[url]
    todo = {cid: url for cid, url in URLS.items() if cid not in out}
    print("escudos conservados", len(out), "· nuevos", len(todo), flush=True)
    with cf.ThreadPoolExecutor(max_workers=10) as ex:
        for i, (cid, uri) in enumerate(ex.map(crest, todo.items())):
            if uri:
                out[cid] = uri
            if i % 200 == 0:
                print("escudos", i, "/", len(todo), flush=True)
    json.dump(out, open(OUT, "w"), separators=(",", ":"))
    json.dump({cid: URLS[cid] for cid in out}, open(SRCS, "w"), indent=0, sort_keys=True)
    print("escudos OK", len(out), os.path.getsize(OUT) // 1024, "KB")
    crest_tones(out)
    # colores dominantes de los escudos descargados (build_world.py los usa si la fuente no trae colores)
    cpath = os.path.join(HERE, "crest_colors.json")
    colors = json.load(open(cpath)) if os.path.exists(cpath) else {}
    for cid in URLS:
        p = os.path.join(CACHE, f"{cid}.png")
        if URLS[cid].startswith("="):
            colors.pop(cid, None)
            continue
        if cid not in colors and os.path.exists(p):
            try:
                cs = dominant_colors(p)
                if cs:
                    colors[cid] = cs
            except Exception:
                pass
    json.dump(colors, open(cpath, "w"), separators=(",", ":"))
    print("colores de escudo:", len(colors))
    # banderas
    have = {f[:-4] for f in os.listdir(FLAG_DIR) if f.endswith(".svg")}
    miss = [c for c in FLAGS if c not in have and c != "un"]
    for code in miss:
        data = get(f"https://flagcdn.com/{code}.svg")
        if data and data.lstrip().startswith(b"<"):
            open(os.path.join(FLAG_DIR, f"{code}.svg"), "wb").write(data)
        else:
            print("  ! bandera", code)
    print("banderas nuevas:", len(miss))


if __name__ == "__main__":
    main()

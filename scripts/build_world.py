"""Construye los datos del «Mundo» a partir de ESPN (+ fmag para valores de mercado) y de los datos
actuales de LaLiga.

Entradas: scripts/world_raw.json, world_guests.json, world_venues.json, fmag_leagues.json,
          src/data/clubs.json (LaLiga), scripts/uefa_assoc_rows.json (coeficientes UEFA)
Salidas : src/data/world/world.json, scripts/crest_urls.json, scripts/flags_needed_world.json
"""
import json, math, os, random, re, sys, unicodedata
import pycountry
from collections import Counter, defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from world_meta import (ASSOC, EN2ASSOC, L as LEAGUES, GUEST_STRENGTH, GUEST_COUNTRY_FIX, GUEST_BIG, SKIP_TEAMS,  # noqa: E402
                        OVR_OVERRIDE_WORLD, nationality, SYNC_LEAGUES, SYNC_ALIAS, SYNC_GUEST_COUNTRIES,
                        SYNC_FRESH, SYNC_VENUE_FIX)
from build_data import (age_factor, estimate_ovr, potential, SECONDARY, OVR_OVERRIDE)  # noqa: E402

random.seed(2026)
RAW = json.load(open(os.path.join(HERE, "world_raw.json")))
GUESTS = json.load(open(os.path.join(HERE, "world_guests.json")))
VENUES = json.load(open(os.path.join(HERE, "world_venues.json")))
FMAG = json.load(open(os.path.join(HERE, "fmag_leagues.json")))
LALIGA = json.load(open(os.path.join(ROOT, "src", "data", "clubs.json")))
COEF_ROWS = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "uefa_assoc_rows.json"))) if os.path.exists(os.path.join(os.path.dirname(os.path.abspath(__file__)), "uefa_assoc_rows.json")) else None
OUT_DIR = os.path.join(ROOT, "src", "data", "world")
os.makedirs(OUT_DIR, exist_ok=True)

ESPN_CLUB_OFFSET = 100_000
ESPN_PLAYER_OFFSET = 50_000_000
TODAY_YEAR = 2026
MAX_SQUAD = 28


def norm(s):
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9 ]", " ", s).split()


def name_key(s):
    return " ".join(norm(s))


def sim_names(a, b):
    """Similitud sencilla entre nombres de jugador/club."""
    A, B = norm(a), norm(b)
    if not A or not B:
        return 0
    if A == B:
        return 1.0
    sa, sb = set(A), set(B)
    inter = len(sa & sb)
    if inter == 0:
        return 0
    score = inter / max(len(sa), len(sb))
    if A[-1] == B[-1]:
        score += 0.3
    return min(0.99, score)


def lin(v, a, b, c, d):
    if b == a:
        return (c + d) / 2
    t = (v - a) / (b - a)
    return c + (d - c) * max(0.0, min(1.0, t))


def round_money(v):
    if v >= 10e6:
        return int(round(v / 1e6) * 1e6)
    if v >= 1e6:
        return int(round(v / 1e5) * 1e5)
    if v >= 100e3:
        return int(round(v / 1e4) * 1e4)
    return int(max(10e3, round(v / 5e3) * 5e3))


def value_from_ovr(ovr, age, pos):
    gk = 0.6 if pos == "PO" else 1.0
    v = math.exp((ovr - 68) * 0.235) * age_factor(age) * gk * 1e6
    return round_money(max(25_000, v))


PROFILES = {"PO": dict(ATA=20, TEC=45, TAC=70, DEF=60, CRE=35), "CT": dict(ATA=35, TEC=50, TAC=68, DEF=80, CRE=40),
            "LI": dict(ATA=55, TEC=62, TAC=64, DEF=70, CRE=55), "LD": dict(ATA=55, TEC=62, TAC=64, DEF=70, CRE=55),
            "MCD": dict(ATA=45, TEC=66, TAC=75, DEF=72, CRE=58), "MC": dict(ATA=58, TEC=72, TAC=70, DEF=58, CRE=70),
            "MI": dict(ATA=62, TEC=72, TAC=64, DEF=50, CRE=70), "MD": dict(ATA=62, TEC=72, TAC=64, DEF=50, CRE=70),
            "MP": dict(ATA=70, TEC=80, TAC=62, DEF=40, CRE=80), "EI": dict(ATA=75, TEC=78, TAC=55, DEF=35, CRE=72),
            "ED": dict(ATA=75, TEC=78, TAC=55, DEF=35, CRE=72), "DC": dict(ATA=82, TEC=68, TAC=58, DEF=30, CRE=58),
            "SD": dict(ATA=78, TEC=74, TAC=58, DEF=32, CRE=70)}


def attrs_for(pos, ovr):
    base = PROFILES[pos]
    top = sorted(base.values(), reverse=True)[:3]
    shift = ovr - sum(top) / 3
    return [int(max(15, min(97, round(base[k] + shift + random.uniform(-3, 3))))) for k in ("ATA", "TEC", "TAC", "DEF", "CRE")]


TR_POS = {"Kaleci": "PO", "Stoper": "CT", "Sol Bek": "LI", "Sağ Bek": "LD", "Ön Libero": "MCD", "Merkez Orta Saha": "MC",
          "On Numara": "MP", "Sol Kanat": "EI", "Sağ Kanat": "ED", "Santrafor": "DC", "Forvet Arkası": "SD",
          "Sol Orta Saha": "MI", "Sağ Orta Saha": "MD"}


def assign_positions(players):
    """ESPN solo da G/D/M/F: reparte posiciones concretas con el dorsal y equilibrio de plantilla."""
    by = defaultdict(list)
    for p in players:
        by[p["_g"]].append(p)
    for p in by["G"]:
        p["pos"] = "PO"
    # Defensas
    ds = by["D"]
    for p in ds:
        n = p["num"] or 0
        p["pos"] = "LD" if n in (2, 12, 22, 32, 17, 27) else "LI" if n in (3, 13, 23, 33, 26) else "CT"
    for side in ("LD", "LI"):
        if ds and not any(p["pos"] == side for p in ds):
            cands = [p for p in ds if p["pos"] == "CT"]
            if len(cands) > 2:
                random.choice(cands)["pos"] = side
    if ds and sum(p["pos"] == "CT" for p in ds) < 2:
        for p in ds:
            if p["pos"] != "CT" and sum(q["pos"] == p["pos"] for q in ds) > 1:
                p["pos"] = "CT"
                break
    # Medios
    for p in by["M"]:
        n = p["num"] or 0
        p["pos"] = ("MCD" if n in (4, 5, 6, 15, 16, 24) else "MP" if n in (10, 20) else "MD" if n in (7, 17)
                    else "MI" if n in (11, 21) else "MC")
    ms = by["M"]
    if ms and not any(p["pos"] == "MCD" for p in ms):
        c = [p for p in ms if p["pos"] == "MC"]
        if c:
            random.choice(c)["pos"] = "MCD"
    # Delanteros
    fs = by["F"]
    for p in fs:
        n = p["num"] or 0
        p["pos"] = "DC" if n in (9, 19, 29, 99) else "ED" if n in (7, 17, 77) else "EI" if n in (11, 21, 70) else "SD" if n == 10 else None
    rest = [p for p in fs if not p["pos"]]
    cycle = ["DC", "ED", "EI", "DC", "SD"]
    for i, p in enumerate(rest):
        p["pos"] = cycle[i % len(cycle)]
    if fs and not any(p["pos"] == "DC" for p in fs):
        fs[0]["pos"] = "DC"
    for p in players:
        if p.get("pos") not in PROFILES:
            p["pos"] = "MC"


def player_age(p):
    if p.get("age"):
        return int(p["age"])
    if p.get("dob"):
        return TODAY_YEAR - int(p["dob"][:4])
    return 25


def nat_of(p, country):
    n = nationality(p.get("nat"))
    if n:
        return n
    a = ASSOC.get(country)
    return (a[0], a[1]) if a else ("Desconocida", "un")


def short_from(p):
    s = p.get("short") or p.get("name") or "?"
    name = p.get("name") or s
    parts = name.split()
    if len(parts) == 1:
        return name
    # «W. Szczesny» → «Szczesny»
    m = re.match(r"^[A-ZÁÉÍÓÚÑ]\.\s+(.+)$", s)
    if m:
        return m.group(1)
    return s


# ───────────── Carga de clubes de liga ─────────────
countries_used = set()
clubs = {}        # id -> club dict
players_out = []  # listas compactas
crest_urls = {}   # id -> url
league_out = []
espn2club = {}

lal_by_name = {c["name"]: c for c in LALIGA}


def club_kit(t):
    prim = "#" + (t.get("color") or "334155").lower()
    sec = "#" + (t.get("alt") or "ffffff").lower()
    if prim == sec:
        sec = "#ffffff" if prim != "#ffffff" else "#111111"
    return {"pattern": "solid", "primary": prim, "secondary": sec, "number": "#ffffff" if lum(prim) < 0.55 else "#111111"}


def lum(h):
    h = h.lstrip("#")
    if len(h) != 6:
        return 0.5
    r, g, b = (int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))
    return 0.299 * r + 0.587 * g + 0.114 * b


def strength_scores(lg, teams, big, table):
    """Puntuación 0..1 de cada club dentro de su liga (clasificación actual + prestigio)."""
    ppg = {}
    for row in table:
        if row.get("pj") and row["pj"] >= 4 and row.get("pts") is not None:
            ppg[row["team"]] = row["pts"] / row["pj"] + 0.004 * ((row.get("gf") or 0) - (row.get("ga") or 0))
    vals = [v for v in ppg.values()]
    lo, hi = (min(vals), max(vals)) if vals else (0, 1)
    out = {}
    for t in teams:
        prior = 0.3
        for k, w in (big or {}).items():
            if k.lower() in (t["name"] or "").lower():
                prior = max(prior, w)
        if t["id"] in ppg and hi > lo:
            p = (ppg[t["id"]] - lo) / (hi - lo)
            s = 0.6 * p + 0.4 * prior if big else 0.85 * p + 0.15 * prior
        else:
            s = prior * 0.8 + 0.1
        out[t["id"]] = s
    # normalizar a 0..1
    vs = list(out.values())
    a, b = min(vs), max(vs)
    return {k: (v - a) / (b - a) if b > a else 0.5 for k, v in out.items()}


def pick_squad(roster):
    """Recorta plantillas enormes (Brasil, Argentina…) a MAX_SQUAD priorizando jugadores con minutos."""
    def imp(p):
        st = p.get("st") or {}
        apps = st.get("apps", 0)
        subs = st.get("subs", 0)
        return (apps - subs) + 0.35 * subs
    rs = [p for p in roster if p.get("name")]
    if len(rs) <= MAX_SQUAD:
        return rs
    by_g = defaultdict(list)
    for p in rs:
        by_g[p.get("pos") or "M"].append(p)
    keep = []
    quota = {"G": 3, "D": 9, "M": 9, "F": 7}
    for g, q in quota.items():
        lst = sorted(by_g.get(g, []), key=lambda p: (-imp(p), abs(player_age(p) - 26)))
        keep += lst[:q]
    rest = [p for p in rs if p not in keep]
    rest.sort(key=lambda p: (-imp(p), abs(player_age(p) - 25)))
    keep += rest[:max(0, MAX_SQUAD - len(keep))]
    return keep[:MAX_SQUAD]


def rate_espn_squad(roster, S, country, league_id=None):
    """Asigna medias a una plantilla ESPN según la fuerza del club S (media del once)."""
    def imp(p):
        st = p.get("st") or {}
        apps, subs = st.get("apps", 0), st.get("subs", 0)
        return (apps - subs) + 0.35 * subs
    ps = list(roster)
    has_stats = any(imp(p) > 0 for p in ps)
    if has_stats:
        ps.sort(key=lambda p: -imp(p) - random.random() * 0.01)
    else:
        ps.sort(key=lambda p: abs(player_age(p) - 27) + random.random() * 6)
    # asegurar un portero titular entre los 11 primeros
    gks = [p for p in ps if p["_g"] == "G"]
    if gks and gks[0] not in ps[:11]:
        ps.remove(gks[0])
        ps.insert(5, gks[0])
    out = []
    for i, p in enumerate(ps):
        age = player_age(p)
        if i < 11:
            off = 2.4 - 0.45 * i
        elif i < 18:
            off = -2.6 - 0.35 * (i - 11)
        else:
            off = -5.2 - 0.3 * (i - 18)
        off = max(off, -11)
        if age <= 18:
            off -= 3
        elif age <= 20:
            off -= 1.5
        elif age <= 22:
            off -= 0.5
        elif age >= 35:
            off -= 1.5
        elif age >= 33:
            off -= 0.5
        ovr = S + off + random.gauss(0, 1.4)
        p["ovr"] = int(round(max(40, min(90, ovr))))
        out.append(p)
    return out


def make_player(p, club_id, country, league_wage, fm=None):
    age = player_age(p)
    pos = p["pos"]
    ovr = p["ovr"]
    nat, flag = nat_of(p, country)
    if fm and fm.get("value"):
        value = round_money(fm["value"])
    else:
        value = value_from_ovr(ovr, age, pos)
    wf, wmin = league_wage
    wage = max(wmin, value * 0.12 * wf, wmin * math.exp((ovr - 60) * 0.06))
    if age <= 21:
        wage *= 0.6
    wage = round_money(wage)
    pot = potential(ovr, age)
    n = p.get("num")
    try:
        num = int(n) if n not in (None, "") else None
    except ValueError:
        num = None
    dob = p.get("dob") or f"{TODAY_YEAR - age}-01-01"
    h = p.get("h")
    height = int(round(h * 2.54)) if h else None
    foot = "Izquierdo" if random.random() < 0.24 else ("Ambidiestro" if random.random() < 0.03 else "Derecho")
    contract = TODAY_YEAR + 1 + min(4, max(0, int(random.triangular(0, 4, 1.5 if age > 29 else 2.5))))
    pid = p.get("_pid") or (ESPN_PLAYER_OFFSET + int(p["id"]))
    countries_used.add(flag)
    return [pid, p["name"], short_from(p), pos, nat, flag, dob, num, height, foot, value, wage, contract, ovr,
            pot[0], pot[1], club_id] + attrs_for(pos, ovr)


PLAYER_FIELDS = ["id", "name", "short", "pos", "nat", "flag", "birth", "num", "height", "foot", "value", "wage",
                 "contract", "ovr", "potLo", "potHi", "club", "ATA", "TEC", "TAC", "DEF", "CRE"]


FMAG_ALIAS = {"Bayern Munich": "FC Bayern Münih", "Mainz": "1.FSV Mainz 05", "Internazionale": "Inter Milan",
              "Brest": "Stade Brest 29", "Marseille": "Olympique Marsilya", "Strasbourg": "RC Strasbourg Alsace",
              "Estoril": "GD Estoril Praia", "Estrela": "CF Estrela Amadora", "Vitória de Guimaraes": "Vitória SC",
              "Erzurum BB": "Erzurumspor FK", "Kasimpasa": "Kasımpaşa"}


def fmag_match(fm_clubs, espn_name, roster=None):
    """Empareja club ESPN ↔ club fmag por solapamiento de jugadores (más fiable que el nombre)."""
    if roster:
        keys = {name_key(p["name"]) for p in roster}
        last = {norm(p["name"])[-1] for p in roster if norm(p["name"])}
        best, score = None, 0
        for c in fm_clubs:
            ov = sum(1 for fp in c["players"] if name_key(fp["name"]) in keys)
            ov += 0.5 * sum(1 for fp in c["players"] if name_key(fp["name"]) not in keys and norm(fp["name"]) and norm(fp["name"])[-1] in last)
            if ov > score:
                best, score = c, ov
        if score >= 5:
            return best
    if espn_name in FMAG_ALIAS:
        for c in fm_clubs:
            if c["name"] == FMAG_ALIAS[espn_name]:
                return c
    return None


def rep_from_strength(S):
    return 5 if S >= 83 else 4 if S >= 77 else 3 if S >= 71 else 2 if S >= 64 else 1


def club_finance(club, plist, lg, score):
    value = sum(p[10] for p in plist)
    wages = sum(p[11] for p in plist)
    club["squadValue"] = value
    club["wageBill"] = wages
    club["wageBudget"] = int(round((wages + max(lg["wage"][1] * 3, wages * 0.15)) / 1e4) * 1e4)
    club["budget"] = round_money(max(lg["wage"][1] * 2, value * (0.05 + 0.1 * score) * (1.2 if lg["tier"] == 1 else 0.8)))


def finalize_squad_meta(plist):
    """Dorsales únicos y nombres cortos sin repetir dentro de la plantilla."""
    used = set()
    for p in plist:
        if p[7] in used or p[7] is None or p[7] > 99:
            p[7] = None
        if p[7]:
            used.add(p[7])
    for p in plist:
        if not p[7]:
            n = 13 if p[3] == "PO" else 26
            while n in used:
                n += 1
            p[7] = n
            used.add(n)
    sc = Counter(p[2] for p in plist)
    for p in plist:
        if sc[p[2]] > 1 and " " in p[1]:
            p[2] = p[1].split()[0][0] + ". " + p[2]


leagues_by_id = {l["id"]: l for l in LEAGUES}
FMR_PATH = os.path.join(HERE, "fotmob_raw.json")
FMR = json.load(open(FMR_PATH)) if os.path.exists(FMR_PATH) else {"leagues": {}, "teams": {}, "lineups": {}}
FM_CREST = "https://images.fotmob.com/image_resources/logo/teamlogo/{}.png"

# ───────────── Ligas de ESPN con la composición desfasada (SYNC_LEAGUES) ─────────────
# ESPN conserva en estas ligas la lista de la temporada pasada. La composición real 2026/27 sale de la tabla de FotMob:
# cada fila se empareja con un equipo de ESPN (de esa liga, de otra liga sincronizada del mismo país —ascensos y
# descensos entre ellas— o un invitado) que conserva id y plantilla; las filas sin pareja se construyen con FotMob.
_SYNC_STOP = {"fc", "cf", "sc", "ac", "afc", "cd", "fk", "sk", "nk", "club", "football", "the", "de", "cs", "csm", "acs", "sport",
              "sports", "united", "utd", "town", "city", "kf", "as", "us", "fcv", "bk", "if", "sv", "ofk", "1", "a", "al"}


def _sync_toks(s):
    s = (s or "").replace("ș", "s").replace("ț", "t").replace("ş", "s").replace("ţ", "t")
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    t = re.sub(r"[^a-z0-9 ]+", " ", s).split()
    return [x for x in t if x not in _SYNC_STOP] or t


def sync_sim(a, b):
    """Parecido entre dos nombres de club (tokens sin palabras genéricas, prefijos y nombre pegado)."""
    ta, tb = _sync_toks(a), _sync_toks(b)
    if not ta or not tb:
        return 0.0
    sa, sb = set(ta), set(tb)
    pref = sum(1 for x in sa for y in sb if x != y and len(x) >= 4 and len(y) >= 4 and (x.startswith(y) or y.startswith(x)))
    score = (len(sa & sb) + 0.8 * pref) / max(1, min(len(sa), len(sb)))
    na, nb = "".join(ta), "".join(tb)
    if na == nb:
        score = max(score, 1.2)
    elif len(na) >= 5 and len(nb) >= 5 and (na in nb or nb in na):
        score = max(score, 0.9)
    return score


def sync_city(c, name=""):
    """Ciudad legible a partir de la de FotMob (bilingüe y recortada: «Hwlffordd / Haverfordwest, Pembr» → «Haverfordwest»)."""
    if not c:
        return None
    c = re.sub(r"\s*\(.*?\)", "", c.split(",")[0]).strip()
    if " / " in c:
        parts = [x.strip() for x in c.split(" / ") if x.strip()]
        hit = [x for x in parts if x.lower() in (name or "").lower()]
        c = hit[0] if hit else sorted(parts, key=lambda x: x.startswith("Y "))[0]   # «Y Fflint / Flint» → «Flint»
    return c or None


SYNC_ROWS = {}
for _lid in SYNC_LEAGUES:
    _lr = FMR["leagues"].get(_lid)
    if _lr:
        # tablas de la liga (con Apertura/Clausura y cuadrangulares, FotMob da varias): la más grande primero, sin repetir equipos
        _seen = set()
        SYNC_ROWS[_lid] = [r for g in sorted(_lr["groups"], key=lambda g: -len(g["rows"])) for r in g["rows"]
                           if not (r["id"] in _seen or _seen.add(r["id"]))]
    else:
        print("!! sin tabla FotMob para sincronizar", _lid, "(python3 fetch_fotmob.py leagues|teams|pack-add", _lid + ")")
SYNC_PENDING = {}   # liga → (lg_out, [(fila FotMob, puntuación)]) — se construyen tras definir el constructor de FotMob


def sync_teams(lg, rows):
    """Equipos de ESPN que siguen en la liga (emparejados con su fila de FotMob) y filas que no tienen equipo de ESPN."""
    pool = {}
    for l2 in LEAGUES:
        if l2["country"] != lg["country"] or (l2["id"] != lg["id"] and l2["id"] not in SYNC_ROWS):
            continue
        for t in (RAW.get(l2["slug"]) or {}).get("teams", []):
            if t.get("players") and (str(t["id"]) not in pool or l2["id"] == lg["id"]):
                pool[str(t["id"])] = t
    for tid, t in GUESTS["teams"].items():
        en = GUEST_COUNTRY_FIX.get(t["name"]) or t.get("country")
        # invitados del mismo país (equipo que ESPN no tenía en la liga, p. ej. UCV en Venezuela) o de SYNC_GUEST_COUNTRIES
        if t.get("players") and str(tid) not in pool and EN2ASSOC.get(en) in (lg["country"],) + tuple(SYNC_GUEST_COUNTRIES.get(lg["id"], ())):
            pool[str(tid)] = dict(t, id=tid)
    pairs = []
    for r in rows:
        for t in pool.values():
            if SYNC_ALIAS.get(t["name"]) == r["name"]:
                sc = 2.0
            else:
                sc = max(sync_sim(t["name"], r["name"]), sync_sim(t["name"], r.get("short") or ""),
                         sync_sim(t.get("short") or "", r["name"]))
            if sc >= 0.75:
                pairs.append((sc, r["id"], str(t["id"])))
    pairs.sort(key=lambda x: -x[0])
    used_r, used_t, match = set(), set(), {}
    for sc, rid, tid in pairs:
        if rid in used_r or tid in used_t:
            continue
        used_r.add(rid)
        used_t.add(tid)
        match[rid] = tid
    teams, pending, table = [], [], []
    fresh = lg["id"] in SYNC_FRESH
    for r in rows:
        tid = match.get(r["id"])
        key = tid if tid and not fresh else ("fm", r["id"])
        table.append({"team": key, "pj": r["pj"], "pts": r["pts"], "gf": r["gf"], "ga": r["gc"]})
        if tid and fresh:
            # sigue en la liga con su id de ESPN, pero la plantilla se construye con FotMob/Wikipedia (fm_club)
            espn2club[pool[tid]["id"]] = ESPN_CLUB_OFFSET + int(tid)
            pending.append(dict(r, _cid=ESPN_CLUB_OFFSET + int(tid), _espn=pool[tid]["name"], _espn_id=pool[tid]["id"]))
        elif tid:
            t = dict(pool[tid])
            t["_fm_row"] = r["id"]
            teams.append(t)
        else:
            pending.append(r)
    gone = [t["name"] for t in RAW.get(lg["slug"], {}).get("teams", []) if str(t["id"]) not in used_t]
    kept = [r["_espn"] for r in pending if r.get("_cid")]
    print(f"  {lg['id']} sincronizada con FotMob: siguen {len(teams) + len(kept)}" + (f" (plantilla nueva: {kept})" if kept else "")
          + f", nuevos {[r['name'] for r in pending if not r.get('_cid')]}, fuera {gone}")
    return teams, pending, table


for lg in LEAGUES:
    raw = RAW.get(lg["slug"])
    countries_used.add(ASSOC[lg["country"]][1])
    if lg.get("existing"):
        # LaLiga: datos ya construidos (fmag + Wikipedia)
        ids = []
        espn_teams = raw["teams"] if raw else []
        for c in LALIGA:
            cl = {k: v for k, v in c.items() if k != "players"}
            cl.update(league=lg["id"], country="ESP", conf="UEFA")
            clubs[cl["id"]] = cl
            ids.append(cl["id"])
            best = max(espn_teams, key=lambda t: sim_names(t["name"], c["name"]) + sim_names(t["name"], c.get("short", "")) * 0.5, default=None)
            if best:
                espn2club[best["id"]] = cl["id"]
            for p in c["players"]:
                a = p.get("attrs") or {}
                players_out.append([p["id"], p["name"], p["short"], p["pos"], p["nat"], p["flag"], p["birth"], p["num"],
                                    p.get("height"), p.get("foot"), p["value"], p["wage"], p["contract"], p["ovr"],
                                    p["pot"][0], p["pot"][1], cl["id"], a.get("ATA", 60), a.get("TEC", 60), a.get("TAC", 60),
                                    a.get("DEF", 60), a.get("CRE", 60)])
                countries_used.add(p["flag"])
                if p.get("flag2"):
                    countries_used.add(p["flag2"])
        lg_out = {k: v for k, v in lg.items() if k not in ("slug", "existing", "big", "strength", "fmag")}
        lg_out["teams"] = ids
        league_out.append(lg_out)
        continue
    if lg.get("fotmob"):
        continue
    if not raw:
        print("!! sin datos", lg["id"])
        continue
    sync_pend = None
    if lg["id"] in SYNC_ROWS:
        teams, sync_pend, sync_table = sync_teams(lg, SYNC_ROWS[lg["id"]])
        scores = strength_scores(lg, teams + [{"id": ("fm", r["id"]), "name": r["name"]} for r in sync_pend], lg.get("big"), sync_table)
    else:
        table_ids = {r["team"] for r in raw["table"]}
        with_players = [t for t in raw["teams"] if t["players"]]
        if len(table_ids) < 0.75 * len(with_players):
            table_ids = set()
        teams = [t for t in with_players if (not table_ids or t["id"] in table_ids)]
        if len(teams) < 6:
            print("!! pocos equipos", lg["id"], len(teams))
            continue
        scores = strength_scores(lg, teams, lg.get("big"), raw["table"])
    fm_clubs = FMAG.get(lg["slug"]) if lg.get("fmag") else None
    ids = []
    conf_of = {}
    for r in raw["table"]:
        if r.get("group"):
            conf_of[r["team"]] = r["group"]
    for t in teams:
        cid = ESPN_CLUB_OFFSET + int(t["id"])
        espn2club[t["id"]] = cid
        roster = pick_squad(t["players"])
        for p in roster:
            p["_g"] = p.get("pos") if p.get("pos") in ("G", "D", "M", "F") else "M"
            p["num"] = int(p["num"]) if str(p.get("num") or "").isdigit() else None
        assign_positions(roster)
        score = scores[t["id"]]
        fm = fmag_match(fm_clubs, t["name"], roster) if fm_clubs else None
        if fm_clubs and not fm:
            print("   sin fmag:", lg["id"], t["name"])
        fm_by = {}
        if fm:
            for fp in fm["players"]:
                fm_by[name_key(fp["name"])] = fp
        if fm:
            # medias desde el valor de mercado (como LaLiga); el resto, relativo a la media del club
            rated, unrated = [], []
            for p in roster:
                fp = fm_by.get(name_key(p["name"]))
                if not fp:
                    cands = [(sim_names(fp2["name"], p["name"]), fp2) for fp2 in fm["players"]]
                    cands.sort(key=lambda x: -x[0])
                    if cands and cands[0][0] >= 0.75:
                        fp = cands[0][1]
                if fp:
                    p["_fm"] = fp
                    if fp.get("pos") in TR_POS:
                        p["pos"] = TR_POS[fp["pos"]]
                    est = estimate_ovr(fp["value"] or 500_000, fp.get("age") or player_age(p), p["pos"])
                    ov = OVR_OVERRIDE_WORLD.get(p["name"]) or OVR_OVERRIDE.get(p["name"])
                    if ov is None or abs(ov - est) > 9:
                        ov = max(55, min(90, est))
                    p["ovr"] = int(round(ov))
                    rated.append(p)
                else:
                    unrated.append(p)
            top = sorted([p["ovr"] for p in rated], reverse=True)[:11]
            S = sum(top) / len(top) if top else 72
            for p in unrated:
                age = player_age(p)
                p["ovr"] = int(round(S - 6 - (3 if age <= 20 else 0) + random.gauss(0, 2)))
            # medias del once para objetivos y reputación
            ps = rated + unrated
        else:
            top, bottom = lg.get("strength") or ((82, 72) if lg["id"] in ("GER1", "ITA1", "FRA1", "ENG1") else (77, 66))
            S = bottom + (top - bottom) * (score ** 0.9)
            ps = rate_espn_squad(roster, S, lg["country"], lg["id"])
            for p in ps:
                ov = OVR_OVERRIDE_WORLD.get(p["name"])
                if ov and player_age(p) >= 29 and ov - p["ovr"] <= 14:
                    p["ovr"] = ov
        if fm:
            floor = {"ENG1": 76, "GER1": 72, "ITA1": 72, "FRA1": 71, "POR1": 67, "NED1": 67, "TUR1": 68}.get(lg["id"], 0)
            xi0 = sorted([p["ovr"] for p in ps], reverse=True)[:11]
            S0 = sum(xi0) / max(1, len(xi0))
            if S0 < floor:
                bump = (floor - S0) * 0.85
                for p in ps:
                    p["ovr"] = int(round(min(90, p["ovr"] + bump)))
        plist = [make_player(p, cid, lg["country"], lg["wage"], p.get("_fm")) for p in ps]
        finalize_squad_meta(plist)
        xi = sorted([p[13] for p in plist], reverse=True)[:11]
        S_real = sum(xi) / len(xi)
        v = VENUES.get(t["id"]) or {}
        city, stadium = v.get("city") or t.get("loc"), v.get("venue")
        if t.get("_fm_row"):
            # ligas sincronizadas: lo que ESPN no tenga (p. ej. invitados, con el nombre del club como ciudad) sale de FotMob
            fmt = FMR["teams"].get(str(t["_fm_row"])) or {}
            if not city or city == t["name"]:
                city = sync_city(fmt.get("city"), t["name"]) or city
            stadium = stadium or fmt.get("venue")
        cap = int(lg["cap"] * (0.45 + 1.1 * score) * random.uniform(0.85, 1.15))
        club = {
            "id": cid, "name": t["name"], "short": t.get("short") or t["name"], "abbr": t.get("abbr"),
            "full": t["name"], "city": city, "stadium": stadium,
            "capacity": int(round(cap / 100) * 100), "kit": club_kit(t), "rep": rep_from_strength(S_real),
            "ticket": lg["ticket"], "fans": int(cap * 1.4), "league": lg["id"], "country": lg["country"],
            "conf": ASSOC[lg["country"]][2], "strength": round(S_real, 1),
        }
        if lg.get("stages") and lg["stages"][0].get("groups") == "conf":
            g = conf_of.get(t["id"], "")
            club["group"] = "Este" if "East" in g else "Oeste" if "West" in g else None
        club_finance(club, plist, lg, score)
        clubs[cid] = club
        crest_urls[cid] = t.get("logo") or (FM_CREST.format(t["_fm_row"]) if t.get("_fm_row") else None)
        players_out.extend(plist)
        ids.append(cid)
    # Conferencias / zonas
    if lg.get("stages") and lg["stages"][0].get("groups") == "conf":
        miss = [c for c in ids if not clubs[c].get("group")]
        for i, c in enumerate(miss):
            clubs[c]["group"] = "Este" if i % 2 == 0 else "Oeste"
    lg_out = {k: v for k, v in lg.items() if k not in ("slug", "big", "strength", "fmag")}
    lg_out["teams"] = ids
    league_out.append(lg_out)
    if sync_pend:
        SYNC_PENDING[lg["id"]] = (lg_out, [(r, scores[("fm", r["id"])]) for r in sync_pend])
    if ids:
        print(f"{lg['id']:5} {len(ids):3} clubes  media once {min(clubs[c]['strength'] for c in ids):.1f}-{max(clubs[c]['strength'] for c in ids):.1f}")

# ───────────── Ligas FotMob (categorías inferiores y países sin datos de ESPN) ─────────────
# (FMR se carga antes del bucle de ESPN: lo usan también las ligas con composición sincronizada)
# colores dominantes de los escudos (los calcula fetch_world_assets.py) para los clubes sin colores en su fuente
CREST_COLORS = json.load(open(os.path.join(HERE, "crest_colors.json"))) if os.path.exists(os.path.join(HERE, "crest_colors.json")) else {}
WIKI_PATH = os.path.join(HERE, "wiki_squads.json")
WIKI_SQ = json.load(open(WIKI_PATH)) if os.path.exists(WIKI_PATH) else {}
FOTMOB_CLUB_OFFSET = 3_000_000
FOTMOB_PLAYER_OFFSET = 100_000_000
EXTRA_PLAYER_OFFSET = 110_000_000
_extra_seq = [0]

# ───────────── Fuentes externas con el formato de FotMob ─────────────
# futbolme (Tercera Federación) y Flashscore + foot-national (Serie D, National 1). Sus equipos reciben ids «tipo FotMob»
# a partir de EXT_TEAM_OFFSET (club = 3.000.000 + id) y sus plantillas entran por la vía de Wikipedia (sin posición exacta).
EXT_TEAM_OFFSET = 9_000_000
_COLOR_ES = [("blanquiazul", "#1f4e9e", "#ffffff"), ("albiazul", "#1f4e9e", "#ffffff"), ("rojiblanc", "#d62828", "#ffffff"),
             ("albirroj", "#d62828", "#ffffff"), ("verdiblanc", "#1e8a3c", "#ffffff"), ("blanquiverde", "#1e8a3c", "#ffffff"),
             ("albiverde", "#1e8a3c", "#ffffff"), ("azulgrana", "#1f4e9e", "#7a1f2b"), ("rojinegr", "#d62828", "#111111"),
             ("albinegr", "#111111", "#ffffff"), ("blanquinegr", "#111111", "#ffffff"), ("aurinegr", "#f2c400", "#111111"),
             ("rojillo", "#c8102e", "#1f4e9e"), ("granate", "#7a1f2b", None), ("celeste", "#5fa8e0", None), ("azul", "#1f4e9e", None),
             ("roj", "#d62828", None), ("verde", "#1e8a3c", None), ("amarill", "#f2c400", None), ("naranja", "#f07f13", None),
             ("morad", "#5b2a86", None), ("violeta", "#5b2a86", None), ("negr", "#111111", None), ("gris", "#7d7d7d", None),
             ("rosa", "#e78fb3", None), ("blanc", "#ffffff", None)]


def kit_color_es(desc):
    """Color principal de la camiseta a partir de la descripción de futbolme («Camiseta blanquiazul a rayas…»)."""
    d = (desc or "").lower()
    m = re.search(r"camiseta([^,.;]*)", d)
    d = m.group(1) if m else d
    hits = []
    for k, c1, c2 in _COLOR_ES:
        i = d.find(k)
        if i >= 0:
            hits.append((i, c1, c2))
            d = d[:i] + " " * len(k) + d[i + len(k):]
    if not hits:
        return None, None
    hits.sort()
    c1 = hits[0][1]
    c2 = hits[0][2] or (hits[1][1] if len(hits) > 1 else None)
    if c1 == "#ffffff" and c2:
        c1, c2 = c2, c1
    return c1, c2


_DEM = {"porteros": "GK", "portero": "GK", "defensas": "DF", "defensa": "DF", "centrocampistas": "MF", "medios": "MF",
        "centrocampista": "MF", "delanteros": "FW", "delantero": "FW"}


def heur_positions(players):
    """Demarcación de futbolme o, si no la hay, reparto plausible: los goleadores arriba y los porteros entre los que no marcan."""
    out = [dict(p) for p in players]
    for p in out:
        p["pos"] = _DEM.get((p.get("dem") or "").lower())
    free = [p for p in out if not p["pos"]]
    if not free:
        return out
    rnd = random.Random(sum(ord(ch) for p in out for ch in p["name"]))
    free.sort(key=lambda p: (-(p.get("goals") or 0), rnd.random()))
    n = len(out)
    need = {"GK": max(2, round(n / 9)) - sum(1 for p in out if p["pos"] == "GK"),
            "FW": max(3, round(n * 0.2)) - sum(1 for p in out if p["pos"] == "FW")}
    for p in free[:max(0, need["FW"])]:
        p["pos"] = "FW"
    zero = [p for p in free if not p["pos"] and not p.get("goals")]
    rnd.shuffle(zero)
    for p in zero[:max(0, need["GK"])]:
        p["pos"] = "GK"
    rest = [p for p in free if not p["pos"]]
    rest.sort(key=lambda p: (-(p.get("goals") or 0), rnd.random()))
    nm = round(len(rest) * 0.5)
    for i, p in enumerate(rest):
        p["pos"] = "MF" if i < nm else "DF"
    return out


def _fs_num(fid, used):
    import zlib
    k = zlib.crc32(fid.encode()) % 900_000
    while k in used:
        k = (k + 1) % 900_000
    used.add(k)
    return EXT_TEAM_OFFSET + 100_000 + k


_FB_PATH = os.path.join(HERE, "futbolme_raw.json")
if os.path.exists(_FB_PATH):
    _FB = json.load(open(_FB_PATH))
    # futbolme da el nombre de registro con los dos apellidos: se muestra «Nombre Apellido», como en el resto del juego.
    # Dónde acaba el nombre y empieza el PRIMER apellido se decide con las frecuencias del INE (es_names.py, ine_names.json)
    from es_names import load_model as _load_names, split_name as _split_name
    _NM = _load_names()

    def _shirt_names(pl):
        """[(«Nombre Apellido», nombre en el campo = primer apellido)] — una sola regla para todos, como en LaLiga."""
        out = []
        for x in pl:
            name, sur = _split_name(x["name"], x.get("short"), _NM)
            out.append((name, sur[:1].upper() + sur[1:]))
        return out
    _groups = []
    for gr in _FB["groups"]:
        rows = []
        for r in gr["rows"]:
            tid = EXT_TEAM_OFFSET + int(r["id"])
            rows.append({"id": tid, "name": r["name"], "short": r.get("short") or r["name"], "pj": r["pj"], "g": r["g"], "e": r["e"],
                         "p": r["p"], "gf": r["gf"], "gc": r["gc"], "pts": r["pts"], "pos": r["pos"]})
            t = _FB["teams"].get(str(r["id"])) or {}
            c1, c2 = kit_color_es(t.get("kit"))
            FMR["teams"][str(tid)] = {"id": tid, "name": r["name"], "short": r.get("short") or r["name"], "country": "Spain",
                                      "venue": t.get("stadium"), "city": t.get("city"), "cap": t.get("cap"), "color": c1, "color2": c2,
                                      "squad": [], "crest": r.get("crest")}
            pl = heur_positions(t.get("players") or [])
            if pl:
                WIKI_SQ[str(tid)] = {"src": "futbolme", "players": [{"name": nm, "short": sh, "pos": x["pos"],
                                                                      "num": x.get("num"), "nat": None, "birth": None}
                                                                     for (nm, sh), x in zip(_shirt_names(pl), pl)]}
        _groups.append({"name": f"{gr['name']} · {gr['region']}", "rows": rows})
    FMR["leagues"]["ESP5"] = {"groups": _groups}
_FS_PATH = os.path.join(HERE, "flashscore_raw.json")
if os.path.exists(_FS_PATH):
    _FS = json.load(open(_FS_PATH))
    _used = set()
    _num = {fid: _fs_num(fid, _used) for fid in sorted({r["id"] for L in _FS["leagues"].values() for g in L["groups"] for r in g["rows"]})}
    _CTRY = {"ITA4": "Italy", "FRA4": "France"}
    for lid, L in _FS["leagues"].items():
        _groups = []
        for gr in L["groups"]:
            rows = []
            for r in gr["rows"]:
                tid = _num[r["id"]]
                rows.append({"id": tid, "name": r["name"], "short": r["name"], "pj": r["pj"], "g": r["g"], "e": r["e"], "p": r["p"],
                             "gf": r["gf"], "gc": r["gc"], "pts": r["pts"], "pos": r["pos"]})
                t = _FS["teams"].get(r["id"]) or {}
                FMR["teams"][str(tid)] = {"id": tid, "name": r["name"], "short": r["name"], "country": _CTRY[lid], "venue": None,
                                          "city": None, "cap": None, "color": None, "squad": [], "crest": t.get("logo")}
                # plantillas parciales de foot-national (no para filiales: su ficha es la del primer equipo)
                if t.get("players") and not re.search(r"\s(B|II|2)$", r["name"]):
                    pl = []
                    for x in t["players"]:
                        try:
                            nat = pycountry.countries.get(alpha_2=(x.get("flag") or "").upper()).name if x.get("flag") else None
                        except Exception:
                            nat = None
                        age = x.get("age") if x.get("age") and 16 <= x["age"] <= 42 else None
                        pl.append({"name": x["name"], "pos": {"G": "GK", "D": "DF", "M": "MF", "F": "FW"}.get(x.get("pos"), "MF"),
                                   "num": None, "nat": nat, "age": age, "h": x.get("h")})
                    WIKI_SQ[str(tid)] = {"src": "footnational", "players": pl}
            _groups.append({"name": gr["name"], "rows": rows})
        FMR["leagues"][lid] = {"groups": _groups}
# Segundas divisiones de Gales y Venezuela (fetch_lower.py): ids estables a partir del nombre/clave de la fuente
_LW_PATH = os.path.join(HERE, "lower_raw.json")
if os.path.exists(_LW_PATH):
    import zlib
    _LW = json.load(open(_LW_PATH))
    _taken = {int(k) for k in FMR["teams"] if str(k).isdigit()}

    def _lw_num(key):
        k = zlib.crc32(key.encode()) % 900_000
        while EXT_TEAM_OFFSET + 100_000 + k in _taken:
            k = (k + 1) % 900_000
        _taken.add(EXT_TEAM_OFFSET + 100_000 + k)
        return EXT_TEAM_OFFSET + 100_000 + k
    for lid, Lr in _LW["leagues"].items():
        _groups = []
        for gr in Lr["groups"]:
            rows = []
            for r in gr["rows"]:
                t = _LW["teams"][r["id"]]
                tid = _lw_num(r["id"])
                row = {"id": tid, "name": t["name"], "short": t.get("short") or t["name"], **{k: r[k] for k in ("pj", "g", "e", "p", "gf", "gc", "pts", "pos")}}
                if t.get("espn"):
                    row["_cid"] = ESPN_CLUB_OFFSET + int(t["espn"])  # antiguo club de la Cymru Premier (ESPN): conserva su id
                rows.append(row)
                FMR["teams"][str(tid)] = {"id": tid, "name": t["name"], "short": t.get("short") or t["name"], "country": t["country"],
                                          "venue": t.get("venue") or (f"Campo de {t['city']}" if t.get("city") else None), "city": t.get("city"),
                                          "cap": t.get("cap"), "color": t.get("color"), "color2": t.get("color2"), "squad": [], "crest": t.get("crest")}
                if t.get("players"):
                    WIKI_SQ[str(tid)] = {"src": t.get("src") or "wiki", "players": t["players"]}
            _groups.append({"name": gr["name"], "rows": rows})
        FMR["leagues"][lid] = {"groups": _groups}
# Segundas divisiones nuevas (fetch_second.py: 365scores, Flashscore o Wikipedia), igual que las de Gales y Venezuela
_SC_PATH = os.path.join(HERE, "second_raw.json")
if os.path.exists(_SC_PATH):
    import zlib
    _SC = json.load(open(_SC_PATH))
    _taken = {int(k) for k in FMR["teams"] if str(k).isdigit()}

    def _sc_num(key):
        k = zlib.crc32(("2:" + key).encode()) % 900_000
        while EXT_TEAM_OFFSET + 100_000 + k in _taken:
            k = (k + 1) % 900_000
        _taken.add(EXT_TEAM_OFFSET + 100_000 + k)
        return EXT_TEAM_OFFSET + 100_000 + k
    for lid, Lr in _SC["leagues"].items():
        _groups = []
        for gr in Lr["groups"]:
            rows = []
            for r in gr["rows"]:
                t = _SC["teams"][r["id"]]
                tid = _sc_num(r["id"])
                rows.append({"id": tid, "name": t["name"], "short": t.get("short") or t["name"], **{k: r[k] for k in ("pj", "g", "e", "p", "gf", "gc", "pts", "pos")}})
                FMR["teams"][str(tid)] = {"id": tid, "name": t["name"], "short": t.get("short") or t["name"], "country": t["country"],
                                          "venue": t.get("venue") or (f"Campo de {t['city']}" if t.get("city") else None), "city": t.get("city"),
                                          "cap": t.get("cap"), "color": t.get("color"), "color2": t.get("color2"), "squad": [], "crest": t.get("crest")}
                if t.get("players"):
                    WIKI_SQ[str(tid)] = {"src": t.get("src") or "365scores", "players": t["players"]}
            _groups.append({"name": gr["name"], "rows": rows})
        FMR["leagues"][lid] = {"groups": _groups}
FM_POS = {"GK": "PO", "RB": "LD", "RWB": "LD", "CB": "CT", "LB": "LI", "LWB": "LI", "DM": "MCD", "CDM": "MCD", "CM": "MC",
          "AM": "MP", "CAM": "MP", "RM": "MD", "LM": "MI", "RW": "ED", "LW": "EI", "ST": "DC", "CF": "DC", "SS": "SD"}
G_OF = {"PO": "G", "LD": "D", "CT": "D", "LI": "D", "MCD": "M", "MC": "M", "MP": "M", "MD": "M", "MI": "M",
        "ED": "F", "EI": "F", "DC": "F", "SD": "F"}
CODE2EN = {}
for _c, _a in ASSOC.items():
    if len(_a) > 3 and _a[3]:
        CODE2EN[_c] = _a[3][0]
_ISO3_FIFA = {"DEU": "GER", "NLD": "NED", "PRT": "POR", "CHE": "SUI", "HRV": "CRO", "DNK": "DEN", "GRC": "GRE", "BGR": "BUL",
              "SVN": "SVN", "LVA": "LVA", "MYS": "MAS", "IDN": "IDN", "IRN": "IRN", "ARE": "UAE", "SAU": "KSA", "ZAF": "RSA",
              "DZA": "ALG", "TZA": "TAN", "VNM": "VIE", "CRI": "CRC", "SLV": "SLV", "HND": "HON", "GTM": "GUA", "PRY": "PAR",
              "URY": "URU", "CHL": "CHI", "NGA": "NGA", "MAR": "MAR", "TUN": "TUN", "AGO": "ANG", "COD": "COD"}


def pos_from_desc(desc):
    for tok in (desc or "").split(","):
        tok = tok.strip().upper()
        if tok in FM_POS:
            return FM_POS[tok]
    return None


def pos_from_posid(pid, usual):
    try:
        pid = int(pid)
    except (TypeError, ValueError):
        pid = None
    if pid is not None:
        if pid == 11:
            return "PO"
        if 31 <= pid <= 33 or 51 <= pid <= 52:
            return "LD"
        if 34 <= pid <= 36:
            return "CT"
        if 37 <= pid <= 39 or 58 <= pid <= 59:
            return "LI"
        if 61 <= pid <= 69:
            return "MCD"
        if 71 <= pid <= 72:
            return "MD"
        if 73 <= pid <= 77:
            return "MC"
        if 78 <= pid <= 79:
            return "MI"
        if 81 <= pid <= 83:
            return "ED"
        if 84 <= pid <= 86:
            return "MP"
        if 87 <= pid <= 89:
            return "EI"
        if 100 <= pid <= 110:
            return "DC"
    return {0: "PO", 1: "CT", 2: "MC", 3: "DC"}.get(usual)


def en_from_code(code):
    if not code:
        return None
    code = code.strip().upper()
    code = _ISO3_FIFA.get(code, code)
    if code in CODE2EN:
        return CODE2EN[code]
    if code in NAT_CODE_EXTRA:
        return NAT_CODE_EXTRA[code]
    return code.title() if len(code) > 3 else None


NAT_CODE_EXTRA = {"ENG": "England", "SCO": "Scotland", "WAL": "Wales", "NIR": "Northern Ireland", "KVX": "Kosovo", "KOS": "Kosovo"}


def group_name_es(n):
    n = (n or "").strip()
    m = {"National League North": "Norte", "National League South": "Sur", "North": "Nord", "Northeast": "Nordost",
         "Southwest": "Südwest", "Southern Premier Division Central": "Southern Central", "Southern Premier Division South": "Southern South",
         "Northern Premier Division": "Northern Premier", "Isthmian Premier Division": "Isthmian"}
    if n in m:
        return m[n]
    n = re.sub(r"^\d+\s+", "", n)
    n = re.sub(r"^(Apertura|Clausura)\s*-\s*", "", n)
    n = n.replace("Eastern", "Este").replace("Western", "Oeste").replace("Group ", "Grupo ").replace("Zone ", "Zona ")
    n = n.replace("Federal A Zona", "Federal A · Zona")
    return n


# Reservas de nombre por país para jugadores generados
_name_pool = defaultdict(lambda: ([], []))


def add_to_pool(flag, name):
    parts = (name or "").split()
    if len(parts) >= 2 and all(len(x) > 1 for x in parts[:2]):
        f, l = _name_pool[flag]
        f.append(parts[0])
        l.append(parts[-1])


POS_NEED = [("PO", 2), ("CT", 4), ("LD", 2), ("LI", 2), ("MCD", 2), ("MC", 3), ("MP", 1), ("ED", 2), ("EI", 2), ("DC", 3)]


def gen_players(club_country, existing, n_target, S):
    """Completa plantillas sin datos suficientes con jugadores generados (nombres del país)."""
    flag = ASSOC[club_country][1]
    f, l = _name_pool[flag]
    if len(f) < 25:
        conf = ASSOC[club_country][2]
        f, l = [], []
        for code, a in ASSOC.items():
            if a[2] == conf:
                ff, ll = _name_pool[a[1]]
                f += ff
                l += ll
    if len(f) < 10:
        f, l = ["Alex", "Daniel", "David", "Leo", "Mario", "Samuel", "Adam", "Luka"], ["Novak", "Silva", "Kovač", "Ahmed", "Mensah", "Costa"]
    out = []
    counts = Counter(p["pos"] for p in existing)
    used = set(p["name"] for p in existing)
    while len(existing) + len(out) < n_target:
        need = sorted(POS_NEED, key=lambda x: -(x[1] - counts[x[0]]))[0][0]
        counts[need] += 1
        for _ in range(20):
            nm = f"{random.choice(f)} {random.choice(l)}"
            if nm not in used:
                break
        used.add(nm)
        age = int(random.triangular(18, 33, 23))
        _extra_seq[0] += 1
        out.append({"_pid": EXTRA_PLAYER_OFFSET + _extra_seq[0], "name": nm, "pos": need, "age": age, "dob": f"{TODAY_YEAR - age}-{random.randint(1, 12):02d}-{random.randint(1, 28):02d}",
                    "nat": CODE2EN.get(club_country) or ASSOC[club_country][0], "num": None, "_gen": True,
                    "ovr": int(round(S - 4 - (2 if age <= 20 else 0) + random.gauss(0, 2.2)))})
    return out


for p in players_out:
    add_to_pool(p[5], p[1])
for t in FMR["teams"].values():
    for x in t.get("squad") or []:
        nat = nationality(x.get("cn"))
        if nat:
            add_to_pool(nat[1], x.get("name"))

def fm_club(lg, r, score, top, bottom):
    """Club (y plantilla) a partir de una fila de tabla de FotMob: plantilla FotMob, alineaciones o Wikipedia/futbolme;
    medias por valor de mercado y nivel de la liga/clasificación. Devuelve la id del club."""
    tid = r["id"]
    T = FMR["teams"].get(str(tid)) or {}
    cid = r.get("_cid") or FOTMOB_CLUB_OFFSET + int(tid)   # _cid: club de ESPN que sigue con plantilla nueva (SYNC_FRESH)
    S_tab = bottom + (top - bottom) * (score ** 0.9)
    # fuentes de plantilla
    cand = []
    sq = T.get("squad") or []
    if sq:
        ps = []
        for x in sq:
            pos = pos_from_desc(x.get("pos")) or {"keeper_long": "PO", "defender_long": "CT", "midfielder_long": "MC", "attacker_long": "DC"}.get(x.get("role"), "MC")
            ps.append({"_pid": FOTMOB_PLAYER_OFFSET + int(x["id"]), "name": x["name"], "pos": pos, "num": x.get("num"),
                       "nat": x.get("cn"), "dob": x.get("birth"), "age": x.get("age"), "h": (x["h"] / 2.54) if x.get("h") else None,
                       "value": x.get("value"), "imp": (2 if x.get("rating") else 0) + (x.get("g") or 0) * 0.1})
        cand.append(("fotmob", ps))
    lu = (FMR.get("lineups") or {}).get(str(tid))
    if lu:
        ps = []
        for x in lu["players"]:
            ps.append({"_pid": FOTMOB_PLAYER_OFFSET + int(x["id"]), "name": x["name"], "pos": pos_from_posid(x.get("posId"), x.get("usual")),
                       "num": x.get("num"), "nat": x.get("cn"), "age": x.get("age"),
                       "dob": f"{TODAY_YEAR - int(x['age'])}-{random.randint(1, 12):02d}-{random.randint(1, 28):02d}" if x.get("age") else None,
                       "value": x.get("mv"), "imp": x.get("starts", 0) + 0.35 * x.get("bench", 0)})
        cand.append(("lineups", ps))
    wk = WIKI_SQ.get(str(tid))
    if wk:
        ps = []
        g_pos = []
        for x in wk["players"]:
            _extra_seq[0] += 1
            d = {"_pid": EXTRA_PLAYER_OFFSET + _extra_seq[0], "name": x["name"], "_g": {"GK": "G", "DF": "D", "MF": "M", "FW": "F"}.get(x["pos"], "M"),
                 "num": int(x["num"]) if x.get("num") and str(x["num"]).isdigit() else None, "nat": en_from_code(x.get("nat")) or x.get("nat"),
                 "dob": x.get("birth"), "value": None, "imp": x.get("imp", 0), "contract": x.get("contract")}
            if x.get("short"):
                d["short"] = x["short"]
            if x.get("h"):
                d["h"] = x["h"] * 100 / 2.54
            if not d["dob"] and x.get("age"):
                d["age"] = int(x["age"])
                d["dob"] = f"{TODAY_YEAR - d['age']}-{random.randint(1, 12):02d}-{random.randint(1, 28):02d}"
            if not d["dob"]:
                age = int(random.triangular(18, 34, 25))
                d["age"] = age
                d["dob"] = f"{TODAY_YEAR - age}-{random.randint(1, 12):02d}-{random.randint(1, 28):02d}"
            ps.append(d)
        assign_positions(ps)
        cand.append((wk.get("src", "wiki"), ps))
    src, ps = max(cand, key=lambda c: len(c[1])) if cand else ("none", [])
    # recorte a MAX_SQUAD priorizando los que juegan / más valor
    if len(ps) > MAX_SQUAD:
        ps.sort(key=lambda p: (-(p.get("imp") or 0), -(p.get("value") or 0)))
        gk = [p for p in ps if p["pos"] == "PO"][:3]
        rest = [p for p in ps if p not in gk][:MAX_SQUAD - len(gk)]
        ps = gk + rest
    for p in ps:
        if not p.get("pos") or p["pos"] not in PROFILES:
            p["pos"] = "MC"
        if p.get("num") is not None:
            try:
                p["num"] = int(p["num"])
            except (TypeError, ValueError):
                p["num"] = None
    # medias: valor de mercado (como fmag) + nivel de la liga/clasificación
    valued = [p for p in ps if p.get("value")]
    for p in valued:
        p["_est"] = estimate_ovr(p["value"], player_age(p), p["pos"])
    if len(valued) >= 11:
        S_val = sum(sorted([p["_est"] for p in valued], reverse=True)[:11]) / 11
        S = 0.55 * S_val + 0.45 * S_tab
    else:
        S_val, S = None, S_tab
    unval = [p for p in ps if not p.get("value")]
    unval.sort(key=lambda p: (-(p.get("imp") or 0), abs(player_age(p) - 26) + random.random() * 4))
    for i, p in enumerate(unval):
        age = player_age(p)
        base = (S - 3.5 - 0.3 * i) if valued else (S + (2.4 - 0.45 * i if i < 11 else -2.6 - 0.35 * (i - 11)))
        base -= 3 if age <= 18 else 1.5 if age <= 20 else 0.5 if age <= 22 else 1.5 if age >= 35 else 0
        p["ovr"] = int(round(max(40, min(84, base + random.gauss(0, 1.4)))))
    for p in valued:
        ov = p["_est"] + (S - S_val) * 0.8 if S_val is not None else 0.5 * p["_est"] + 0.5 * (S - 1)
        p["ovr"] = int(round(max(42, min(88, ov + random.gauss(0, 0.8)))))
    if len(ps) < 18:
        ps += gen_players(lg["country"], ps, 20, S)
    plist = []
    for p in ps:
        fm = {"value": p["value"]} if p.get("value") else None
        rec = make_player(p, cid, lg["country"], lg["wage"], fm)
        if p.get("contract") and isinstance(p["contract"], int) and TODAY_YEAR + 1 <= p["contract"] <= TODAY_YEAR + 6:
            rec[12] = p["contract"]
        plist.append(rec)
    finalize_squad_meta(plist)
    xi = sorted([p[13] for p in plist], reverse=True)[:11]
    S_real = sum(xi) / len(xi)
    city, stadium, capr = T.get("city"), T.get("venue"), (T.get("cap") if (T.get("cap") or 0) >= 300 else None)
    if lg["id"] in SYNC_ROWS:
        vf = SYNC_VENUE_FIX.get(int(tid)) or (None, None, None)
        ve = VENUES.get(r["_espn_id"]) or {} if r.get("_espn_id") is not None else {}
        city = sync_city(city, T.get("name") or r["name"]) or vf[1] or ve.get("city")
        stadium = stadium or vf[0] or ve.get("venue")
        capr = capr or vf[2]
    cap = capr or int(lg["cap"] * (0.45 + 1.1 * score) * random.uniform(0.85, 1.15))
    col = T.get("color") if re.match(r"^#[0-9a-fA-F]{6}$", T.get("color") or "") else None
    cc = CREST_COLORS.get(str(cid))
    if not col and cc:
        col = cc[0]
    col = col or "#334155"
    sec = T.get("color2") if re.match(r"^#[0-9a-fA-F]{6}$", T.get("color2") or "") and T.get("color2") != col else None
    if not sec and cc and len(cc) > 1 and cc[1] != col and abs(lum(cc[1]) - lum(col)) > 0.25:
        sec = cc[1]
    sec = sec or ("#ffffff" if lum(col) < 0.55 else "#111111")
    short = T.get("short") or r.get("short") or r["name"]
    club = {
        "id": cid, "name": T.get("name") or r["name"], "short": short, "abbr": re.sub(r"[^A-Z]", "", unicodedata.normalize("NFKD", short.upper()))[:3] or short[:3].upper(),
        "full": T.get("name") or r["name"], "city": city, "stadium": stadium,
        "capacity": int(round(cap / 100) * 100) if cap >= 1000 else int(cap), "kit": {"pattern": "solid", "primary": col, "secondary": sec, "number": sec},
        "rep": rep_from_strength(S_real), "ticket": lg["ticket"], "fans": int(cap * 1.4), "league": lg["id"], "country": lg["country"],
        "conf": ASSOC[lg["country"]][2], "strength": round(S_real, 1), "src": src,
    }
    if r.get("_g"):
        club["group"] = r["_g"]
    club_finance(club, plist, lg, score)
    clubs[cid] = club
    crest_urls[cid] = T.get("crest") or (None if int(tid) >= EXT_TEAM_OFFSET else f"https://images.fotmob.com/image_resources/logo/teamlogo/{tid}.png")
    players_out.extend(plist)
    fm_index[lg["country"]].append((cid, club["name"]))
    if re.search(r"\s(B|II|2|C)$", club["name"]) or re.search(r"Castilla|Mestalla|Promesas|Atl[eè]tic$|Fabril|Vetusta|Imperial|Bilbao Athletic|Madrileño|Sevilla Atlético|Betis Deportivo|Fortuna|Malagueño|Rayo Cantabria|Deportivo Aragón|Recreativo Granada|Ilicitano|^Jong ", club["name"]):
        reserve_cands.append(cid)
    return cid


fm_index = defaultdict(list)  # país → [(club id, nombre)]
reserve_cands = []
for lg in LEAGUES:
    if not lg.get("fotmob"):
        continue
    L_raw = FMR["leagues"].get(lg["id"])
    if not L_raw:
        print("!! sin datos FotMob", lg["id"])
        continue
    countries_used.add(ASSOC[lg["country"]][1])
    gsel = lg.get("fm_groups")
    groups = L_raw["groups"]
    if gsel is None:
        gsel = [max(range(len(groups)), key=lambda i: len(groups[i]["rows"]))]
    sel = [groups[i] for i in gsel if i < len(groups)]
    rows = []
    gnames = []
    for gi, g in enumerate(sel):
        nm = group_name_es(g["name"]) if len(sel) > 1 else None
        gnames.append(nm)
        for r in g["rows"]:
            if r.get("name") in SKIP_TEAMS:
                continue
            rows.append({**r, "_g": nm, "_gi": gi})
    seen_t = set()
    rows = [r for r in rows if not (r["id"] in seen_t or seen_t.add(r["id"]))]
    teams = [{"id": r["id"], "name": r["name"]} for r in rows]
    table = [{"team": r["id"], "pj": r["pj"], "pts": r["pts"], "gf": r["gf"], "ga": r["gc"]} for r in rows]
    scores = strength_scores(lg, teams, lg.get("big"), table)
    top, bottom = lg["strength"]
    ids = []
    for r in rows:
        ids.append(fm_club(lg, r, scores[r["id"]], top, bottom))
    lg_out = {k: v for k, v in lg.items() if k not in ("slug", "big", "strength", "fmag", "fotmob", "fm_groups")}
    # grupos con miembros de los datos: nombres y tamaños
    if len(sel) > 1:
        gdef = {"names": gnames, "sizes": [len(g["rows"]) for g in sel]}
        def fill(stages):
            return [dict(s, groups=gdef) if s.get("groups") == "data" else s for s in stages]
        if lg_out.get("stages"):
            lg_out["stages"] = fill(lg_out["stages"])
        if lg_out.get("phases"):
            lg_out["phases"] = [dict(ph, stages=fill(ph["stages"])) for ph in lg_out["phases"]]
    else:
        def unfill(stages):
            return [dict(s, groups=None) if s.get("groups") == "data" else s for s in stages]
        if lg_out.get("stages"):
            lg_out["stages"] = unfill(lg_out["stages"])
        if lg_out.get("phases"):
            lg_out["phases"] = [dict(ph, stages=unfill(ph["stages"])) for ph in lg_out["phases"]]
    lg_out["teams"] = ids
    league_out.append(lg_out)
    srcs = Counter(clubs[c]["src"] for c in ids)
    print(f"{lg['id']:5} {len(ids):3} clubes  once {min(clubs[c]['strength'] for c in ids):.1f}-{max(clubs[c]['strength'] for c in ids):.1f}  fuentes {dict(srcs)}")

# Ligas de ESPN sincronizadas: equipos de la composición 2026/27 que no estaban en ESPN (datos de FotMob)
for _lid, (_lo, _pend) in SYNC_PENDING.items():
    _lg = leagues_by_id[_lid]
    _top, _bottom = _lg.get("strength") or (77, 66)
    for _r, _score in _pend:
        _lo["teams"].append(fm_club(_lg, _r, _score, _top, _bottom))
    _new = _lo["teams"][-len(_pend):] if _pend else []
    print(f"{_lid:5} {len(_lo['teams']):3} clubes tras sincronizar con FotMob (+{len(_pend)}: {', '.join(clubs[c]['name'] + ' [' + clubs[c]['src'] + ']' for c in _new)})")

# Invitados de ESPN que ya juegan una liga FotMob: se fusionan (misma id de club FotMob)
_GEN_TOK = {"fc", "cf", "sc", "fk", "nk", "kf", "sk", "ac", "as", "cd", "club", "football", "de", "afc", "pfk", "pfc", "ofk", "bk", "if", "fci",
            "jk", "sd", "ud", "cs", "cr", "us", "es", "js", "rs", "1948", "1904", "1922"}
GUEST_ALIAS = {"Maghreb As De Fès": "MAS Fès", "Red Star Belgrade": "Crvena Zvezda", "Rangers International": "Enugu Rangers", "Partizan Belgrade": "Partizan Beograd",
               "Hapoel Be'er": "Hapoel Beer Sheva", "CSKA 1948 Sofia": "CSKA 1948", "Valur Reykjavik": "Valur",
               "FC Levadia Tallinn": "FCI Levadia", "ML Vitebsk": "ML Vitebsk", "Tractor": "Tractor"}
_GUEST_CTRY = {"ML Vitebsk": "Belarus", "Tractor": "Iran"}


def _toks(n):
    return [t for t in re.findall(r"[a-z0-9]+", unicodedata.normalize("NFKD", n or "").encode("ascii", "ignore").decode().lower())
            if t not in _GEN_TOK and len(t) >= 3]


def _lev(a, b):
    if abs(len(a) - len(b)) > 2:
        return 9
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


def _tok_eq(a, b):
    return a == b or (min(len(a), len(b)) >= 5 and (a.startswith(b) or b.startswith(a))) or (min(len(a), len(b)) >= 6 and _lev(a, b) <= 2)


def same_club(a, b):
    ta, tb = _toks(a), _toks(b)
    if not ta or not tb:
        return False
    short, long_ = (ta, tb) if len(ta) <= len(tb) else (tb, ta)
    return all(any(_tok_eq(x, y) for y in long_) for x in short)


for tid, t in GUESTS["teams"].items():
    if tid in espn2club:
        continue
    en = _GUEST_CTRY.get(t["name"].strip()) or GUEST_COUNTRY_FIX.get(t["name"]) or t.get("country")
    code = EN2ASSOC.get(en)
    if not code or code not in fm_index:
        continue
    target = GUEST_ALIAS.get(t["name"].strip())
    if target:
        exact = [(cid, nm) for cid, nm in fm_index[code] if nm == target]
        if exact:
            espn2club[tid] = exact[0][0]
            continue
    hits = [(cid, nm) for cid, nm in fm_index[code] if (target and nm == target) or same_club(t["name"], nm) or same_club(t.get("short") or "", nm)]
    if len(hits) == 1:
        espn2club[tid] = hits[0][0]
    elif len(hits) > 1:
        def _ov(h):
            ta, tb = set(_toks(t["name"])), set(_toks(h[1]))
            m = sum(1 for x in ta if any(_tok_eq(x, y) for y in tb))
            return (m / max(1, len(ta | tb)), sim_names(t["name"], h[1]))
        best = max(hits, key=_ov)
        espn2club[tid] = best[0]
        print(f"  invitado ambiguo: {t['name']} → {best[1]} (entre {[h[1] for h in hits]})")
print("invitados fusionados con clubes de liga FotMob:", sum(1 for tid in GUESTS["teams"] if espn2club.get(tid, 0) >= FOTMOB_CLUB_OFFSET))

# ───────────── Clubes invitados ─────────────
guest_ids = []
for tid, t in GUESTS["teams"].items():
    if not t.get("players") or tid in espn2club:
        continue
    en = _GUEST_CTRY.get(t["name"].strip()) or GUEST_COUNTRY_FIX.get(t["name"]) or t.get("country")
    nats = Counter(p.get("nat") for p in t["players"] if p.get("nat"))
    if nats and t["name"] not in GUEST_COUNTRY_FIX:
        top_nat, cnt = nats.most_common(1)[0]
        if top_nat != en and top_nat in ("Ukraine", "Israel") and cnt >= 0.3 * sum(nats.values()):
            en = top_nat
    code = EN2ASSOC.get(en)
    if not code:
        print("  invitado sin país:", t["name"], en)
        continue
    cid = ESPN_CLUB_OFFSET + int(tid)
    espn2club[tid] = cid
    roster = pick_squad(t["players"])[:26]
    for p in roster:
        p["_g"] = p.get("pos") if p.get("pos") in ("G", "D", "M", "F") else "M"
        p["num"] = int(p["num"]) if str(p.get("num") or "").isdigit() else None
    assign_positions(roster)
    top, bottom = GUEST_STRENGTH.get(code, (62, 55))
    prior = 0.35
    for k, w in GUEST_BIG.items():
        if k.lower() in t["name"].lower():
            prior = max(prior, w)
    S = bottom + (top - bottom) * prior
    ps = rate_espn_squad(roster, S, code)
    wf = (0.3, 30_000)
    plist = [make_player(p, cid, code, wf) for p in ps]
    finalize_squad_meta(plist)
    xi = sorted([p[13] for p in plist], reverse=True)[:11]
    S_real = sum(xi) / len(xi)
    cap = int(8000 * (0.5 + prior) * random.uniform(0.8, 1.2))
    club = {"id": cid, "name": t["name"], "short": t.get("short") or t["name"], "abbr": t.get("abbr"), "full": t["name"],
            "city": t.get("city") or t.get("loc"), "stadium": t.get("venue"), "capacity": int(round(cap / 100) * 100),
            "kit": club_kit(t), "rep": rep_from_strength(S_real), "ticket": 12, "fans": int(cap * 1.4), "league": None,
            "country": code, "conf": ASSOC[code][2], "strength": round(S_real, 1), "guest": True}
    club_finance(club, plist, {"wage": wf, "tier": 1}, prior)
    clubs[cid] = club
    crest_urls[cid] = t.get("logo")
    players_out.extend(plist)
    guest_ids.append(cid)
    countries_used.add(ASSOC[code][1])
print("invitados:", len(guest_ids))

# ───────────── Objetivos de la directiva ─────────────
for lg in league_out:
    st0 = (lg.get("stages") or [{}])[0]
    if isinstance(st0.get("groups"), dict):
        # ligas por grupos: objetivo según el puesto de fuerza dentro de su grupo
        for gname in st0["groups"]["names"]:
            gids = sorted([c for c in lg["teams"] if clubs[c].get("group") == gname], key=lambda c: -clubs[c].get("strength", 0))
            ng = len(gids)
            for i, c in enumerate(gids):
                clubs[c]["objective"] = "promotion" if i == 0 else "playoff" if i < 4 else "top_half" if i < ng // 2 else "survival"
        continue
    ids = sorted(lg["teams"], key=lambda c: -clubs[c].get("strength", 0) if "strength" in clubs[c] else 0)
    n = len(ids)
    for i, c in enumerate(ids):
        cl = clubs[c]
        if lg.get("existing"):
            continue
        if lg["tier"] == 1:
            obj = "title" if i == 0 else "champions" if i < max(2, n // 6) else "europa" if i < n // 3 else "top_half" if i < n // 2 else "survival"
        else:
            obj = "promotion" if i < 2 else "playoff" if i < max(4, n // 4) else "top_half" if i < n // 2 else "survival"
        cl["objective"] = obj

# LaLiga: fuerza real del once
for c in clubs.values():
    if c.get("league") == "ESP1":
        xi = sorted([p[13] for p in players_out if p[16] == c["id"]], reverse=True)[:11]
        c["strength"] = round(sum(xi) / len(xi), 1)
        c["conf"] = "UEFA"

# ───────────── Coeficientes UEFA ─────────────
coef = []
if COEF_ROWS:
    for row in COEF_ROWS:
        name = re.sub(r"\s*\(.*$", "", row[3].replace("\xa0", " ")).strip()
        name = re.sub(r"\s+", " ", name)
        code = EN2ASSOC.get(name)
        if not code:
            if name != "Russia":
                print("  coeficiente sin código:", name)
            continue
        vals = [float(re.sub(r"[^\d.]", "", x) or 0) for x in row[4:9]]
        coef.append({"code": code, "seasons": vals[:4]})  # 22/23..25/26 (26/27 se juega en el juego)

# ───────────── Participantes de la temporada 1 (competiciones reales 2026/27) ─────────────
def map_ids(slug):
    out = []
    for tid in GUESTS["comps"].get(slug, []):
        if tid in espn2club:
            out.append(espn2club[tid])
    return out


season1 = {
    "UCL": map_ids("uefa.champions"), "UEL": map_ids("uefa.europa"), "UECL": map_ids("uefa.europa.conf"),
    "LIB": map_ids("conmebol.libertadores"), "SUD": map_ids("conmebol.sudamericana"),
    "AFC": map_ids("afc.champions"), "CAF": map_ids("caf.champions") + map_ids("caf.confed"),
    "CCC": map_ids("concacaf.champions_cup"),
}
for k, v in season1.items():
    print("temporada 1", k, len(v))

# ───────────── Limpieza final ─────────────
from collections import Counter as _Counter
# ESPN repite atletas en dos plantillas (cesiones o plantillas desfasadas): un solo registro por id,
# el de mayor media (suele ser el club actual de más nivel), y si empatan, el de un club con liga.
_best = {}
for p in players_out:
    q = _best.get(p[0])
    if q is None:
        _best[p[0]] = p
        continue
    pk = (p[13], 0 if clubs[p[16]].get("guest") else 1)
    qk = (q[13], 0 if clubs[q[16]].get("guest") else 1)
    if pk > qk:
        _best[p[0]] = p
_dups = len(players_out) - len(_best)
players_out = [p for p in players_out if _best[p[0]] is p]
print("  jugadores repetidos eliminados:", _dups)
# mismo jugador en dos fuentes (plantilla desfasada en una de ellas): nombre + año de nacimiento
def _src(pid):
    return "espn" if pid < FOTMOB_PLAYER_OFFSET else "fm" if pid < EXTRA_PLAYER_OFFSET else "extra"
_byk = {}
for p in players_out:
    if not p[6] or p[6] == "2001-01-01" or len(p[1].split()) < 2 or _src(p[0]) == "extra":
        continue
    _byk.setdefault((name_key(p[1]), p[6][:4]), []).append(p)
_dropx = set()
for k, lst in _byk.items():
    if len(lst) > 1 and len({_src(p[0]) for p in lst}) > 1:
        keep = max(lst, key=lambda p: (p[13], 0 if clubs[p[16]].get("guest") else 1))
        _dropx.update(id(p) for p in lst if p is not keep)
players_out = [p for p in players_out if id(p) not in _dropx]
print("  repetidos entre fuentes eliminados:", len(_dropx))
_cnt = _Counter(p[16] for p in players_out)
_drop = {cid for cid, c in clubs.items() if c.get("guest") and _cnt.get(cid, 0) < 16}
for cid in _drop:
    print("  invitado descartado (plantilla corta):", clubs[cid]["name"], _cnt.get(cid, 0))
    del clubs[cid]
players_out = [p for p in players_out if p[16] not in _drop]
for k in season1:
    season1[k] = [c for c in season1[k] if c not in _drop]
# plantillas enormes: las 30 mejores medias (con al menos 3 porteros)
_by = {}
for p in players_out:
    _by.setdefault(p[16], []).append(p)
_keep = set()
for cid, lst in _by.items():
    if len(lst) <= 32:
        _keep.update(id(p) for p in lst)
        continue
    gk = sorted([p for p in lst if p[3] == "PO"], key=lambda p: -p[13])[:3]
    rest = sorted([p for p in lst if p[3] != "PO"], key=lambda p: -p[13])[:27]
    _keep.update(id(p) for p in gk + rest)
    print("  plantilla recortada:", clubs[cid]["name"], len(lst), "→", len(gk) + len(rest))
players_out = [p for p in players_out if id(p) in _keep]
# jugadores locales sobrevalorados por minutos en ligas con muchos extranjeros de élite
_LOCAL_CAP = {"KSA1": ("Arabia Saudí", 76), "CHN1": ("China", 71), "IND1": ("India", 64)}
for p in players_out:
    lg = clubs[p[16]].get("league")
    if lg in _LOCAL_CAP and p[4] == _LOCAL_CAP[lg][0] and p[13] > _LOCAL_CAP[lg][1]:
        cap = _LOCAL_CAP[lg][1]
        new = cap + (p[13] - cap) // 3
        d = p[13] - new
        p[13] = new
        p[14] = max(new, p[14] - d)
        p[15] = max(new, p[15] - d)
        p[10] = int(p[10] * (0.8 ** d))
# estadios de invitados tomados de un partido fuera de casa
_league_stadiums = {c.get("stadium") for c in clubs.values() if not c.get("guest") and c.get("stadium")}
for c in clubs.values():
    if c.get("guest") and c.get("stadium") in _league_stadiums:
        c["stadium"] = None
        c["city"] = None
# filiales: no pueden ascender a la categoría de su primer equipo ni por encima
# Filiales: club principal = mismo país, nombre base y categoría superior
SPECIAL_PARENT = {"Castilla": "Real Madrid", "Mestalla": "Valencia", "Bilbao Athletic": "Athletic", "Atlètic": "Barcelona",
                  "Fabril": "Deportivo", "Vetusta": "Oviedo", "Madrileño": "Atlético", "Sevilla Atlético": "Sevilla",
                  "Betis Deportivo": "Betis", "Fortuna": "Celta", "Malagueño": "Málaga", "Rayo Cantabria": "Racing",
                  "Deportivo Aragón": "Zaragoza", "Recreativo Granada": "Granada", "Ilicitano": "Elche", "Imperial": "Murcia",
                  "Sporting Atlético": "Sporting", "Milan Sub-23": "Milan", "Köln II": "FC Cologne", "Bayern München II": "Bayern Munich",
                  "Mirandilla": "Cádiz", "Atlético Onubense": "Recreativo"}
NOT_RESERVE = {"Willem II", "Juan Pablo II", "Cobán Imperial", "Real Murcia Imperial"}
RESERVE_RE = re.compile(r"\s(B|II|2|C)$|\sU2[13]$|\sSub-2[13]$|Next Gen$|Futuro$|Sporting Atl[eé]tico|Mirandilla|Atl[eé]tico Onubense|Castilla|Mestalla|Promesas|Atl[eè]tic$|Fabril|Vetusta|Bilbao Athletic|Madrileño|Sevilla Atl[eé]tico|Betis Deportivo|Celta Fortuna|Malagueño|Rayo Cantabria|Deportivo Aragón|Recreativo Granada|Ilicitano|^Jong ")
reserve_cands = [cid for cid, c in clubs.items() if c.get("league") and (c.get("name") or "").strip() not in NOT_RESERVE and RESERVE_RE.search((c.get("name") or "").strip())]
_TOKMAP = {"vienna": "wien", "salonika": "thessaloniki", "lisbon": "lisboa", "prague": "praha", "belgrade": "beograd", "bucharest": "bucuresti"}
for cid in reserve_cands:
    c = clubs[cid]
    base = re.sub(r"\s(B|II|2|C|U2[13]|Sub-2[13]|Next Gen|Futuro)$", "", c["name"])
    base = re.sub(r"^Jong\s+", "", base)

    for k, v in SPECIAL_PARENT.items():
        if k in c["name"]:
            base = v
            break
    tier = leagues_by_id[c["league"]]["tier"]
    best, bs = None, 0
    btoks = [_TOKMAP.get(t, t) for t in _toks(base)]
    for o in clubs.values():
        if o["id"] == cid or o.get("country") != c["country"] or not o.get("league") or o.get("reserve"):
            continue
        if leagues_by_id[o["league"]]["tier"] >= tier:
            continue
        otoks = [_TOKMAP.get(t, t) for t in _toks(o["name"])]
        s = sim_names(base, o["name"])
        if base.lower() in o["name"].lower():
            s = max(s, 0.9)
        if btoks and otoks and any(_tok_eq(btoks[0], y) for y in otoks):
            s = max(s, 0.62 + 0.3 * sum(1 for x in btoks if any(_tok_eq(x, y) for y in otoks)) / len(btoks))
        if s > bs:
            best, bs = o, s
    if best and bs >= 0.6:
        c["reserve"] = best["id"]
    else:
        c["reserve"] = True  # filial sin club principal identificado: no asciende
# equipo C: depende del filial de categoría superior del mismo club (no puede jugar en su misma categoría)
for cid in reserve_cands:
    c = clubs[cid]
    if not re.search(r"\sC$", c["name"]) or not isinstance(c.get("reserve"), int):
        continue
    first = c["reserve"]
    tier = leagues_by_id[c["league"]]["tier"]
    bteam = min((o for o in clubs.values() if o["id"] != cid and o.get("reserve") == first and o.get("league")
                 and leagues_by_id[o["league"]]["tier"] < tier), key=lambda o: -leagues_by_id[o["league"]]["tier"], default=None)
    if bteam:
        c["reserve"] = bteam["id"]
# Vinculaciones verificadas manualmente (los dos clubes neozelandeses juegan con su primer equipo en Australia).
# Immigration FC se llama Star City desde julio de 2026. Wellington Phoenix II y B aparecen como dos registros
# en las fuentes, correspondientes al mismo equipo de reservas; se conservan para no romper calendarios ni partidas.
PARENT_FIX = {3590837: 108352, 4814318: 122344, 12802458: 108352,
              12129993: 3001588, 12750558: 4514006, 12231881: 4783759}
for reserve_id, parent_id in PARENT_FIX.items():
    if reserve_id in clubs and parent_id in clubs:
        clubs[reserve_id]["reserve"] = parent_id
print("filiales con club principal:", sum(1 for c in clubs.values() if isinstance(c.get("reserve"), int)))
# filiales sin escudo propio en su fuente: el del club principal
# Escudos que la fuente no trae (ESPN no tiene logo de muchos clubes): los busca fetch_crest_fix.py en FotMob
_CF_PATH = os.path.join(HERE, "crest_fix.json")
CREST_FIX = json.load(open(_CF_PATH)) if os.path.exists(_CF_PATH) else {}
_nfix = 0
for c in clubs.values():
    f = CREST_FIX.get(str(c["id"]))
    if f and not crest_urls.get(c["id"]):
        crest_urls[c["id"]] = f["url"]
        _nfix += 1
print("escudos de crest_fix.json:", _nfix)
# Escudos de la fuente que están mal o anticuados: se sustituyen por el actual (Wikipedia)
CREST_OVERRIDE = {
    100323: "https://thumb.wikimedia.org/wikipedia/en/thumb/4/42/Hartlepool_United_FC_crest.svg/330px-Hartlepool_United_FC_crest.svg.png",
    # Maysan SC (Irak, 2.ª): la fuente le ponía el escudo del Naft Maysan, que es otro club
    12868718: "https://imgs.ysscores.com/teams/150/8221734617754.png",
    # Mbeya Kwanza (Tanzania, 2.ª): 365scores solo tenía su logo genérico «365»; el real, de la web de la liga (ligikuu.co.tz)
    12212464: "https://ligikuu.co.tz/wp-content/uploads/2021/01/mbeya-kwanza.jpg",
    # escudos que solo teníamos a 50 px (miniaturas de búsqueda de Flashscore): el mismo escudo, más grande (web de la liga de
    # Tanzania, 365scores o la ficha del equipo en Flashscore, de 100 px)
    12140780: "https://ligikuu.co.tz/wp-content/uploads/2021/01/stand.png",  # Stand United
    12120752: "https://ligikuu.co.tz/wp-content/uploads/2021/01/IMG-20240904-WA0018.jpg",  # Songea United
    12218595: "https://ligikuu.co.tz/wp-content/uploads/2020/12/WhatsApp-Image-2024-09-04-at-04.46.30.jpeg",  # Bigman
    12774538: "https://ligikuu.co.tz/wp-content/uploads/2021/01/African-Sports.png",  # African Sports
    12906206: "https://ligikuu.co.tz/wp-content/uploads/2021/01/Ttansit.png",  # Transit Camp
    12367751: "https://imagecache.365scores.com/image/upload/f_png,w_256,h_256,c_limit,q_auto:eco,dpr_2,d_Competitors:default1.png/v2/Competitors/9299",  # CD Victoria
    12175149: "https://imagecache.365scores.com/image/upload/f_png,w_256,h_256,c_limit,q_auto:eco,dpr_2,d_Competitors:default1.png/v1/Competitors/13769",  # Parrillas One
    12915008: "https://imagecache.365scores.com/image/upload/f_png,w_256,h_256,c_limit,q_auto:eco,dpr_2,d_Competitors:default1.png/v1/Competitors/9292",  # CD Vida
    12122663: "https://static.flashscore.com/res/image/data/U1oeNFFG-SlAtADMg.png",  # Oriku
    12483293: "https://static.flashscore.com/res/image/data/WbnXTtyB-4t2GgNO4.png",  # Jadran LP
    12521742: "https://static.flashscore.com/res/image/data/MNaGy9h5-QgZeRDaH.png",  # Teleoptik
    12276155: "https://static.flashscore.com/res/image/data/Sd6kfbg5-A5VSKhzb.png",  # Real Native
    12598637: "https://static.flashscore.com/res/image/data/4dQH0EDa-YoocQ3AP.png",  # NWU Mafikeng
    12302871: "https://static.flashscore.com/res/image/data/CUDlmPh5-2R0amF09.png",  # Al-Kadhimiya
    12817119: "https://static.flashscore.com/res/image/data/pGT3Ecjl-hSuu2D7t.png",  # Al-Hashd Al-Shaabi
}
for _cid, _u in CREST_OVERRIDE.items():
    if _cid in clubs:
        crest_urls[_cid] = _u
# Escudos anticuados de ESPN (Hull City sin el «HULL CITY» de 2019, Sporting CP de 2001, Atalanta, Peterborough…): el
# actual de FotMob, comparados uno a uno (scripts/crest_update.json, {id: url}; lo genera y aplica update_crests.py)
_CU_UPD = os.path.join(HERE, "crest_update.json")
for _cid, _u in (json.load(open(_CU_UPD)) if os.path.exists(_CU_UPD) else {}).items():
    if int(_cid) in clubs:
        crest_urls[int(_cid)] = _u
# Clubes que llevan el escudo de otro club («=<id>»): Club NXT juega con el del Club Brugge (el de FotMob es su
# logotipo, letras negras en un recuadro blanco)
CREST_ALIAS = {4173026: 100570}
for _cid, _top in CREST_ALIAS.items():
    if _cid in clubs and _top in clubs:
        crest_urls[_cid] = f"={_top}"
# Filiales: el mismo escudo que el primer equipo, literalmente la misma imagen («=<id del primer equipo>» en crests.json,
# que Crest() resuelve; así no hay versiones antiguas ni copias con fondo), y la misma equipación. Salvo los filiales
# cuyo escudo real es distinto del del primer equipo (comprobado en Wikipedia).
def _nkey(s):
    return re.sub(r"[^a-z0-9]+", " ", unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()).strip()


RESERVE_OWN_CREST = {
    "sevilla atletico": None,      # escudo propio con la Giralda (el de la fuente es el bueno)
    "elche ilicitano": None,       # el del antiguo CD Ilicitano, con la Dama de Elche (el de la fuente es el bueno)
    "atletico onubense": "https://upload.wikimedia.org/wikipedia/en/5/51/Atl%C3%A9tico_Onubense.png",
    "cadiz cf mirandilla": "https://upload.wikimedia.org/wikipedia/en/b/bc/C%C3%A1diz_CF_Mirandilla.png",
    "juventus next gen": "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/0c/Juventus_Next_Gen.png/330px-Juventus_Next_Gen.png",
}
_nown = _nalias = 0
for c in clubs.values():
    r = c.get("reserve")
    if not isinstance(r, int):
        continue
    _k = _nkey(c["name"])
    if _k in RESERVE_OWN_CREST:
        if RESERVE_OWN_CREST[_k]:
            crest_urls[c["id"]] = RESERVE_OWN_CREST[_k]
        _nown += 1
        continue
    top = r
    while isinstance(clubs.get(top, {}).get("reserve"), int):
        top = clubs[top]["reserve"]
    crest_urls[c["id"]] = f"={top}"
    if clubs.get(top, {}).get("kit"):
        c["kit"] = dict(clubs[top]["kit"])
    _nalias += 1
print("filiales con el escudo del primer equipo:", _nalias, "· con escudo propio:", _nown)

# ───────────── Situación geográfica ─────────────
# Para repartir los grupos regionales por cercanía al cambiar de categoría (descendidos y ascendidos), cada club de las
# categorías 2.ª+ de España, Inglaterra, Alemania, Francia e Italia lleva sus coordenadas aproximadas (GeoNames).
_GAZ_PATH = os.path.join(HERE, "gazetteer.json")
GAZ = json.load(open(_GAZ_PATH)) if os.path.exists(_GAZ_PATH) else {}
_GEO_GENERIC = {"fc", "cf", "cd", "ud", "sd", "ad", "sad", "club", "deportivo", "deportiva", "atletico", "real", "union", "sporting",
                "racing", "city", "town", "united", "athletic", "rovers", "wanderers", "calcio", "us", "ac", "as", "ss", "asd", "ssd",
                "sc", "fbc", "fk", "sv", "tsv", "vfb", "vfl", "vfr", "fsv", "spvgg", "sg", "sportfreunde", "borussia", "eintracht",
                "fortuna", "kickers", "olympique", "stade", "football", "futbol", "balompie", "cultural", "sociedad", "recreativo",
                "unione", "sportiva", "virtus", "polisportiva", "academy", "afc", "cp", "ce", "ue", "cdf", "sfc", "fsc", "rc", "rcd",
                "juventud", "industrial", "gimnastica", "arenas", "atletic", "sports", "the", "and", "del", "de", "la", "el", "los",
                "las", "di", "da", "le", "les", "du", "des", "am", "an", "der", "ii", "b", "c", "sub", "dynamo", "lokomotive", "chemie",
                "rot", "weiss", "blau", "victoria", "viktoria", "hertha", "alemannia", "preussen", "wacker", "germania", "sportverein"}


def _gkey(x):
    x = unicodedata.normalize("NFKD", x or "").encode("ascii", "ignore").decode().lower()
    return " ".join(re.findall(r"[a-z0-9]+", x))


# localidad de clubes sin estadio en su fuente (el nombre no la contiene)
CITY_FIX = {"RS Gimnástica": "Torrelavega", "Marino Luanco": "Luanco", "Atletico Central": "Sevilla", "Deportiva Minera": "Cartagena",
            "Mijas-Las Lagunas": "Mijas", "Espanyol B": "Sant Adrià de Besòs", "Osasuna B": "Pamplona", "Rayo Cantabria": "Santander",
            "Atlético Baleares": "Palma", "Mallorca B": "Palma", "Gran Peña FC": "Vigo", "Club Siero": "Pola de Siero",
            "CD Atlético Mineros": "Reocín", "CD Barquereño": "San Vicente de la Barquera", "AD Cala Pozuelo": "Pozuelo de Alarcón",
            "CF Panadería Pulido": "San Mateo", "CD Añapro": "Santa Cruz de Tenerife", "UD Playas de Sotavento": "Pájara",
            "SD Villaverde Norte": "La Oliva", "CD Bala Azul": "Mazarrón", "SP Villafranca": "Villafranca de los Barros",
            "CD Quintana": "Quintana de la Serena", "CD Gévora": "Badajoz", "Atlético Club Pueblonuevo": "Pueblonuevo del Guadiana",
            "CD Guadiana": "Badajoz", "CF Gazte Berriak": "Pamplona", "Beti Kozkor KE": "Lekunberri", "Doneztebe FT": "Santesteban",
            "CD Avance Ezcabarte": "Oricain", "CD Brea": "Brea de Aragón", "Club Recreativo Granada": "Granada", "UD Somozas": "As Somozas",
            "CD Praviano": "Pravia", "UP Langreo": "Langreo", "UD Sámano": "Castro-Urdiales", "UM Escobedo": "Camargo",
            "CD Aurrera de Vitoria": "Vitoria-Gasteiz", "SC Torrevieja CF": "Torrevieja", "Atlético Bembibre": "Bembibre",
            "CD Villaralbo": "Villaralbo", "FC Marbellí": "Marbella", "Atlético de Marbella Balompié": "Marbella", "Cantoria 2017 FC": "Cantoria",
            "Dos Hermanas CF 1971": "Dos Hermanas", "Racing Club Portuense": "El Puerto de Santa María", "Cádiz CF Mirandilla": "Cádiz",
            "RB Linense": "La Línea de la Concepción", "Atlético Onubense": "Huelva", "CD Ibiza Islas Pitiusas": "Ibiza", "UE Porreres": "Porreres",
            "SD Formentera": "Sant Francesc Xavier", "CE Sineu": "Sineu", "UD Lanzarote": "Arrecife", "UD Villa de Santa Brígida": "Santa Brígida",
            "CD Arcángel San Miguel": "San Miguel de Abona", "CF Santomera": "Santomera", "EF Santa Cruz": "Santa Cruz", "Alcantarilla FC": "Alcantarilla",
            "Bullas Deportivo": "Bullas", "Mar Menor San Javier CF": "San Javier", "CD Castuera": "Castuera", "CD Azuaga": "Azuaga",
            "AD Llerenense": "Llerena", "EF Puebla de la Calzada": "Puebla de la Calzada", "CF Jaraíz": "Jaraíz de la Vera", "CD Zafra": "Zafra",
            "Jerez CF": "Jerez de los Caballeros", "CD Santa Amalia": "Santa Amalia", "UD Montijo": "Montijo", "CD Pamplona": "Pamplona",
            "CD Huarte": "Huarte", "CD Anguiano": "Anguiano", "CD Cuarte": "Cuarte de Huerva", "CD Siétamo": "Siétamo", "CD Belchite 97": "Belchite",
            "CD Villacañas": "Villacañas", "AD San Clemente": "San Clemente", "CD Noblejas": "Noblejas", "CD Huracán de Balazote": "Balazote",
            # Gales 2.ª: pueblos que no están en el nomenclátor → localidad más cercana
            "Caersws": "Newtown", "Llanuwchllyn": "Bala", "Penrhyncoch": "Bow Street", "Ynyshir Albions": "Porth",
            "Baglan Dragons": "Port Talbot", "Pontardawe Town": "Swansea", "Caerau (Ely)": "Cardiff"}


def _city_cands(city):
    out = []
    for part in re.split(r"\s*<>\s*", city or ""):
        part = part.strip()
        m = re.match(r"^(.*?)\s*\((A|O|La|El|Las|Los|L'|Les|Os|As)\)\s*$", part)
        if m:
            out.append(f"{m.group(2)} {m.group(1)}")
        part = re.sub(r"\(.*?\)", "", part).split(",")[0].strip()
        if part:
            out += [part] + [x for x in re.split(r"\s*[/-]\s*", part) if x]
            first = part.split()[0]
            if len(first) >= 5 and first != part:
                out.append(first)  # «Palma de Mallorca» → «Palma»
    return out


def geocode(c, hint=None):
    """Coordenadas y región (admin1) del club: localidad del estadio o, si no hay, topónimos del nombre (con gentilicios).
    Con «hint» (centro de su grupo) se elige el homónimo más cercano."""
    g = GAZ.get(c["country"])
    if not g:
        return None
    cands = [(k, True) for k in _city_cands(CITY_FIX.get(c["name"]) or c.get("city"))]
    toks = _gkey(c.get("full") or c["name"]).split() + [t for t in _gkey(c["name"]).split()]
    for n in (3, 2):
        for i in range(len(toks) - n + 1):
            gram = toks[i:i + n]
            if not all(t in _GEO_GENERIC for t in gram):
                cands.append((" ".join(gram), False))
    singles = [t for t in toks if t not in _GEO_GENERIC and len(t) >= 4 and not t.isdigit()]
    cands += [(t, False) for t in singles]
    # gentilicios (Sanremese → Sanremo, Biellese → Biella, Ternana → Terni, Pistoiese → Pistoia…)
    for t in singles:
        for suf, reps in (("ese", ("o", "a", "e", "i")), ("ense", ("a", "o", "e")), ("ana", ("a", "o", "i")), ("ina", ("e", "a", "o")),
                          ("ano", ("o", "a", "i")), ("eno", ("a", "o")), ("ois", ("",)), ("aise", ("",))):
            if t.endswith(suf) and len(t) > len(suf) + 2:
                cands += [(t[:-len(suf)] + r, False) for r in reps]
    for k, explicit in cands:
        k = _gkey(k)
        if len(k) < 3 or k not in g:
            continue
        ents = g[k]
        e = ents[0]
        if hint and len(ents) > 1:
            near = min(ents, key=lambda x: _km(x, hint))
            if _km(near, hint) < 400:
                e = near
        return {"geo": [round(e[0], 2), round(e[1], 2)], "reg": e[3], "explicit": explicit}
    return None


def _km(a, b):
    dl = math.radians(b[0] - a[0]); dn = math.radians(b[1] - a[1])
    h = math.sin(dl / 2) ** 2 + math.cos(math.radians(a[0])) * math.cos(math.radians(b[0])) * math.sin(dn / 2) ** 2
    return 12742 * math.asin(math.sqrt(h))


_GEO_LOWER = {(l["country"], l["tier"] - 1) for l in LEAGUES if l.get("geo")}


def _geo_clubs():
    for c in clubs.values():
        lg = leagues_by_id.get(c.get("league") or "")
        if lg and c["country"] in GAZ and (lg["tier"] >= 2 or (lg["country"], lg["tier"]) in _GEO_LOWER):
            yield c, lg


_hit = {}
for c, lg in _geo_clubs():
    r = geocode(c)
    if r:
        _hit[c["id"]] = r
# 2.ª pasada en ligas por grupos: homónimos resueltos con el centro del grupo; topónimos sacados del nombre que quedan
# muy lejos de su grupo (regional) se descartan
_fixed = 0
for lg in league_out:
    st0 = (lg.get("stages") or [{}])[0]
    if not isinstance(st0.get("groups"), dict):
        continue
    for gname in st0["groups"]["names"]:
        ids = [c for c in lg["teams"] if clubs[c].get("group") == gname]
        pts = [_hit[c]["geo"] for c in ids if c in _hit]
        if len(pts) < 5:
            continue
        med = [sorted(p[0] for p in pts)[len(pts) // 2], sorted(p[1] for p in pts)[len(pts) // 2]]
        dists = sorted(_km(p, med) for p in pts)
        lim = max(250, 2.5 * dists[len(dists) // 2])
        for cid in ids:
            r = geocode(clubs[cid], hint=med)
            if r and _km(r["geo"], med) > lim and not r["explicit"]:
                r = None
                _fixed += 1
            if r:
                _hit[cid] = r
            else:
                _hit.pop(cid, None)
# filiales sin localidad: la de su club principal
for c, lg in _geo_clubs():
    if c["id"] not in _hit and isinstance(c.get("reserve"), int) and c["reserve"] in _hit:
        _hit[c["id"]] = _hit[c["reserve"]]
_geo_n = Counter()
for c, lg in _geo_clubs():
    if c["id"] in _hit:
        c["geo"] = _hit[c["id"]]["geo"]
        if _hit[c["id"]].get("reg"):
            c["reg"] = _hit[c["id"]]["reg"]
        _geo_n[lg["id"]] += 1
print("coordenadas descartadas por lejanía al grupo:", _fixed)
# sin topónimo reconocible: el centro de su grupo actual (los grupos ya son regionales) y la región más repetida en él
_approx = 0
for c, lg in list(_geo_clubs()):
    if c.get("geo") or not c.get("group"):
        continue
    mates = [o for o in clubs.values() if o.get("league") == c["league"] and o.get("group") == c["group"] and o.get("geo")]
    if mates:
        c["geo"] = [round(sum(m["geo"][0] for m in mates) / len(mates), 2), round(sum(m["geo"][1] for m in mates) / len(mates), 2)]
        regs = Counter(m.get("reg") for m in mates if m.get("reg"))
        if regs:
            c["reg"] = regs.most_common(1)[0][0]
        _approx += 1
print("coordenadas:", " ".join(f"{k}:{v}/{sum(1 for c in clubs.values() if c.get('league') == k)}" for k, v in sorted(_geo_n.items())),
      "· aproximadas por grupo:", _approx)

# Equipaciones corregidas con fuentes del club y prensa: prevalecen sobre colores genéricos del proveedor.
_KIT_FIX_PATH = os.path.join(os.path.dirname(HERE), "src", "data", "world", "kit_fixes.json")
if os.path.exists(_KIT_FIX_PATH):
    for cid, kit in json.load(open(_KIT_FIX_PATH)).items():
        if int(cid) in clubs:
            clubs[int(cid)]["kit"] = kit.copy()

# nombres de jugadores sin restos de las fuentes: icono de capitán del wikitexto («15px|Capitán»), notas entre paréntesis
# («(captain)», «(footballer, born 1996)», «(on loan from …»), entidades HTML, «=GK», ordinales sueltos y espacios dobles
import html as _html
_NAME_FIX = {"Isau=ias Funetes": "Isaías Fuentes"}


def clean_person(s):
    if not isinstance(s, str):
        return s
    s = _NAME_FIX.get(s, s)
    s = _html.unescape(s)
    s = re.sub(r"\s*\d+(?:x\d+)?px\|.*$", "", s)
    s = re.sub(r"\s*=\s*[A-Z]{1,3}$", "", s)
    s = re.sub(r"\s*\([^)]*\)", " ", s)
    s = re.sub(r"\s*\([^)]*$", "", s)
    s = s.replace("(", " ").replace(")", " ")
    s = re.sub(r"\s+\d\.?\s?[º°]$", "", s)
    s = re.sub(r"\s+", " ", s).strip()
    s = re.sub(r"(?<=[a-zà-ÿı])([A-Z])$", lambda m: m.group(1).lower(), s)   # «AlkıS» → «Alkıs»
    if s and s == s.lower():
        s = " ".join(w[:1].upper() + w[1:] for w in s.split())
    return s


_pnfix = 0
for p in players_out:
    for k in (1, 2):
        v = clean_person(p[k])
        if v != p[k]:
            _pnfix += 1
            p[k] = v or p[k]
print("nombres de jugadores limpiados:", _pnfix)

# Clubes que han cambiado de nombre en la vida real después de la fuente: el nombre actual (2026/27)
CLUB_RENAME = {
    12260866: ("Kigamboni United", "KIG"),   # Tanzania · antes B19 FC (y antes Tanesco); escudo de ligikuu.co.tz
    12598637: ("NWU Mafikeng", "NWU"),       # Sudáfrica · 365scores lo escribe «Makifeng» (el club es de Mahikeng/Mafikeng)
}
for _cid, (_n, _a) in CLUB_RENAME.items():
    if _cid in clubs:
        clubs[_cid].update(name=_n, short=_n, full=_n, abbr=_a)

# nombres cortos sin espacios sobrantes
for c in clubs.values():
    for k in ("short", "name", "full"):
        if isinstance(c.get(k), str):
            c[k] = c[k].strip()

# ───────────── Países ─────────────
countries = {}
for code, (es, flag, conf, _en) in ASSOC.items():
    has_league = any(l["country"] == code for l in league_out)
    has_guest = any(c.get("country") == code for c in clubs.values())
    if has_league or has_guest:
        countries[code] = {"name": es, "flag": flag, "conf": conf, "playable": has_league}

# Nombres contrastados por identificador: prevalecen sobre errores del proveedor.
_PLAYER_NAMES = os.path.join(os.path.dirname(HERE), "src", "data", "world", "player_name_fixes.json")
if os.path.exists(_PLAYER_NAMES):
    _fixes = json.load(open(_PLAYER_NAMES))
    for _row in players_out:
        _fix = _fixes.get(str(_row[0]))
        if _fix:
            _row[1], _row[2] = _fix["name"], _fix["short"]

# ───────────── Escritura ─────────────
_corder = {}
for _l in LEAGUES:
    _corder.setdefault(_l["country"], len(_corder))
league_out.sort(key=lambda l: (_corder.get(l["country"], 999), l["tier"]))
clubs_list = list(clubs.values())
world = {
    "version": 1,
    "countries": countries,
    "leagues": league_out,
    "clubs": clubs_list,
    "playerFields": PLAYER_FIELDS,
    "players": players_out,
    "coef": coef,
    "season1": season1,
}
path = os.path.join(OUT_DIR, "world.json")
json.dump(world, open(path, "w"), ensure_ascii=False, separators=(",", ":"))
_cu = {str(k): v for k, v in crest_urls.items() if v}
# clubes que ya no están en el mundo base (cambios de composición) pero pueden seguir en partidas guardadas: conservan su escudo
_CU_PATH = os.path.join(HERE, "crest_urls.json")
_prev_cu = json.load(open(_CU_PATH)) if os.path.exists(_CU_PATH) else {}
for _k, _v in list(_prev_cu.items()) + [(k, f["url"]) for k, f in CREST_FIX.items()]:
    if _v and _k not in _cu and int(_k) not in clubs:
        _cu[_k] = _v
_nmiss = sum(1 for c in clubs.values() if str(c["id"]) not in _cu and c.get("league") != "ESP1")
print(f"escudos: {len(_cu)} URLs ({len(_cu) - sum(1 for k in _cu if int(k) in clubs)} de clubes retirados) · clubes sin escudo: {_nmiss}")
json.dump(_cu, open(_CU_PATH, "w"), indent=0)
json.dump(sorted(countries_used), open(os.path.join(HERE, "flags_needed_world.json"), "w"))
print(f"OK {len(league_out)} ligas, {len(clubs_list)} clubes, {len(players_out)} jugadores, {os.path.getsize(path)//1024} KB")

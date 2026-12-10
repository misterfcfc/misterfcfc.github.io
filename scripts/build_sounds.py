#!/usr/bin/env python3
"""Sonidos de la afición del partido en directo → src/assets/sound/*.mp3

Grabaciones reales con licencia CC0 (dominio público) de freesound.org:
  · «Sound Of Sankt Pauli» (Philipp Feit, itmightgetloud), estadio Millerntor del FC St. Pauli:
      829454 General Ambience (ambiente), 829455 Goal (gol), 829452 Chance Missed («¡uyyy!»), 829453 Excited (tensión)
  · «applause.wav» (cognito perceptu), aplausos de estadio, Freesound 57587 (CC0)
  · «Referee whistle blow, gymnasium» (SpliceSound), Freesound 218318 (CC0), copia OGG acreditada en github.com/robwizzie/fetch
  · GSC24 (Shane Vincent, ShangusBurger): 763915 Crowd Whistling (silbidos), 763807 Booing, Angry (abucheo)

Cada grabación es una recopilación de tomas separadas por silencio; aquí se cortan los trozos (tiempos medidos con la
envolvente de volumen), se mezclan los silbidos con el abucheo, se normalizan y se codifican en MP3 (~70 kbps estéreo,
con cabecera LAME para que el navegador los decodifique sin huecos). El ambiente es un bucle sin costuras de 32 s
(fundido de 2 s) con 0,3 s de margen periódico a cada lado: el juego lo repite entre LOOP_START y LOOP_END.

Uso: python3 scripts/build_sounds.py   (descarga las vistas previas HQ a ~/.cache/crowd_snd la primera vez)
"""
import json, os, urllib.request
import numpy as np
import soundfile as sf

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(os.path.dirname(HERE), "src", "assets", "sound")
CACHE = os.path.expanduser("~/.cache/crowd_snd")
SRC = {
    "ambience": "https://cdn.freesound.org/previews/829/829454_3625328-hq.mp3",
    "goal": "https://cdn.freesound.org/previews/829/829455_3625328-hq.mp3",
    "missed": "https://cdn.freesound.org/previews/829/829452_3625328-hq.mp3",
    "excited": "https://cdn.freesound.org/previews/829/829453_3625328-hq.mp3",
    "whistling": "https://cdn.freesound.org/previews/763/763915_11744683-hq.mp3",
    "applause": "https://cdn.freesound.org/previews/57/57587_57789-hq.mp3",
    "booing": "https://cdn.freesound.org/previews/763/763807_11744683-hq.mp3",
    "referee": "https://raw.githubusercontent.com/robwizzie/fetch/98642ec720a4/assets/audio/sfx/whistle/fs218318.ogg",
}
UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"
LEVEL = 0.86          # compression_level de libsndfile/LAME (≈ 70 kbps en estéreo a 48 kHz)
MARGIN = 0.3          # margen periódico del bucle (s)


def load(name):
    os.makedirs(CACHE, exist_ok=True)
    p = os.path.join(CACHE, name + (".ogg" if name == "referee" else ".mp3"))
    if not os.path.exists(p):
        data = urllib.request.urlopen(urllib.request.Request(SRC[name], headers={"User-Agent": UA}), timeout=120).read()
        open(p, "wb").write(data)
    x, sr = sf.read(p, always_2d=True, dtype="float32")
    if x.shape[1] == 1:
        x = np.repeat(x, 2, axis=1)
    return x[:, :2], sr


def cut(x, sr, t0, t1):
    return x[int(t0 * sr):int(t1 * sr)].copy()


def fade(x, sr, fin=0.0, fout=0.0):
    n = len(x)
    if fin > 0:
        k = min(n, int(fin * sr))
        x[:k] *= (np.sin(np.linspace(0, np.pi / 2, k)) ** 2)[:, None]
    if fout > 0:
        k = min(n, int(fout * sr))
        x[n - k:] *= (np.cos(np.linspace(0, np.pi / 2, k)) ** 2)[:, None]
    return x


def rms_db(x):
    return 20 * np.log10(np.sqrt(float((x ** 2).mean())) + 1e-12)


def norm_peak(x, db):
    pk = float(np.abs(x).max()) + 1e-12
    return x * (10 ** (db / 20) / pk)


def norm_rms(x, db, peak_max=-1.0):
    y = x * (10 ** ((db - rms_db(x)) / 20))
    pk = float(np.abs(y).max())
    lim = 10 ** (peak_max / 20)
    return y * (lim / pk) if pk > lim else y


def steadiest(x, sr, length, hop=1.0):
    """Ventana de `length` s con el volumen más estable (sin cortes de edición ni picos), alrededor de −18 dB."""
    m = x.mean(axis=1)
    n = int(sr * 0.5)
    fr = len(m) // n
    db = 20 * np.log10(np.sqrt((m[:fr * n].reshape(fr, n) ** 2).mean(axis=1)) + 1e-12)
    w = int(length / 0.5)
    best = None
    for i in range(0, fr - w, int(hop / 0.5)):
        seg = db[i:i + w]
        if seg.min() < -32:
            continue
        score = float(seg.std()) + abs(float(seg.mean()) + 18) * 0.35 + max(0.0, float(seg.max()) + 10) * 0.5
        if best is None or score < best[0]:
            best = (score, i * 0.5, float(seg.mean()), float(seg.std()))
    return best


def loop(x, sr, length, xfade):
    """Bucle sin costuras de `length` s (x debe durar length + xfade) con margen periódico a cada lado."""
    L, X, M = int(length * sr), int(xfade * sr), int(MARGIN * sr)
    a = x[:L].copy()
    t = np.linspace(0, np.pi / 2, X)[:, None]
    a[:X] = x[:X] * np.sin(t) + x[L:L + X] * np.cos(t)   # el final enlaza con el principio (fundido de igual potencia)
    return np.concatenate([a[L - M:], a, a[:M]])


def write(name, x, sr, meta):
    os.makedirs(OUT, exist_ok=True)
    p = os.path.join(OUT, name + ".mp3")
    sf.write(p, np.clip(x, -1, 1), sr, format="MP3", subtype="MPEG_LAYER_III", compression_level=LEVEL, bitrate_mode="CONSTANT")
    meta[name] = round(len(x) / sr, 3)
    print(f"  {name:8} {len(x) / sr:5.1f} s  {os.path.getsize(p) // 1024:4d} KB  rms {rms_db(x):6.1f} dB")


def main():
    meta = {}
    amb, sr = load("ambience")
    best = steadiest(amb, sr, 34.0)
    t0 = best[1]
    print(f"ambiente: ventana {t0:.1f}–{t0 + 34:.1f} s (media {best[2]:.1f} dB, desviación {best[3]:.2f})")
    a = loop(cut(amb, sr, t0, t0 + 34.0), sr, 32.0, 2.0)
    write("amb", norm_rms(a, -20.0, -3.0), sr, meta)

    goal, sr = load("goal")
    # tomas 1 y 3 de la grabación: estallido inmediato, unos segundos arriba y la grada que se va calmando
    write("goal1", norm_peak(fade(cut(goal, sr, 0.0, 11.0), sr, 0.03, 3.0), -1.0), sr, meta)
    write("goal2", norm_peak(fade(cut(goal, sr, 37.5, 49.0), sr, 0.03, 3.0), -1.0), sr, meta)

    miss, sr = load("missed")
    # Ocasiones falladas: solo el «uyyy», sin aplausos.
    for name, t0, t1 in [("ooh1", 37.5, 43.0), ("ooh2", 45.0, 49.5), ("ooh3", 0.0, 6.5)]:
        write(name, norm_peak(fade(cut(miss, sr, t0, t1), sr, 0.03, 1.4), -2.0), sr, meta)

    # Pitidos del árbitro: uno al inicio, dos al descanso y tres al final (costumbre, no regla obligatoria).
    ref, rsr = load("referee")
    applause, apsr = load("applause")
    from scipy.signal import resample_poly
    from math import gcd
    def at_rate(x, source):
        d = gcd(sr, source)
        return resample_poly(x, sr // d, source // d, axis=0) if sr != source else x
    ref = norm_peak(at_rate(ref, rsr), -3.0)
    applause = at_rate(applause, apsr)
    # Superposición de varias tomas desplazadas para una grada más poblada, no aplausos aislados.
    n = int(8.5 * sr)
    crowd = np.zeros((n, 2), dtype=np.float32)
    for offset, shift, scale in [(0, 0, 1), (0.24, 1.1, 0.7), (0.65, 2.2, 0.6)]:
        pos = int(offset * sr)
        layer = np.roll(applause, int(shift * sr), axis=0)
        take = min(len(layer), n - pos)
        crowd[pos:pos + take] += layer[:take] * scale
    crowd = norm_rms(fade(crowd, sr, 0.45, 1.8), -14.5, -2.0)
    def whistles(count):
        out = np.zeros((int((count * 0.78 + 0.1) * sr), 2), dtype=np.float32)
        for i in range(count):
            pos = int(i * 0.78 * sr)
            out[pos:pos + len(ref)] += ref
        return out
    write("refstart", whistles(1), sr, meta)
    half = whistles(2)
    end = whistles(3)
    write("refhalf", half, sr, meta)
    write("refend", end, sr, meta)
    # Todo en un clip para respetar pausa y silencio sin temporizadores asíncronos.
    offset = int(2.35 * sr)
    winner = np.zeros((offset + len(crowd), 2), dtype=np.float32)
    winner[:len(end)] += end
    winner[offset:] += crowd
    write("endwin", winner, sr, meta)

    exc, sr = load("excited")
    # tensión: la grada que se va levantando mientras llega la jugada (subida de −37 a −17 dB en 4 s, toma 6)
    write("rise", norm_peak(fade(cut(exc, sr, 50.0, 55.0), sr, 0.35, 0.6), -3.0), sr, meta)

    wh, sr = load("whistling")
    bo, sr2 = load("booing")
    assert sr == sr2
    w = cut(wh, sr, 1.5, 9.5)
    b = cut(bo, sr, 1.5, 9.5)
    w = w * (10 ** ((-17.0 - rms_db(w)) / 20))   # los silbidos mandan («¡fuera, fuera!»), el abucheo da cuerpo
    b = b * (10 ** ((-24.0 - rms_db(b)) / 20))
    write("whistle", norm_peak(fade(w + b, sr, 0.4, 1.6), -3.0), sr, meta)

    meta["loopStart"] = MARGIN
    meta["loopEnd"] = round(MARGIN + 32.0, 3)
    json.dump(meta, open(os.path.join(OUT, "sounds.json"), "w"), indent=1)
    tot = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT) if f.endswith(".mp3"))
    print(f"total {tot // 1024} KB")


if __name__ == "__main__":
    main()

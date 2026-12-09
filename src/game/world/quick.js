// Simulador rápido (Poisson) para los partidos que no se juegan con el motor completo:
// goleadores y asistentes ponderados por posición y media, prórroga y penaltis en eliminatorias.
import { rand, poisson } from '../utils'
import { clubRating } from './squads'
import { matchRating } from '../rotation'

export const QUICK = { BASE: 1.16, SCALE: 24, HOME: 1.14, AWAY: 0.9, PEN: 0.15 }

function pickW(list) {
  let tot = 0
  for (const [, w] of list) tot += w
  let r = rand() * tot
  for (const [id, w] of list) { r -= w; if (r <= 0) return id }
  return list.length ? list[list.length - 1][0] : null
}

export function quickXG(st, h, a, neutral = false, sides = null) {
  const H = sides ? sides[0] : clubRating(st, h), A = sides ? sides[1] : clubRating(st, a)
  const hf = neutral ? 1.02 : QUICK.HOME, af = neutral ? 1.02 : QUICK.AWAY
  const lh = QUICK.BASE * Math.exp((H.att - A.def) / QUICK.SCALE) * hf + QUICK.PEN
  const la = QUICK.BASE * Math.exp((A.att - H.def) / QUICK.SCALE) * af + QUICK.PEN
  return { lh: Math.min(lh, 6), la: Math.min(la, 6), H, A }
}

function goalsFor(R, n, side, from = 1, to = 90) {
  const out = []
  for (let i = 0; i < n; i++) {
    const pid = pickW(R.scorers)
    if (pid == null) continue
    let assist = 0
    const pen = rand() < 0.1 ? 1 : 0
    if (!pen && rand() < 0.74) assist = pickW(R.assisters.filter(([id]) => id !== pid)) || 0
    out.push([side, pid, assist, from + Math.floor(rand() * (to - from + 1)), pen, 0])
  }
  return out
}

// Las mismas probabilidades de faltas y tarjetas del motor completo, sin subir su frecuencia.
// Se conservan los jugadores y minutos para informes, sanciones y para no atribuir goles al expulsado.
const FOUL_WEIGHTS = { CT: 2.2, MCD: 2.4, LI: 1.6, LD: 1.6, MC: 1.6, MI: 1.2, MD: 1.2, MP: 1, EI: 0.9, ED: 0.9, DC: 1.1, SD: 1, PO: 0.1 }
export function quickCards(st, sides) {
  const cards = [], yellows = [new Set(), new Set()], dismissed = [new Set(), new Set()]
  for (let minute = 1; minute <= 90; minute++) for (let side = 0; side < 2; side++) {
    if (rand() >= 11.5 / 90) continue
    const eligible = sides[side].xi.filter((pid) => st.players[pid] && !dismissed[side].has(pid))
    if (!eligible.length) continue
    const pid = pickW(eligible.map((id) => [id, FOUL_WEIGHTS[st.players[id].pos] ?? 1]))
    if (rand() < 0.003) { cards.push([side, pid, 'R', minute]); dismissed[side].add(pid); continue }
    const already = yellows[side].has(pid)
    if (rand() < (already ? 0.055 : 0.165)) {
      if (already) { cards.push([side, pid, 'YR', minute]); dismissed[side].add(pid) }
      else { yellows[side].add(pid); cards.push([side, pid, 'Y', minute]) }
    }
  }
  return cards
}

function availableRating(R, cards, side, minute) {
  const sent = new Set(cards.filter((c) => c[0] === side && c[3] <= minute && (c[2] === 'R' || c[2] === 'YR')).map((c) => c[1]))
  return { ...R, att: R.att - 4.6 * sent.size, def: R.def - 5 * sent.size, scorers: R.scorers.filter(([id]) => !sent.has(id)), assisters: R.assisters.filter(([id]) => !sent.has(id)), missing: sent.size }
}

// Tasas por tramo con el mismo castigo de fuerza por jugador menos que el motor completo.
export function quickGoalRates(lh, la, hMissing, aMissing) {
  return [lh * Math.exp((-4.6 * hMissing + 5 * aMissing) / 24), la * Math.exp((-4.6 * aMissing + 5 * hMissing) / 24)]
}

function shootout(H, A) {
  const conv = (R) => 0.74 + (R.avg - 70) * 0.004
  let h = 0, a = 0
  for (let k = 0; k < 5; k++) {
    if (rand() < conv(H)) h++
    if (rand() < conv(A)) a++
    const left = 4 - k
    if (h > a + left || a > h + left) break
  }
  let guard = 0
  while (h === a && guard++ < 20) { if (rand() < conv(H)) h++; if (rand() < conv(A)) a++ }
  if (h === a) { if (rand() < 0.5) h++; else a++ }
  return [h, a]
}

// Prórroga y penaltis si la eliminatoria sigue igualada (r: resultado compacto ya registrado a 90')
// agg: goles previos de la eliminatoria [local, visitante] desde el punto de vista del local de f
export function extraTime(st, f, r, agg, sides = null) {
  // «pens»: prórroga y penaltis · «etseed»: prórroga y, si sigue el empate, pasa el mejor clasificado (sin penaltis) ·
  // «pk»: penaltis directamente, sin prórroga (Carabao Cup)
  if (f.ko !== 'pens' && f.ko !== 'etseed' && f.ko !== 'pk') return r
  const th = r.hs + (agg ? agg[0] : 0), ta = r.as + (agg ? agg[1] : 0)
  if (th !== ta) return r
  const { lh, la, H, A } = quickXG(st, f.h, f.a, !!f.neutral, sides)
  if (f.ko === 'pk') { r.pens = shootout(H, A); return r }
  r.hs90 = r.hs; r.as90 = r.as
  const eh = poisson(lh * 0.3), ea = poisson(la * 0.3)
  const g = [...goalsFor(H, eh, 0, 91, 120), ...goalsFor(A, ea, 1, 91, 120)]
  for (const x of g) x[5] = 2 // gol en la prórroga (se muestra «105'», no «90+15'»)
  r.g = [...(r.g || []), ...g].sort((x, y) => x[3] - y[3])
  r.hs += eh; r.as += ea; r.et = 1
  if (th + eh === ta + ea && f.ko === 'pens') r.pens = shootout(H, A)
  return r
}

// Los clubes de la CPU rotan (descansos, suplentes en la copa…): cada lado juega con su once del día
export function quickSim(st, f, { agg = null } = {}) {
  const sides = [matchRating(st, f, f.h), matchRating(st, f, f.a)]
  const { lh, la, H, A } = quickXG(st, f.h, f.a, !!f.neutral, sides)
  const cards = quickCards(st, sides)
  const times = [...new Set([1, ...cards.filter((c) => c[2] === 'R' || c[2] === 'YR').map((c) => Math.min(91, c[3] + 1)), 91])].sort((a, b) => a - b)
  const g = []
  for (let i = 0; i < times.length - 1; i++) {
    const from = times[i], to = times[i + 1] - 1, share = (to - from + 1) / 90
    const h = availableRating(H, cards, 0, from - 1), a = availableRating(A, cards, 1, from - 1)
    const [hRate, aRate] = quickGoalRates(lh, la, h.missing, a.missing)
    g.push(...goalsFor(h, poisson(hRate * share), 0, from, to), ...goalsFor(a, poisson(aRate * share), 1, from, to))
  }
  g.sort((x, y) => x[3] - y[3])
  const res = { hs: g.filter((x) => x[0] === 0).length, as: g.filter((x) => x[0] === 1).length, g, q: 1 }
  if (cards.length) res.c = cards
  const endH = availableRating(H, cards, 0, 90), endA = availableRating(A, cards, 1, 90)
  // Los expulsados tampoco pueden marcar o asistir en la prórroga.
  extraTime(st, f, res, agg, [endH, endA])
  return { res, H, A }
}

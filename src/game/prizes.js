// Premios de fin de temporada: dinero según la posición final en la liga (y el nivel de la categoría), la ronda a la que
// se llega en la copa y la supercopa del país y en las competiciones continentales y mundiales.
// Se cobran al acabar la temporada y van directos al presupuesto de fichajes: el del usuario, en ese momento; el de los
// clubes de la CPU, al empezar la temporada siguiente (junto a lo que les da su directiva).
import { CLUB_BASE, LEAGUE_BY_ID, LEAGUES_BY_COUNTRY, COUNTRIES } from './world/data'
import { finalTable, groupRows, groupRanked, coefRanking } from './world/season'
import { fixturesOfComp } from './world/comps'

// Redondeo «de premio» (1,25M, 380K, 45K…)
export function prizeRound(v) {
  if (!(v > 0)) return 0
  if (v >= 1e7) return Math.round(v / 1e5) * 1e5
  if (v >= 1e6) return Math.round(v / 5e4) * 5e4
  if (v >= 1e5) return Math.round(v / 5e3) * 5e3
  return Math.round(v / 1e3) * 1e3
}

// Nivel económico de cada categoría: la mediana del presupuesto de sus clubes (datos base). Nunca pasa del 70 % de la
// categoría superior del mismo país, así que bajar de categoría siempre significa cobrar menos.
let SCALE = null
export function leagueScale(lid) {
  if (!SCALE) {
    SCALE = new Map()
    const by = new Map()
    for (const c of Object.values(CLUB_BASE)) {
      if (!c.league || !(c.budget > 0)) continue
      if (!by.has(c.league)) by.set(c.league, [])
      by.get(c.league).push(c.budget)
    }
    for (const list of Object.values(LEAGUES_BY_COUNTRY)) {
      let prev = Infinity
      for (const L of list) {
        const b = (by.get(L.id) || []).sort((x, y) => x - y)
        let med = b.length ? (b.length % 2 ? b[(b.length - 1) / 2] : (b[b.length / 2 - 1] + b[b.length / 2]) / 2) : prev * 0.5
        if (!Number.isFinite(med)) med = 2e5
        med = Math.max(1.5e4, Math.min(med, prev * 0.7))
        SCALE.set(L.id, med)
        prev = med
      }
    }
  }
  return SCALE.get(lid) || 1e5
}
// Nivel de la primera categoría de un país (para la copa y la supercopa, que pagan igual a todos sus clubes)
export const countryScale = (code) => leagueScale((LEAGUES_BY_COUNTRY[code] || [])[0]?.id)

// Liga: premio mayor para todos; campeón ≈6 veces el nivel de la categoría y último 1,3 (en curva).
export function leagueShare(pos, n, champ = pos === 1) {
  const x = n > 1 ? Math.max(0, (n - pos) / (n - 1)) : 1
  return 1.3 + 3.7 * Math.pow(x, 1.45) + (champ ? 1 : 0)
}
export const leagueAmount = (lid, pos, n, champ) => prizeRound(leagueScale(lid) * leagueShare(pos, n, champ))
// Una prima sustancial y común para todos los clubes de la misma categoría.
export const objectiveBonus = (lid) => prizeRound(leagueScale(lid) * 2.4)

// Copa del país (parte del nivel de su primera categoría): campeón, finalista, semifinales, cuartos, octavos,
// dieciseisavos… y cada ronda anterior, la mitad
const CUP_SHARE = [0.18, 0.1, 0.055, 0.03, 0.016]
export function cupShare(fromEnd, champion) {
  if (champion) return 0.3
  if (fromEnd < CUP_SHARE.length) return CUP_SHARE[fromEnd]
  return 0.016 * Math.pow(0.5, fromEnd - CUP_SHARE.length + 1)
}
// Supercopa del país: por jugarla, por llegar a la final (si es a cuatro) y por ganarla
const SUPER_SHARE = { part: 0.03, final: 0.02, title: 0.04 }
// Se aplica igual a copas nacionales, supercopas y todos los torneos internacionales.
export const CUP_MULTIPLIER = 4

// Competiciones continentales y mundiales: cuantías base del juego, aumentadas por COPA_MULTIPLIER al pagarlas:
// q = eliminado en las rondas previas, lp = fase de grupos o fase liga, win/draw = por partido de esa fase,
// part = por participar (las que son solo eliminatorias), ko = por llegar a cada ronda, title = por ser campeón
const KO = (r16, qf, sf, f, po = 0) => ({ 'Play-off': po, 'Octavos de final': r16, 'Cuartos de final': qf, Semifinales: sf, Final: f })
export const CONT_PRIZE = {
  UCL: { q: 1.5e6, lp: 9.3e6, win: 1.05e6, draw: 0.35e6, ko: KO(5.5e6, 6.25e6, 7.5e6, 9.25e6, 0.5e6), title: 3.25e6 },
  UEL: { q: 0.5e6, lp: 2.15e6, win: 0.225e6, draw: 0.075e6, ko: KO(0.875e6, 1.25e6, 2e6, 3.5e6, 0.25e6), title: 3e6 },
  UECL: { q: 0.3e6, lp: 1.6e6, win: 0.2e6, draw: 0.065e6, ko: KO(0.4e6, 0.65e6, 1e6, 1.75e6, 0.15e6), title: 1e6 },
  LIB: { q: 0.4e6, lp: 1.5e6, win: 0.165e6, ko: KO(0.625e6, 0.85e6, 1.15e6, 3.5e6), title: 8e6 },
  SUD: { q: 0.15e6, lp: 0.45e6, win: 0.05e6, ko: KO(0.25e6, 0.3e6, 0.4e6, 1e6, 0.1e6), title: 3.25e6 },
  AFC: { q: 0.1e6, lp: 0.4e6, win: 0.05e6, draw: 0.015e6, ko: KO(0.35e6, 0.5e6, 0.75e6, 1.25e6), title: 5e6 },
  CAF: { q: 0.05e6, lp: 0.35e6, win: 0.04e6, draw: 0.01e6, ko: KO(0, 0.45e6, 0.6e6, 1e6), title: 2e6 },
  CCC: { part: 0.25e6, ko: KO(0, 0.25e6, 0.4e6, 0.6e6), title: 2.5e6 },
  USC: { part: 2e6, title: 1e6 },
  RECOPA: { part: 0.75e6, title: 0.75e6 },
  INTERCONT: { part: 2e6, ko: { Final: 2e6 }, title: 3e6 },
  CWC: { lp: 8e6, win: 1e6, draw: 0.5e6, ko: KO(3.75e6, 6.5e6, 10.5e6, 15e6), title: 5e6 },
}

// Recorrido de cada club en una competición (solo partidos jugados): fase y ronda más avanzadas, victorias y empates en
// las fases de grupos o de liga y rondas de eliminatoria disputadas
function runs(st, comp) {
  const m = new Map()
  for (const f of fixturesOfComp(st, comp.id)) {
    if (!f.r) continue
    const s = comp.stages[f.stage]
    if (!s) continue
    const r = f.round ?? 0
    for (const id of [f.h, f.a]) {
      if (id == null) continue
      let e = m.get(id)
      if (!e) m.set(id, (e = { s: -1, r: -1, w: 0, d: 0, ko: new Set(), main: false }))
      if (f.stage > e.s || (f.stage === e.s && r > e.r)) { e.s = f.stage; e.r = r }
      if (s.type === 'rr' || s.type === 'swiss') {
        e.main = true
        const gf = id === f.h ? f.r.hs : f.r.as, ga = id === f.h ? f.r.as : f.r.hs
        if (gf > ga) e.w++
        else if (gf === ga) e.d++
      } else if (s.type === 'ko') {
        e.main = true
        const name = s.rounds?.[r]?.name
        if (name) e.ko.add(name)
      }
    }
  }
  return m
}
const lower = (s) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : '')
// Hasta dónde llegó (texto): «campeón», «subcampeón», «cuartos de final», «fase liga (3 victorias y 2 empates)»…
function reachedText(comp, e, champ) {
  if (champ) return 'campeón'
  const s = comp.stages[e.s]
  if (!s) return ''
  if (s.type === 'ko' || s.type === 'ladder') {
    const name = s.rounds?.[e.r]?.name || s.name
    if (name === 'Final' && e.s === lastBracket(comp)) return 'subcampeón'
    if (comp.id === 'INTERCONT') return 'eliminado antes de la final' // rondas con nombres largos (Derbi de las Américas…)
    return lower(name)
  }
  const wd = [e.w ? `${e.w} ${e.w === 1 ? 'victoria' : 'victorias'}` : '', e.d ? `${e.d} ${e.d === 1 ? 'empate' : 'empates'}` : ''].filter(Boolean).join(' y ')
  return `${lower(s.name)}${wd ? ` (${wd})` : ''}`
}
function lastBracket(comp) {
  for (let i = comp.stages.length - 1; i >= 0; i--) if (comp.stages[i].type === 'ko' || comp.stages[i].type === 'ladder') return i
  return -1
}
const isChamp = (comp, id) => comp.champion === id || (comp.champions || []).includes(id)

// Posición final de cada club en su liga (en las categorías por grupos, dentro de su grupo). El campeón cobra como
// primero aunque el título se decida en un play-off.
function leagueRanks(st, comp) {
  const L = LEAGUE_BY_ID[comp.league || comp.id]
  const out = new Map()
  const rr = comp.stages.find((s) => s.type === 'rr')
  if (groupRanked(L) && rr?.groups?.length > 1) {
    rr.groups.forEach((g, gi) => {
      const rows = groupRows(st, comp, gi)
      rows.forEach((r, i) => out.set(r.id, { pos: i + 1, n: rows.length, group: g.name }))
    })
  } else {
    const rows = finalTable(st, comp)
    rows.forEach((r, i) => out.set(r.id, { pos: i + 1, n: rows.length }))
  }
  // campeón: el de la liga (aunque se decida en un play-off) o el de cada grupo
  if (comp.champion != null && out.has(comp.champion)) Object.assign(out.get(comp.champion), { pos: 1, champ: true })
  for (const id of comp.groupChampions || []) if (out.has(id)) out.get(id).champ = true
  return out
}

// Coeficiente UEFA acumulado al cierre: un suplemento gradual, sin reducir los premios ya existentes.
// Fuera de Europa no existe en el juego un ranking equivalente de países: se mantiene el importe base.
export function countryPrizeFactor(country, ranks) {
  if (COUNTRIES[country]?.conf !== 'UEFA') return 1
  const rank = ranks.get(country)
  if (!Number.isFinite(rank) || rank < 1) return 1
  return 1 + 0.5 * Math.max(0, (55 - rank) / 54)
}

// Premios de toda la temporada: total por club y, para un club (el del usuario), el detalle línea a línea
export function seasonPrizes(st, detailFor = null, objectiveCheck = null) {
  const totals = new Map()
  const lines = []
  const ranks = new Map(st.coefHist ? coefRanking(st).map((r) => [r.code, r.rank]) : [])
  const add = (id, amount, comp, text) => {
    if (!st.clubs[id]) return
    amount = prizeRound(amount * countryPrizeFactor(st.clubs[id].country, ranks))
    if (!(amount > 0)) return
    totals.set(id, (totals.get(id) || 0) + amount)
    if (id === detailFor) lines.push({ comp: comp.id, name: comp.short || comp.name, text, amount })
  }
  for (const cid of st.compOrder) {
    const comp = st.comps[cid]
    if (!comp) continue
    try {
      if (comp.kind === 'league') {
        const L = LEAGUE_BY_ID[comp.league || comp.id]
        if (!L) continue
        for (const [id, r] of leagueRanks(st, comp)) {
          const text = `${r.champ ? 'campeón' : `${r.pos}.º de ${r.n}`}${r.group ? ` · ${r.group}` : ''}`
          add(id, leagueScale(L.id) * leagueShare(r.pos, r.n, !!r.champ), comp, text)
          if (objectiveCheck?.(id, r)) add(id, objectiveBonus(L.id), comp, 'Bonus por objetivo cumplido')
        }
      } else if (comp.kind === 'cup' || comp.kind === 'super') {
        const S = countryScale(comp.country)
        const last = lastBracket(comp)
        for (const [id, e] of runs(st, comp)) {
          const champ = isChamp(comp, id)
          const s = comp.stages[e.s]
          const fromEnd = e.s === last && s?.rounds ? s.rounds.length - 1 - e.r : 9
          let v
          // la copa de la liga (Carabao Cup) reparte bastante menos que la copa
          if (comp.kind === 'cup') v = S * cupShare(fromEnd, champ) * (comp.lc ? 0.4 : 1)
          else v = S * (SUPER_SHARE.part + (fromEnd === 0 || champ ? SUPER_SHARE.final : 0) + (champ ? SUPER_SHARE.title : 0))
          add(id, v * CUP_MULTIPLIER, comp, reachedText(comp, e, champ))
        }
      } else if (comp.kind === 'cont' || comp.kind === 'intl') {
        const P = CONT_PRIZE[comp.id] || CONT_PRIZE[comp.family]
        if (!P) continue
        for (const [id, e] of runs(st, comp)) {
          const champ = isChamp(comp, id)
          let v = P.part || 0
          v += e.main ? (P.lp || 0) : (P.q || 0)
          v += e.w * (P.win || 0) + e.d * (P.draw || 0)
          if (P.ko) for (const name of e.ko) v += P.ko[name] || 0
          if (champ) v += P.title || 0
          add(id, v * CUP_MULTIPLIER, comp, e.main || P.part ? reachedText(comp, e, champ) : 'rondas previas')
        }
      }
    } catch (err) {
      console.warn('Premios', cid, err)
    }
  }
  return { totals, lines }
}

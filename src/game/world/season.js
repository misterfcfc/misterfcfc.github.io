// Temporada del «Mundo»: ligas con su formato real, play-offs de ascenso, competiciones
// continentales (fases previas, fase liga suiza, grupos, eliminatorias) y coeficientes UEFA.
import fxData from '../../data/fixtures.json'
import { LEAGUES, LEAGUE_BY_ID, SEASON1, COEF_BASE, COUNTRIES, lowerLeague, upperLeague, LEAGUES_BY_COUNTRY } from './data'
import { contDates, leaguePool, pickDates, afterDates, addD } from './calendar'
import {
  GL, addFixture, scheduleRR, rrRounds, groupTable, combinedTable, createKORound, resolveTie, drawPairs, drawGroups,
  ladderPlan, swissSchedule, partialSchedule, makeTie, fixturesOfComp, fixturesOfClub, shuffle,
} from './comps'
import { ratingValue, squadSize } from './squads'
import { rand } from '../utils'
import { reportIssue, safeStep } from '../issues'
import { buildCups, CUP_ENTRANTS, cupPairs, cupRoundDates, upgradeCups, addLeagueCups } from './cups'
import { buildNational, NT_ENTRANTS } from './nations'
// Participantes que solo se conocen cuando empieza la fase (Mundial de Clubes, fases finales de selecciones…)
const ENTRANTS = { ...CUP_ENTRANTS, ...NT_ENTRANTS }

// ───────────── Competiciones continentales ─────────────
export const CONT = {
  UCL: { id: 'UCL', name: 'UEFA Champions League', short: 'Champions League', abbr: 'UCL', conf: 'UEFA', level: 1 },
  UEL: { id: 'UEL', name: 'UEFA Europa League', short: 'Europa League', abbr: 'UEL', conf: 'UEFA', level: 2 },
  UECL: { id: 'UECL', name: 'UEFA Conference League', short: 'Conference League', abbr: 'UECL', conf: 'UEFA', level: 3 },
  LIB: { id: 'LIB', name: 'CONMEBOL Libertadores', short: 'Libertadores', abbr: 'LIB', conf: 'CONMEBOL', level: 1 },
  SUD: { id: 'SUD', name: 'CONMEBOL Sudamericana', short: 'Sudamericana', abbr: 'SUD', conf: 'CONMEBOL', level: 2 },
  CCC: { id: 'CCC', name: 'Copa de Campeones de la CONCACAF', short: 'Concachampions', abbr: 'CCC', conf: 'CONCACAF', level: 1 },
  AFC: { id: 'AFC', name: 'AFC Champions League Elite', short: 'Champions de Asia', abbr: 'ACLE', conf: 'AFC', level: 1 },
  CAF: { id: 'CAF', name: 'CAF Champions League', short: 'Champions de África', abbr: 'CAFCL', conf: 'CAF', level: 1 },
}
export const CONT_IDS = Object.keys(CONT)
const DROP_TO = { UCL: 'UEL', UEL: 'UECL', LIB: 'SUD' }
export const CONT_BY_CONF = { UEFA: ['UCL', 'UEL', 'UECL'], CONMEBOL: ['LIB', 'SUD'], CONCACAF: ['CCC'], AFC: ['AFC'], CAF: ['CAF'] }

// Desempate por enfrentamientos directos (resto: diferencia de goles)
const H2H = new Set(['ESP', 'ITA', 'POR', 'TUR', 'GRE', 'CYP', 'ROU', 'BEL', 'SUI', 'AUT', 'ARG', 'BRA'])
const WEST = new Set(['KSA', 'QAT', 'UAE', 'IRN', 'IRQ', 'UZB', 'JOR', 'OMA', 'KUW', 'BHR', 'SYR', 'IND', 'TJK', 'TKM', 'LBN', 'PLE', 'YEM'])

const rating = (st) => (id) => ratingValue(st, id)
const confOf = (st, id) => st.clubs[id]?.conf || COUNTRIES[st.clubs[id]?.country]?.conf
const topLeagueOf = (code) => (LEAGUES_BY_COUNTRY[code] || [])[0] || null
export const seasonLabel = (Y) => `${Y}/${String((Y + 1) % 100).padStart(2, '0')}`

// ───────────── Plazas UEFA según el ranking de asociaciones ─────────────
export function uefaPlaces(rank) {
  if (rank <= 5) return [4, 2, 1]
  if (rank === 6) return [3, 2, 1]
  if (rank <= 10) return [2, 2, 1]
  if (rank <= 15) return [2, 1, 2]
  if (rank <= 33) return [1, 1, 2]
  if (rank <= 50) return [1, 0, 3]
  if (rank <= 54) return [1, 0, 2]
  return [0, 0, 1]
}
const uclDirect = (rank) => (rank <= 4 ? 4 : rank === 5 ? 3 : rank === 6 ? 2 : rank <= 11 ? 1 : 0)
const uelDirect = (rank) => (rank <= 6 ? 2 : rank <= 12 ? 1 : 0)
const ueclDirect = (rank) => (rank <= 6 ? 1 : 0)

// Plazas fijas del resto de confederaciones (por país)
export const QUOTAS = {
  LIB: { BRA: 7, ARG: 6, COL: 4, CHI: 4, PER: 4, URU: 4, ECU: 4, PAR: 4, BOL: 4, VEN: 4 },
  SUD: { BRA: 6, ARG: 6, COL: 4, CHI: 4, PER: 4, URU: 4, ECU: 4, PAR: 4, BOL: 4, VEN: 4 },
  AFC_W: { KSA: 4, QAT: 2, UAE: 2, IRN: 2, UZB: 1, IRQ: 1 },
  AFC_E: { JPN: 4, KOR: 3, CHN: 2, AUS: 1, THA: 1, MAS: 1 },
  CAF: { RSA: 2, EGY: 2, MAR: 2, TUN: 2, ALG: 2 },
  CCC: { MEX: 6, USA: 5, CAN: 1, CRC: 1, HON: 1, GUA: 1, SLV: 1 },
}

// ───────────── Coeficientes ─────────────
export function initCoefficients(st) {
  st.coefHist = {}
  for (const row of COEF_BASE) st.coefHist[row.code] = row.seasons.slice()
}
// Coeficientes rotos en una partida (un caso raro): se rehacen con lo que se pueda salvar (si no, con los del principio)
export function repairCoefficients(st) {
  if (!st.coefHist || typeof st.coefHist !== 'object' || Array.isArray(st.coefHist)) { initCoefficients(st); return 1 }
  let n = 0
  const ok = (v) => typeof v === 'number' && Number.isFinite(v)
  for (const row of COEF_BASE) {
    const h = st.coefHist[row.code]
    if (!Array.isArray(h)) { st.coefHist[row.code] = row.seasons.slice(); n++ } else if (!h.every(ok)) { st.coefHist[row.code] = h.map((v) => (ok(v) ? v : 0)); n++ }
  }
  for (const code of Object.keys(st.coefHist)) if (!Array.isArray(st.coefHist[code])) { delete st.coefHist[code]; n++ }
  return n
}
export function coefCurrent(st, code) {
  const c = st.coefSeason?.[code]
  return c && c.n ? Math.floor((c.pts / c.n) * 1000) / 1000 : 0
}
// Coeficiente a 5 años: 4 últimas temporadas cerradas + la actual
export function coefTotal(st, code) {
  const h = st.coefHist[code] || []
  return h.slice(-4).reduce((a, b) => a + b, 0) + coefCurrent(st, code)
}
// move: puestos que ha subido (+) o bajado (−) desde que empezó la temporada, respecto al
// ranking del primer día de la temporada (st.coefStart, que se guarda al crearla). Partidas de antes, sin ese dato: el
// de las cuatro temporadas cerradas
function coefRows(st) {
  return Object.keys(st.coefHist).map((code) => ({ code, total: coefTotal(st, code), cur: coefCurrent(st, code), hist: (st.coefHist[code] || []).slice(-4) }))
    .sort((a, b) => b.total - a.total || b.cur - a.cur)
}
export function coefRanking(st) {
  const rows = coefRows(st)
  let base = st.coefStart?.y === st.seasonYear ? st.coefStart.ranks : null
  if (!base) {
    const startSum = (code) => (st.coefHist[code] || []).slice(-4).reduce((a, b) => a + b, 0)
    base = Object.fromEntries(Object.keys(st.coefHist).sort((a, b) => startSum(b) - startSum(a)).map((code, i) => [code, i + 1]))
  }
  return rows.map((r, i) => ({ ...r, rank: i + 1, places: uefaPlaces(i + 1), move: (base[r.code] || i + 1) - (i + 1) }))
}
// Las dos plazas extra se deciden por el coeficiente de ESTA temporada, no por el total de cinco años.
// Sin puntos aún no hay líderes: no adjudicar plazas por el orden arbitrario de los países empatados a cero.
export function europeanPerformanceRanking(st) {
  return Object.keys(st.coefHist || {}).map((code) => ({ code, value: coefCurrent(st, code) }))
    .filter((r) => r.value > 0 && (st.coefSeason?.[r.code]?.n || 0) > 0)
    .sort((a, b) => b.value - a.value || coefTotal(st, b.code) - coefTotal(st, a.code) || a.code.localeCompare(b.code))
}
export function europeanPerformanceSpots(st) {
  return new Set(europeanPerformanceRanking(st).slice(0, 2).map((r) => r.code))
}
function snapshotCoefStart(st) {
  st.coefStart = { y: st.seasonYear, ranks: Object.fromEntries(coefRows(st).map((r, i) => [r.code, i + 1])) }
}
const UEFA_IDS = new Set(['UCL', 'UEL', 'UECL'])
const KO_BONUS = { UCL: 1.5, UEL: 1, UECL: 0.5 }
// Bonus por puesto en la fase liga (sistema 2024-…)
export function lpBonus(id, pos) {
  if (id === 'UCL') return pos <= 8 ? 10 + 0.25 * (9 - pos) : pos <= 24 ? 0.25 * (25 - pos) : 0
  if (id === 'UEL') return pos <= 24 ? 0.25 * (25 - pos) : 0
  if (id === 'UECL') return pos <= 8 ? 2 + 0.25 * (9 - pos) : pos <= 24 ? 0.125 * (25 - pos) : 0
  return 0
}
// Puntos de coeficiente de un partido continental (2 victoria, 1 empate; la mitad en las previas)
export function contMatchCoef(st, f) {
  const comp = st.comps[f.comp]
  if (!comp || !UEFA_IDS.has(comp.id) || !f.r) return
  const half = comp.stages[f.stage]?.type === 'ladder' ? 0.5 : 1
  const { hs, as } = f.r
  if (hs > as) addCoefPoints(st, f.h, 2 * half)
  else if (hs < as) addCoefPoints(st, f.a, 2 * half)
  else { addCoefPoints(st, f.h, half); addCoefPoints(st, f.a, half) }
}
export function addCoefPoints(st, clubId, pts) {
  const code = st.clubs[clubId]?.country
  if (!code || !st.coefSeason) return
  const c = st.coefSeason[code] || (st.coefSeason[code] = { pts: 0, n: 0, clubs: [] })
  c.pts += pts
  st.clubCoef = st.clubCoef || {}
  st.clubCoef[clubId] = (st.clubCoef[clubId] || 0) + pts
}
function registerCoefClubs(st, ids) {
  for (const id of ids) {
    const code = st.clubs[id]?.country
    if (!code || COUNTRIES[code]?.conf !== 'UEFA') continue
    const c = st.coefSeason[code] || (st.coefSeason[code] = { pts: 0, n: 0, clubs: [] })
    if (!c.clubs.includes(id)) { c.clubs.push(id); c.n++ }
  }
}

// ───────────── Construcción de la temporada ─────────────
// Formato vigente en la temporada Y: L.formats = [{ from: 2027, phases, final, … }] sustituye al formato base desde esa
// temporada (p. ej. la Liga FUTVE cambia los cuadrangulares por eliminatorias en 2027)
export function leagueFormat(L, Y) {
  let out = L
  for (const f of L?.formats || []) if (Y >= f.from) out = { ...out, ...f }
  return out
}

export function buildSeason(st, Y, { first = false, start = null, entrants = null, prev = null } = {}) {
  st.seasonYear = Y
  st.fixtures = []
  st.fxSeq = 0
  st.comps = {}
  st.compOrder = []
  st.coefSeason = {}
  st.clubCoef = {}
  // cada competición se monta por separado: si una falla (un caso raro que no se había previsto), se quita entera con sus
  // partidos y la temporada sigue con todas las demás (nadie se queda sin poder empezar la temporada)
  for (const L of LEAGUES) {
    const teams = Object.values(st.clubs).filter((c) => c.league === L.id).map((c) => c.id)
    if (teams.length < 2) continue
    buildSafe(st, `liga ${L.id}`, () => buildLeague(st, leagueFormat(L, Y), Y, teams, { real: first && L.id === 'ESP1' }))
  }
  for (const L of LEAGUES) if (L.up?.playoff && st.comps[L.id]) buildSafe(st, `play-off ${L.id}`, () => buildPO(st, L))
  for (const L of LEAGUES) if (L.down?.playout && st.comps[L.id]) buildSafe(st, `play-out ${L.id}`, () => buildPL(st, L))
  for (const L of LEAGUES) if (L.euroPlayoff && st.comps[L.id]) buildSafe(st, `play-off europeo ${L.id}`, () => buildEPO(st, L))
  let ent = entrants
  if (!ent) ent = safeStep('clasificados de la primera temporada', () => season1Entrants(st), {})
  if (!buildSafe(st, 'competiciones continentales', () => buildContinental(st, Y, ent, { start: start || `${Y}-07-01` })) && entrants) {
    // con los clasificados de esta partida no se ha podido: se prueba con los del reparto inicial
    const ent1 = safeStep('clasificados de reserva', () => season1Entrants(st), null)
    if (ent1 && buildSafe(st, 'competiciones continentales (reserva)', () => buildContinental(st, Y, ent1, { start: start || `${Y}-07-01` }))) ent = ent1
  }
  safeStep('coeficientes de los clasificados', () => {
    for (const id of ['UCL', 'UEL', 'UECL']) {
      const e = ent?.[id]
      if (e) registerCoefClubs(st, [...(e.direct || []), ...(e.qual || [])])
    }
  })
  buildSafe(st, 'copas', () => buildCups(st, Y, { first, start: start || `${Y}-07-01`, prev, ent }))
  buildSafe(st, 'selecciones', () => buildNational(st, Y, { first, start: start || `${Y}-07-01` }))
  buildSafe(st, 'pretemporada', () => buildPreseason(st, start || `${Y}-07-01`))
  progressComps(st)
  safeStep('coeficientes al empezar', () => snapshotCoefStart(st))
}
// Monta una o varias competiciones; si algo falla, deshace lo que se hubiera creado a medias (competiciones nuevas y sus
// partidos) y devuelve false
function buildSafe(st, label, fn) {
  const before = new Set(Object.keys(st.comps))
  const nFx = st.fixtures.length
  try {
    fn()
    return true
  } catch (e) {
    reportIssue(`montar ${label}`, e)
    const added = new Set(Object.keys(st.comps).filter((id) => !before.has(id)))
    for (const id of added) delete st.comps[id]
    st.compOrder = st.compOrder.filter((id) => st.comps[id])
    // fuera todos los partidos creados en este paso (también los que se hubieran añadido a otra competición que ya
    // existía: a esa se le vuelven a contar los pendientes)
    if (st.fixtures.length > nFx) {
      const touched = new Set(st.fixtures.slice(nFx).map((f) => f.comp).filter((id) => !added.has(id) && st.comps[id]))
      st.fixtures = st.fixtures.slice(0, nFx)
      for (const id of touched) recountLeft(st, st.comps[id])
    }
    return false
  }
}
// Vuelve a contar los partidos pendientes de cada fase y ronda de una competición (tras quitar partidos)
function recountLeft(st, comp) {
  if (!comp) return
  for (const s of comp.stages || []) { s.left = 0; for (const R of s.rounds || []) R.left = 0 }
  for (const f of st.fixtures) {
    if (f.comp !== comp.id || f.r) continue
    const s = comp.stages[f.stage]
    if (!s) continue
    s.left = (s.left || 0) + 1
    if (f.round != null && s.rounds?.[f.round]) s.rounds[f.round].left = (s.rounds[f.round].left || 0) + 1
  }
}

// ───────────── Pretemporada ─────────────
// Cada club juega tres amistosos antes de que empiece la liga, contra rivales totalmente al azar: de cualquier país y
// categoría, o del suyo (cualquiera). Se juegan tres sábados, a tres, dos y una semana del arranque de las ligas; si un
// club tiene un partido oficial pegado a ese día (previas continentales, copa…), su amistoso se mueve uno o dos días.
// No es una competición: no está en compOrder (no cuenta para el final de temporada), no da títulos, premios ni
// coeficiente, y no cuenta en las estadísticas, las tarjetas ni las sanciones.
export const PRE_ID = 'PRE'
export const isFriendly = (st, f) => st.comps[f?.comp]?.kind === 'friendly'
// primer día de liga de la temporada y fechas de los tres amistosos
export function preseasonDates(st) {
  let first = null
  for (const id of st.compOrder) {
    if (st.comps[id]?.kind !== 'league') continue
    for (const f of fixturesOfComp(st, id)) if (!first || f.date < first) first = f.date
  }
  return first ? { league: first, dates: [21, 14, 7].map((d) => addD(first, -d)) } : null
}
export function buildPreseason(st, from) {
  const pd = preseasonDates(st)
  const dates = pd ? pd.dates.filter((d) => d > from) : []
  if (!dates.length || st.comps[PRE_ID]) return null
  const comp = {
    id: PRE_ID, kind: 'friendly', name: 'Amistosos de pretemporada', short: 'Pretemporada', abbr: 'AMI', rounds: dates.length,
    stages: [{ type: 'friendly', name: 'Pretemporada', status: 'active', left: 0, groups: [] }], done: false,
  }
  st.comps[PRE_ID] = comp
  const ids = Object.values(st.clubs).filter((c) => (c.league || c.guest) && squadSize(st, c.id) >= 11).map((c) => c.id)
  if (ids.length < 2) return comp
  // ¿tiene el club un partido oficial el día antes, ese día o el siguiente?
  const busy = (id, d) => {
    const near = [addD(d, -1), d, addD(d, 1)]
    return fixturesOfClub(st, id).some((f) => f.comp !== PRE_ID && near.includes(f.date))
  }
  const dayFor = (x, y, d) => {
    for (const k of [0, -1, 1, -2, 2]) {
      const dd = addD(d, k)
      if (dd <= from || dd >= pd.league) continue
      if (!busy(x, dd) && !busy(y, dd)) return dd
    }
    return d
  }
  const met = new Set()
  const key = (x, y) => (x < y ? `${x}-${y}` : `${y}-${x}`)
  const game = (x, y, md, d) => {
    met.add(key(x, y))
    const [h, a] = rand() < 0.5 ? [x, y] : [y, x]
    addFixture(st, comp, 0, { md, date: dayFor(x, y, d), h, a })
  }
  dates.forEach((d, r) => {
    // emparejamiento al azar de todos los clubes del mundo (sin repetir rival)
    const left = shuffle(ids)
    while (left.length >= 2) {
      const x = left.pop()
      let k = left.length - 1
      while (k >= 0 && met.has(key(x, left[k]))) k--
      if (k < 0) k = left.length - 1
      const y = left.splice(k, 1)[0]
      game(x, y, r + 1, d)
    }
    // número impar de clubes: el que sobra juega contra otro cualquiera al día siguiente
    if (left.length === 1) {
      const x = left[0]
      let y = x
      while (y === x) y = ids[Math.floor(rand() * ids.length)]
      game(x, y, r + 1, addD(d, 1))
    }
  })
  return comp
}

// ───────────── Ligas ─────────────
// Distancia aproximada (km) entre dos puntos [lat, lon]
function km(a, b) {
  const r = Math.PI / 180
  const dl = (b[0] - a[0]) * r, dn = (b[1] - a[1]) * r
  const h = Math.sin(dl / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dn / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(h))
}
// Reparto por cercanía (grupos regionales): cada recién llegado va al grupo más cercano con plaza libre; se colocan
// primero los que más pierden si no consiguen su grupo preferido. Si el más cercano está lleno y la alternativa queda
// mucho más lejos (islas, Ceuta y Melilla…), el grupo admite uno o dos equipos de más.
function geoAssign(st, groups, loose, flex = false) {
  const pts = (g) => g.teams.map((id) => st.clubs[id].geo).filter(Boolean)
  const centers = groups.map((g) => { const p = pts(g); return p.length ? [p.reduce((a, x) => a + x[0], 0) / p.length, p.reduce((a, x) => a + x[1], 0) / p.length] : null })
  // ligas regionales: región (comunidad autónoma, Land…) presente en cada grupo
  const regs = groups.map((g) => { const c = {}; for (const id of g.teams) { const r = st.clubs[id].reg; if (r) c[r] = (c[r] || 0) + 1 } return c })
  const placed = []
  const withGeo = loose.filter((id) => st.clubs[id].geo && centers.some(Boolean))
  const rest = loose.filter((id) => !withGeo.includes(id))
  const pending = withGeo.slice()
  while (pending.length) {
    let best = null
    for (const id of pending) {
      const g0 = st.clubs[id].geo
      const reg = flex ? st.clubs[id].reg : null
      const own = reg ? groups.map((g, i) => i).filter((i) => (regs[i][reg] || 0) >= 3) : []
      const all0 = groups.map((g, i) => ({ i, d: centers[i] ? km(g0, centers[i]) : 1e9, free: g.size - g.teams.length }))
      let ds = own.length ? all0.filter((x) => own.includes(x.i)) : all0
      // los grupos de su región están llenos del todo: cualquier grupo
      if (own.length && !ds.some((x) => x.free > -3)) ds = all0
      const open = ds.filter((x) => x.free > 0).sort((a, b) => a.d - b.d)
      const all = ds.slice().sort((a, b) => a.d - b.d)
      const near = all[0]
      let pick = open[0] || near
      // ligas regionales sin descensos en el juego (Tercera Federación, Regionalliga…): si su grupo natural está lleno y la
      // alternativa queda claramente más lejos, el grupo admite hasta tres equipos de más
      if (flex && open[0] && near.i !== open[0].i && open[0].d > Math.max(150, near.d * 1.5) && near.free > -3) pick = near
      const regret = (open[1]?.d ?? pick.d + 1000) - pick.d
      if (!best || regret > best.regret) best = { id, i: pick.i, regret }
    }
    groups[best.i].teams.push(best.id)
    st.clubs[best.id].group = groups[best.i].name
    const r0 = st.clubs[best.id].reg
    if (r0) regs[best.i][r0] = (regs[best.i][r0] || 0) + 1
    placed.push(best.id)
    pending.splice(pending.indexOf(best.id), 1)
  }
  return rest
}
// Redibujo de grupos: intercambios entre grupos que acercan claramente a ambos clubes al centro de su nuevo grupo
function geoImprove(st, groups, margin = 40) {
  const geo = (id) => st.clubs[id]?.geo
  for (let pass = 0; pass < 8; pass++) {
    const C = groups.map((g) => { const p = g.teams.map(geo).filter(Boolean); return p.length ? [p.reduce((a, x) => a + x[0], 0) / p.length, p.reduce((a, x) => a + x[1], 0) / p.length] : null })
    let swaps = 0
    for (let i = 0; i < groups.length; i++) {
      for (let j = i + 1; j < groups.length; j++) {
        if (!C[i] || !C[j]) continue
        let best = null
        for (const a of groups[i].teams) {
          const ga = geo(a)
          if (!ga) continue
          // (un club puede alejarse algo de su centro si el intercambio acerca mucho al otro: Holywell al norte y un club
          // del centro de Gales al sur, como hace la federación)
          const da = km(ga, C[i]) - km(ga, C[j])
          if (da <= -60) continue
          for (const b of groups[j].teams) {
            const gb = geo(b)
            if (!gb) continue
            const gain = da + km(gb, C[j]) - km(gb, C[i])
            if (gain > margin && (!best || gain > best.gain)) best = { a, b, gain }
          }
        }
        if (best) {
          const ia = groups[i].teams.indexOf(best.a), jb = groups[j].teams.indexOf(best.b)
          groups[i].teams[ia] = best.b; groups[j].teams[jb] = best.a
          st.clubs[best.b].group = groups[i].name; st.clubs[best.a].group = groups[j].name
          swaps++
        }
      }
    }
    if (!swaps) break
  }
}
function groupTeams(st, teams, grouping, L = null) {
  if (!grouping) return [{ name: 'Clasificación', teams: teams.slice() }]
  if (typeof grouping === 'object') {
    // grupos con miembros de los datos (Primera/Segunda Federación, Serie C, Série D…): las vacantes se cubren hasta el tamaño objetivo
    const groups = grouping.names.map((name, i) => ({ name, teams: [], size: grouping.sizes?.[i] || 0 }))
    let loose = []
    for (const id of teams) {
      const g = groups.find((x) => x.name === st.clubs[id].group)
      if (g) g.teams.push(id); else loose.push(id)
    }
    const total = groups.reduce((a, g) => a + (g.size || 0), 0)
    if (total !== teams.length) {
      // otro número de equipos: tamaños proporcionales a los de los datos (sin bajar de los que ya están)
      const base = groups.map((g) => g.size || 1), sum = base.reduce((a, b) => a + b, 0)
      groups.forEach((g, i) => { g.size = Math.max(g.teams.length, Math.round((teams.length * base[i]) / sum)) })
      let diff = teams.length - groups.reduce((a, g) => a + g.size, 0)
      for (let k = 0; diff !== 0 && k < 500; k++) {
        const g = groups[k % groups.length]
        if (diff > 0) { g.size++; diff-- } else if (g.size > g.teams.length) { g.size--; diff++ }
      }
    }
    // ligas con descensos: tamaños fijos y grupos redibujados por cercanía; la última categoría del juego mantiene
    // sus grupos regionales (federaciones, Regionalligen) y admite pequeñas diferencias de tamaño
    // (fixedGroups: tamaños fijos aunque sea la última categoría, como la Cymru North y la Cymru South, 16 y 16)
    const regional = L?.geo && !L.down && !L.fixedGroups
    if (L?.geo) loose = geoAssign(st, groups, loose, regional)
    loose.sort((a, b) => ratingValue(st, b) - ratingValue(st, a))
    for (const id of loose) {
      const g = groups.slice().sort((a, b) => (b.size - b.teams.length) - (a.size - a.teams.length) || a.teams.length - b.teams.length)[0]
      g.teams.push(id)
      st.clubs[id].group = g.name
    }
    if (L?.geo && !regional) geoImprove(st, groups)
    separateReserves(st, groups)
    return groups.map(({ name, teams: t }) => ({ name, teams: t }))
  }
  const names = grouping === 'conf' ? ['Este', 'Oeste'] : ['Zona A', 'Zona B']
  const groups = names.map((name) => ({ name, teams: [] }))
  const loose = []
  for (const id of teams) {
    const g = groups.find((x) => x.name === st.clubs[id].group)
    if (g) g.teams.push(id); else loose.push(id)
  }
  // los clubes sin zona (recién ascendidos o primera temporada) se reparten equilibrando fuerzas
  loose.sort((a, b) => ratingValue(st, b) - ratingValue(st, a))
  for (const id of loose) {
    const g = groups.slice().sort((a, b) => a.teams.length - b.teams.length)[0]
    g.teams.push(id)
    st.clubs[id].group = g.name
  }
  separateReserves(st, groups)
  return groups
}

const KO_NAMES = ['Final', 'Semifinales', 'Cuartos de final', 'Octavos de final', 'Dieciseisavos de final']
function nameRounds(rounds) {
  const n = rounds.length
  rounds.forEach((r, i) => {
    const fromEnd = n - 1 - i
    const next = rounds[i + 1]
    if (next && r.pairs.length < next.pairs.length) r.name = 'Ronda previa'
    else if (next && r.pairs.length === next.pairs.length && fromEnd >= 1 && !r.name) r.name = 'Eliminatoria'
    if (!r.name) r.name = KO_NAMES[fromEnd] || `Ronda ${i + 1}`
  })
  return rounds
}

function koFromDef(sd, nGroups) {
  let rounds
  if (sd.per === 'group' && nGroups > 1) {
    rounds = sd.bracket.map((pairs, r) => {
      const tr = (ref, g) => {
        let m = /^S(\d+)$/.exec(ref)
        if (m) return `${GL[g]}${m[1]}`
        m = /^W(\d+)\.(\d+)$/.exec(ref)
        if (m) return `W${m[1]}.${Number(m[2]) + g * sd.bracket[Number(m[1]) - 1].length}`
        return ref
      }
      const all = []
      for (let g = 0; g < nGroups; g++) for (const [x, y] of pairs) all.push([tr(x, g), tr(y, g)])
      return { legs: sd.legs[r], pairs: all }
    })
    if (sd.crossFinal) { const k = rounds.length; rounds.push({ legs: sd.crossFinal.legs || 1, pairs: [[`W${k}.1`, `W${k}.2`]] }) }
  } else rounds = sd.bracket.map((pairs, r) => ({ legs: sd.legs[r], pairs }))
  rounds = nameRounds(rounds.map((r) => ({ ...r, dates: [], ties: [], left: 0 })))
  if (sd.per === 'group' && nGroups > 1 && sd.crossFinal) {
    rounds[rounds.length - 2].name = 'Finales de conferencia'
    if (rounds.length >= 3) rounds[rounds.length - 3].name = 'Semifinales de conferencia'
  }
  if (sd.roundNames) rounds.forEach((R, i) => { if (sd.roundNames[i]) R.name = sd.roundNames[i] })
  return { type: 'ko', name: sd.name, rounds, seedsN: sd.seeds, per: sd.per || 'table', rule: sd.tie || 'pens', neutralFinal: !!sd.neutralFinal, homeBy: sd.homeBy || null, cur: 0, status: 'pending', left: 0 }
}

function stageFromDef(st, sd, pi, teams, phaseName, L = null) {
  if (sd.type === 'rr') {
    const groups = groupTeams(st, teams, sd.groups, L)
    return { type: 'rr', name: phaseName || 'Liga regular', phase: pi, cycles: sd.rr, groups, nRounds: Math.max(...groups.map((g) => rrRounds(g.teams.length, sd.rr))), status: 'pending', left: 0 }
  }
  if (sd.type === 'split' && sd.draw) {
    // grupos sorteados entre los clasificados (cuadrangulares venezolanos): cabezas fijas y un equipo de cada bombo
    const size = 1 + sd.draw.pots.length
    const groups = sd.groups.map((g) => ({ name: g.name, rr: g.rr, teams: [] }))
    return { type: 'split', name: sd.name || 'Segunda fase', phase: pi, carry: sd.carry || 'none', draw: sd.draw, groups, nRounds: Math.max(...groups.map((g) => rrRounds(size, g.rr))), status: 'pending', left: 0 }
  }
  if (sd.type === 'split') {
    const groups = sd.groups.map((g) => ({ name: g.name, from: g.from, to: Math.min(g.to, teams.length), rr: g.rr, teams: [] })).filter((g) => g.from <= teams.length)
    return { type: 'split', name: 'Segunda fase', phase: pi, carry: sd.carry || 'full', groups, nRounds: Math.max(...groups.map((g) => rrRounds(g.to - g.from + 1, g.rr))), status: 'pending', left: 0 }
  }
  if (sd.type === 'ko') {
    const s = koFromDef(sd, sd.per === 'group' || sd.per === 'cross' ? 2 : 1)
    s.phase = pi
    return s
  }
  throw new Error('fase desconocida ' + sd.type)
}

function buildLeague(st, L, Y, teams, { real = false } = {}) {
  const conf = COUNTRIES[L.country].conf
  const comp = {
    id: L.id, kind: 'league', league: L.id, name: L.name, short: L.short, country: L.country, conf, tier: L.tier,
    h2h: H2H.has(L.country), teams: teams.slice(), stages: [], phases: [], champions: [], champion: null, done: false,
  }
  const phases = L.phases || [{ id: '', name: '', stages: L.stages }]
  phases.forEach((ph, pi) => {
    const first = comp.stages.length
    ph.stages.forEach((sd) => comp.stages.push(stageFromDef(st, sd, pi, teams, ph.name, L)))
    comp.phases.push({ id: ph.id, name: ph.name, first, last: comp.stages.length - 1 })
  })
  if (L.final && phases.length === 2) {
    comp.stages.push({
      type: 'ko', name: 'Final por el título', phase: null, final: true, rule: 'pens', neutralFinal: false, cur: 0, status: 'pending', left: 0,
      rounds: [{ name: 'Final', legs: L.final.legs || 2, pairs: [['S1', 'S2']], dates: [], ties: [], left: 0 }],
    })
  }
  // calendario
  const slots = (s) => (s.type === 'ko' ? s.rounds.reduce((a, r) => a + r.legs, 0) : s.nRounds)
  const assign = (stages, dates) => {
    let k = 0
    for (const s of stages) {
      if (s.type === 'ko') for (const r of s.rounds) { r.dates = dates.slice(k, k + r.legs); k += r.legs }
      else { s.dates = dates.slice(k, k + s.nRounds); k += s.nRounds }
    }
  }
  if (real) {
    // LaLiga 2026/27: calendario real (es.wikipedia)
    const s = comp.stages[0]
    s.dates = Array.from({ length: 38 }, (_, i) => fxData.dates[String(i + 1)])
    s.real = true
  } else if (comp.phases.length === 2) {
    const A = comp.stages.filter((s) => s.phase === 0)
    const C = comp.stages.filter((s) => s.phase !== 0)
    assign(A, pickDates(A.reduce((a, s) => a + slots(s), 0), leaguePool(Y, { conf, to: `${Y}-12-21` })))
    assign(C, pickDates(C.reduce((a, s) => a + slots(s), 0), leaguePool(Y, { conf, from: `${Y + 1}-01-09` })))
  } else {
    assign(comp.stages, pickDates(comp.stages.reduce((a, s) => a + slots(s), 0), leaguePool(Y, { conf })))
  }
  st.comps[L.id] = comp
  st.compOrder.push(L.id)
  activateStage(st, comp, 0)
  return comp
}

// Ligas con clasificación por grupos (ascensos/descensos/play-offs por grupo)
export function groupRanked(L) {
  if (!L) return false
  return !!(L.up?.perGroup || L.down?.perGroup || L.up?.zoneWinners || (L.up?.playoff?.entrants || []).some((e) => e.group != null && e.league === L.id) ||
    (typeof L.stages?.[0]?.groups === 'object' && L.stages?.[0]?.groups))
}
export function groupRows(st, comp, gi) {
  const sIdx = comp.stages.findIndex((s) => s.type === 'rr')
  if (sIdx < 0) return []
  return groupTable(st, comp, sIdx, gi)
}
export function groupIndexOf(st, comp, clubId) {
  const s = comp.stages.find((x) => x.type === 'rr')
  return s ? s.groups.findIndex((g) => g.teams.includes(clubId)) : -1
}
// Un filial no puede ascender a la categoría de su primer equipo ni por encima
// Algunos países limitan los filiales a la 3.ª categoría (Alemania, Italia)
const RESERVE_MIN_TIER = { GER: 3, ITA: 3, FRA: 4 }
// Si el primer equipo ocupa hoy la categoría de destino, el filial aún puede subir si aquel
// asciende este mismo año. Mientras quede competición, no se descarta prematuramente.
function parentCanGoUp(st, parent, seen) {
  const L = LEAGUE_BY_ID[parent.league], comp = st.comps[L?.id]
  if (!L || !upperLeague(L.id) || !comp) return false
  if (!comp.done) return true
  const up = upOf(st, L) || {}
  const eligible = (id) => canPromote(st, id, L.tier - 1, false, seen)
  const group = groupIndexOf(st, comp, parent.id)
  const rows = group >= 0 && (up.perGroup || up.zoneWinners) ? groupRows(st, comp, group) : finalTable(st, comp)
  const ordered = up.byKO ? koOrder(st, comp) : rows.map(r => r.id)
  const rank = ordered.filter(eligible).indexOf(parent.id)
  const groupAllowed = !up.groups || up.groups.includes(group)
  if (rank >= 0 && groupAllowed && (up.zoneWinners ? rank === 0 : rank < (up.direct || 0))) return true
  const po = st.comps[`PO-${L.id}`]
  if (!po) return false
  if (po.done) return (po.winners || [po.champion]).includes(parent.id)
  const seeds = po.stages?.[0]?.seeds
  if (seeds) return seeds.includes(parent.id)
  // El sorteo todavía no se ha hecho: comprobar si entra por su posición actual.
  return (po.entrants || []).some(e => {
    if (e.league !== L.id || e.worst) return false
    const list = e.group != null ? groupRows(st, comp, e.group) : finalTable(st, comp)
    return list.filter(r => eligible(r.id))[e.pos - 1]?.id === parent.id
  })
}
export function canPromote(st, id, targetTier, allowSameTier = false, seen = new Set()) {
  const club = st.clubs[id], r = club?.reserve
  if (!r) return true
  if (r === true || seen.has(id)) return false
  if (RESERVE_MIN_TIER[club.country] && targetTier < RESERVE_MIN_TIER[club.country]) return false
  const parent = st.clubs[r]
  const pl = parent?.league ? LEAGUE_BY_ID[parent.league] : null
  if (!pl) return false
  // Pirámides distintas (p. ej. Phoenix en Australia y su filial en Nueva Zelanda):
  // sus números de categoría no son comparables ni pueden coincidir en una misma liga.
  const ownLeague = LEAGUE_BY_ID[club.league]
  if (ownLeague && pl.country !== ownLeague.country) return true
  if (pl.tier < targetTier) return true
  if (pl.tier !== targetTier) return false
  if (allowSameTier) return !!upperLeague(pl.id)
  const nextSeen = new Set(seen); nextSeen.add(id)
  return parentCanGoUp(st, parent, nextSeen)
}

function poWinners(stage) {
  const used = new Set()
  for (const R of stage.rounds) for (const pr of R.pairs) for (const ref of pr) { const m = /^W(\d+)\.(\d+)$/.exec(ref || ''); if (m) used.add(`${m[1]}.${m[2]}`) }
  const out = []
  stage.rounds.forEach((R, r) => (R.ties || []).forEach((t, i) => { if (!used.has(`${r + 1}.${i + 1}`) && t.w != null) out.push(t.w) }))
  return out
}

// Reglas de ascenso de la temporada en curso (la Regionalliga rota cada año la tercera plaza de ascenso directo)
export function upOf(st, L) {
  const up = L?.up
  if (!up?.rotation) return up
  const cyc = up.rotation.cycle
  const k = ((((st.seasonYear ?? up.rotation.base) - up.rotation.base) % cyc.length) + cyc.length) % cyc.length
  const r = cyc[k]
  return { ...up, groups: r.groups, playoff: { ...up.playoff, entrants: r.playoff.map((g) => ({ league: L.id, pos: 1, group: g })) } }
}
function koStage(P, name, { playout = false } = {}) {
  const rounds = nameRounds(P.bracket.map((pairs, r) => ({ legs: P.legs[r], pairs, rule: P.rules?.[r], dates: [], ties: [], left: 0 })))
  if (P.roundNames) rounds.forEach((R, i) => { if (P.roundNames[i]) R.name = P.roundNames[i] })
  else if (playout && rounds.length === 1) rounds[0].name = 'Eliminatoria'
  return { type: 'ko', name, rounds, rule: P.tie || 'pens', neutralFinal: !!P.neutralFinal, cur: 0, status: 'pending', left: 0 }
}
// Play-off de ascenso (y descenso) entre categorías
function buildPO(st, L) {
  const up = upperLeague(L.id)
  if (!up || !st.comps[up.id]) return
  const P = upOf(st, L).playoff
  const waitFor = [...new Set(P.entrants.map((e) => e.league))]
  const comp = {
    id: `PO-${L.id}`, kind: 'po', league: L.id, upper: up.id, name: P.name || `Play-off de ascenso a ${up.short}`, short: `Play-off ${L.short}`,
    country: L.country, conf: COUNTRIES[L.country].conf, tier: L.tier, entrants: P.entrants, waitFor, waiting: true, done: false, champion: null,
    stages: [koStage(P, 'Play-off')],
  }
  st.comps[comp.id] = comp
  st.compOrder.push(comp.id)
}
// Play-off europeo dentro de una liga (Cymru Premier: del 2.º al 7.º por una plaza de la Conference League)
function buildEPO(st, L) {
  const P = L.euroPlayoff
  const comp = {
    id: `EPO-${L.id}`, kind: 'po', euro: true, league: null, of: L.id, upper: null, name: P.name || 'Play-off europeo', short: `Play-off europeo ${L.short}`,
    country: L.country, conf: COUNTRIES[L.country].conf, tier: L.tier, entrants: P.entrants, waitFor: [L.id], waiting: true, done: false, champion: null,
    stages: [koStage(P, 'Play-off europeo')],
  }
  st.comps[comp.id] = comp
  st.compOrder.push(comp.id)
}
// Play-out (eliminatorias por la permanencia dentro de la misma liga): los perdedores descienden
function buildPL(st, L) {
  const low = lowerLeague(L.id)
  if (!low || !st.comps[low.id]) return
  const P = L.down.playout
  const comp = {
    id: `PL-${L.id}`, kind: 'po', playout: true, league: L.id, lower: low.id, name: P.name || 'Play-out', short: `${P.name || 'Play-out'} ${L.short}`,
    country: L.country, conf: COUNTRIES[L.country].conf, tier: L.tier, entrants: P.entrants, waitFor: [L.id], waiting: true, done: false, champion: null,
    stages: [koStage(P, P.name || 'Play-out', { playout: true })],
  }
  st.comps[comp.id] = comp
  st.compOrder.push(comp.id)
}
// Perdedores de los cruces que no alimentan rondas posteriores (descendidos de un play-out)
export function poLosers(stage) {
  const used = new Set()
  for (const R of stage.rounds) for (const pr of R.pairs) for (const ref of pr) { const m = /^W(\d+)\.(\d+)$/.exec(ref || ''); if (m) used.add(`${m[1]}.${m[2]}`) }
  const out = []
  stage.rounds.forEach((R, r) => (R.ties || []).forEach((t, i) => { if (!used.has(`${r + 1}.${i + 1}`) && t.l != null) out.push(t.l) }))
  return out
}

// ───────────── Clasificaciones de liga ─────────────
// Tabla final (posiciones definitivas: segunda fase por grupos, tabla anual en Apertura/Clausura…)
export function finalTable(st, comp) {
  if (!comp) return []
  const rrIdx = comp.stages.map((s, i) => (s.type === 'rr' || s.type === 'split' ? i : -1)).filter((i) => i >= 0)
  if (comp.phases?.length === 2) return combinedTable(st, comp, rrIdx.filter((i) => comp.stages[i].type === 'rr'), comp.teams)
  const lastIdx = rrIdx[rrIdx.length - 1]
  const last = comp.stages[lastIdx]
  if (last.type === 'split' && last.status !== 'pending') {
    const rows = []
    last.groups.forEach((g, gi) => rows.push(...groupTable(st, comp, lastIdx, gi)))
    return rows
  }
  if (last.type === 'split') return regularTable(st, comp, lastIdx - 1)
  return regularTable(st, comp, lastIdx)
}
function regularTable(st, comp, sIdx) {
  const s = comp.stages[sIdx]
  if (s.groups.length === 1) return groupTable(st, comp, sIdx, 0)
  return combinedTable(st, comp, [sIdx], comp.teams)
}

// Campeones de la temporada y orden de clasificación para las competiciones continentales
export function seasonOrder(st, comp) {
  if (!comp) return []
  const champs = []
  if (comp.champion) champs.push(comp.champion)
  for (const c of comp.champions || []) if (c && !champs.includes(c)) champs.push(c)
  const table = finalTable(st, comp).map((r) => r.id)
  return [...champs, ...table.filter((id) => !champs.includes(id))]
}

// ───────────── Activación de fases ─────────────
function activateStage(st, comp, sIdx) {
  const s = comp.stages[sIdx]
  s.status = 'active'
  if (s.type === 'rr') {
    if (s.entrantsKey && ENTRANTS[s.entrantsKey]) {
      // el propio constructor hace el sorteo y deja los grupos (y, si hace falta, los partidos) en la fase
      ENTRANTS[s.entrantsKey](st, comp, sIdx)
    } else if (comp.kind !== 'league' && s.draw) {
      const teams = gatherEntrants(st, comp, sIdx)
      const groups = drawGroups(st, teams, s.nGroups, rating(st))
      s.groups = groups.map((t, i) => ({ name: `Grupo ${GL[i]}`, teams: t }))
      for (const id of teams) prizeHook(st, comp, id, 'lp')
    }
    const mdOff = mdOffset(comp, sIdx)
    if (s.fixed) {
      for (const f of s.fixed) if (st.clubs[f.h] && st.clubs[f.a]) addFixture(st, comp, sIdx, { group: f.group, md: f.md, date: f.date, h: f.h, a: f.a })
      delete s.fixed
    } else s.groups.forEach((g, gi) => scheduleRR(st, comp, sIdx, gi, g.teams, s.cycles, s.dates, mdOff))
    if (s.real) replaceWithRealFixtures(st, comp, sIdx)
  } else if (s.type === 'split' && s.draw) {
    const prev = regularTable(st, comp, sIdx - 1)
    const mdOff = mdOffset(comp, sIdx)
    const at = (pos) => prev[pos - 1]?.id ?? null
    s.groups.forEach((g, gi) => { g.teams = [at(s.draw.heads[gi])].filter((x) => x != null); g.offset = 0; g.carry = null })
    for (const pot of s.draw.pots) shuffle(pot.map(at).filter((x) => x != null)).forEach((id, k) => s.groups[k % s.groups.length].teams.push(id))
    s.groups.forEach((g, gi) => scheduleRR(st, comp, sIdx, gi, g.teams, g.rr, s.dates, mdOff))
  } else if (s.type === 'split') {
    const prev = regularTable(st, comp, sIdx - 1)
    const mdOff = mdOffset(comp, sIdx)
    s.groups.forEach((g, gi) => {
      const rows = prev.slice(g.from - 1, g.to)
      g.teams = rows.map((r) => r.id)
      g.offset = g.from - 1
      g.carry = {}
      for (const r of rows) g.carry[r.id] = s.carry === 'half' ? { pts: Math.ceil(r.pts / 2), gf: 0, gc: 0 } : { pts: r.pts, gf: r.gf, gc: r.gc }
      scheduleRR(st, comp, sIdx, gi, g.teams, g.rr, s.dates, mdOff)
    })
  } else if (s.type === 'swiss') {
    const teams = gatherEntrants(st, comp, sIdx)
    if (s.regions) {
      // AFC: liga regional (cada equipo juega 8 partidos dentro de su región)
      s.groups = s.regions.map((r) => ({ name: r.name, teams: teams.filter((id) => (WEST.has(st.clubs[id].country) ? 'Oeste' : 'Este') === r.name) }))
      s.groups.forEach((g, gi) => {
        const days = partialSchedule(g.teams, Math.min(8, g.teams.length - 1 - ((g.teams.length - 1) % 2)), (id) => st.clubs[id].country) || []
        days.forEach((pairs, d) => pairs.forEach(([h, a]) => addFixture(st, comp, sIdx, { group: gi, md: d + 1, date: s.dates[d], h, a })))
      })
    } else {
      const sorted = teams.slice().sort((a, b) => potScore(st, b) - potScore(st, a))
      s.groups = [{ name: 'Fase liga', teams: sorted }]
      s.potsOf = {}
      const P = sorted.length / s.pots
      sorted.forEach((id, i) => { s.potsOf[id] = Math.floor(i / P) + 1 })
      const days = swissSchedule(sorted, s.pots, s.perPot, (id) => st.clubs[id].country)
      if (days) days.forEach((pairs, d) => pairs.forEach(([h, a]) => addFixture(st, comp, sIdx, { group: 0, md: d + 1, date: s.dates[d], h, a })))
      if (comp.id === 'UCL') for (const id of sorted) { addCoefPoints(st, id, 6); prizeHook(st, comp, id, 'lp') }
      else for (const id of sorted) prizeHook(st, comp, id, 'lp')
    }
  } else if (s.type === 'ko') {
    if (s.seedsKey && ENTRANTS[s.seedsKey]) ENTRANTS[s.seedsKey](st, comp, sIdx)
    seedKO(st, comp, sIdx)
    if (s.final && s.sameChampion) { s.status = 'done'; return }
    if (KO_BONUS[comp.id] && s.seeds) for (const id of s.seeds.slice(0, 8)) { addCoefPoints(st, id, KO_BONUS[comp.id]); prizeHook(st, comp, id, 'koWin', { round: 0, rounds: s.rounds.length, name: 'Octavos de final', direct: true }) }
    createKORound(st, comp, sIdx, 0)
  } else if (s.type === 'ladder') {
    createLadderRound(st, comp, sIdx, 0)
  }
}

function mdOffset(comp, sIdx) {
  let off = 0
  const ph = comp.stages[sIdx].phase
  for (let i = 0; i < sIdx; i++) {
    const s = comp.stages[i]
    if (s.phase === ph && (s.type === 'rr' || s.type === 'split')) off += s.nRounds || 0
  }
  return off
}

function replaceWithRealFixtures(st, comp, sIdx) {
  // Sustituye el calendario generado por el real (mismas fechas, emparejamientos reales)
  const s = comp.stages[sIdx]
  st.fixtures = st.fixtures.filter((f) => !(f.comp === comp.id && f.stage === sIdx))
  s.left = 0
  for (const f of fxData.fixtures) {
    if (!st.clubs[f.h] || !st.clubs[f.a]) continue
    addFixture(st, comp, sIdx, { group: 0, md: f.md, date: fxData.dates[String(f.md)], h: f.h, a: f.a })
  }
}

function seedKO(st, comp, sIdx) {
  const s = comp.stages[sIdx]
  if (s.final) {
    const [a, b] = comp.champions
    if (a == null || b == null || a === b) { s.sameChampion = true; comp.champion = a ?? b; return }
    const annual = finalTable(st, comp)
    const pa = annual.findIndex((r) => r.id === a), pb = annual.findIndex((r) => r.id === b)
    s.seeds = pa <= pb ? [a, b] : [b, a]
    return
  }
  if (s.seedFrom === 'list') return
  const prevIdx = s.seedStage ?? sIdx - 1
  const prev = comp.stages[prevIdx]
  s.gpos = s.gpos || {}
  if (s.per === 'group' || s.per === 'cross' || s.seedFrom === 'groups') {
    prev.groups.forEach((g, gi) => groupTable(st, comp, prevIdx, gi).forEach((r) => { s.gpos[`${GL[gi]}${r.gpos}`] = r.id }))
    if (comp.kind === 'league') {
      // juega en casa (la vuelta o el partido único) el mejor clasificado: por la fase regular del torneo («homeBy:
      // regular», p. ej. la final tras los cuadrangulares) o por puesto en su grupo y, a igual puesto, puntos por partido
      let rows
      if (s.homeBy === 'regular') {
        const ri = comp.stages.findIndex((x) => x.type === 'rr' && x.phase === s.phase)
        rows = ri >= 0 ? regularTable(st, comp, ri) : []
      } else {
        rows = []
        prev.groups.forEach((g, gi) => rows.push(...groupTable(st, comp, prevIdx, gi)))
        rows.sort((a, b) => a.gpos - b.gpos || b.pts / Math.max(1, b.pj) - a.pts / Math.max(1, a.pj) || b.dg - a.dg || b.gf - a.gf)
      }
      s.seedPos = Object.fromEntries(rows.map((r, i) => [r.id, [comp.id, i + 1]]))
    }
    if (s.ext) {
      const oc = st.comps[s.ext.comp]
      const os = oc?.stages[s.ext.stage]
      if (os) os.groups.forEach((g, gi) => { const t = groupTable(st, oc, s.ext.stage, gi); if (t[s.ext.pos - 1]) s.gpos[`X${GL[gi]}`] = t[s.ext.pos - 1].id })
    }
    if (s.thirds) assignThirds(st, comp, prevIdx, s)
  } else {
    const t = prev.groups.length === 1 ? groupTable(st, comp, prevIdx, 0) : combinedTable(st, comp, [prevIdx], comp.teams)
    s.seeds = t.slice(0, s.seedsN || t.length).map((r) => r.id)
    // fase final de una liga (liguilla, cuartos…): en todas las rondas el mejor clasificado de la fase regular juega la vuelta
    // en casa (y con la regla «seed» pasa si hay empate), no solo en la primera
    if (comp.kind === 'league') s.seedPos = Object.fromEntries(s.seeds.map((id, i) => [id, [comp.id, i + 1]]))
  }
}

// Mejores terceros: T1…Tn (por puntos, diferencia de goles y goles); si un tercero se cruzaría con el primero de su
// propio grupo, se intercambia con otro tercero
function assignThirds(st, comp, prevIdx, s) {
  const prev = comp.stages[prevIdx]
  const rows = []
  prev.groups.forEach((g, gi) => { const r = groupTable(st, comp, prevIdx, gi)[2]; if (r) rows.push({ ...r, gi }) })
  rows.sort((a, b) => b.pts - a.pts || b.dg - a.dg || b.gf - a.gf || ratingValue(st, b.id) - ratingValue(st, a.id))
  const best = rows.slice(0, s.thirds)
  const order = best.map((r) => r)
  const oppGroup = (k) => {
    for (const [x, y] of s.rounds[0].pairs) {
      const other = x === `T${k + 1}` ? y : y === `T${k + 1}` ? x : null
      if (other && /^[A-P][12]$/.test(other)) return GL.indexOf(other[0])
    }
    return -1
  }
  for (let k = 0; k < order.length; k++) {
    if (oppGroup(k) !== order[k].gi) continue
    for (let j = 0; j < order.length; j++) {
      if (j === k) continue
      if (oppGroup(k) !== order[j].gi && oppGroup(j) !== order[k].gi) { const t = order[k]; order[k] = order[j]; order[j] = t; break }
    }
  }
  order.forEach((r, k) => { s.gpos[`T${k + 1}`] = r.id })
  s.thirdsList = best.map((r) => r.id)
}

// Equipos que entran a una fase (directos + clasificados de la previa + descolgados de la competición superior)
function gatherEntrants(st, comp, sIdx) {
  const s = comp.stages[sIdx]
  const out = [...(s.direct || [])]
  for (let i = 0; i < sIdx; i++) {
    const p = comp.stages[i]
    if (p.type === 'ladder' && p.status === 'done') out.push(...p.rounds[p.rounds.length - 1].ties.map((t) => t.w).filter(Boolean))
  }
  if (comp.drop) out.push(...comp.drop)
  const uniq = [...new Set(out)].filter((id) => st.clubs[id])
  const target = s.size
  if (target && uniq.length < target) uniq.push(...fillers(st, comp, target - uniq.length, new Set(uniq)))
  if (target && uniq.length > target) uniq.sort((a, b) => ratingValue(st, b) - ratingValue(st, a)).length = target
  return uniq
}

// Equipos de relleno: los mejores de la confederación que no juegan ninguna competición continental
function fillers(st, comp, n, exclude) {
  const busy = new Set(exclude)
  for (const id of CONT_IDS) {
    const c = st.comps[id]
    if (!c) continue
    for (const s of c.stages) {
      for (const g of s.groups || []) g.teams.forEach((t) => busy.add(t))
      for (const t of s.direct || []) busy.add(t)
      for (const e of s.entries || []) e.forEach((t) => busy.add(t))
    }
  }
  const pool = Object.values(st.clubs).filter((c) => (c.conf || COUNTRIES[c.country]?.conf) === comp.conf && !busy.has(c.id) && (c.league || c.guest))
  return pool.map((c) => c.id).sort((a, b) => ratingValue(st, b) - ratingValue(st, a)).slice(0, n)
}

function potScore(st, id) {
  return ratingValue(st, id) + (st.clubCoefHist?.[id] || 0) * 0.08
}

// ───────────── Rondas previas ─────────────
function createLadderRound(st, comp, sIdx, r) {
  const s = comp.stages[sIdx]
  const prevW = r > 0 ? s.rounds[r - 1].ties.map((t) => t.w).filter(Boolean) : []
  const teams = [...(s.entries[r] || []), ...prevW].filter((id) => st.clubs[id])
  let pairs
  if (s.fmt) {
    // copas con su formato real: fecha definitiva con los equipos que juegan la ronda; sorteo, campo e ida y vuelta de cada país
    cupRoundDates(st, comp, s, r, teams)
    pairs = cupPairs(st, s, r, teams)
  }
  else {
    pairs = drawPairs(st, teams, rating(st))
    if (s.homeWeaker) pairs = pairs.map(([a, b]) => (b == null ? [a, b] : [b, a]))
  }
  const R = s.rounds[r]
  R.ties = pairs.map(([a, b], t) => makeTie(st, comp, sIdx, r, t, a, b))
  s.cur = r
}

// ───────────── Avance de las competiciones ─────────────
export function progressComps(st) {
  let changed = true
  let guard = 0
  while (changed && guard++ < 60) {
    changed = false
    for (const id of st.compOrder) {
      const comp = st.comps[id]
      if (!comp || comp.done) continue
      try {
        if (progressComp(st, comp)) changed = true
      } catch (e) {
        // una competición que no puede seguir (un caso raro que no se había previsto) se da por terminada tal cual: así
        // nunca impide que acabe la temporada
        reportIssue(`avanzar ${id}`, e)
        safeStep(`cerrar ${id}`, () => finishComp(st, comp), () => { comp.done = true })
        if (!comp.done) comp.done = true
        changed = true
      }
    }
  }
}
// Un paso de una competición; devuelve true si ha cambiado algo
function progressComp(st, comp) {
  if (comp.waiting) {
    // (una competición de la que se espera el resultado y que no existe en esta partida no la bloquea)
    if ((comp.waitFor || []).every((w) => !st.comps[w] || st.comps[w].done)) { startPO(st, comp); return true }
    return false
  }
  const sIdx = comp.stages.findIndex((s) => s.status === 'active')
  if (sIdx < 0) {
    const p = comp.stages.findIndex((s) => s.status === 'pending')
    if (p < 0) { finishComp(st, comp); return true }
    if (depsOk(st, comp, p)) { activateStage(st, comp, p); return true }
    return false
  }
  const s = comp.stages[sIdx]
  if (s.type === 'ko' || s.type === 'ladder') {
    const R = s.rounds[s.cur]
    if (R.left > 0) return false
    for (const t of R.ties) resolveTie(st, t)
    onRoundDone(st, comp, sIdx, s.cur)
    if (s.cur < s.rounds.length - 1) {
      if (s.type === 'ko') createKORound(st, comp, sIdx, s.cur + 1)
      else createLadderRound(st, comp, sIdx, s.cur + 1)
      return true
    }
    finishStage(st, comp, sIdx)
    return true
  } else if (s.left <= 0) {
    finishStage(st, comp, sIdx)
    return true
  }
  return false
}
// Cierra una competición que se ha quedado atascada (red de seguridad del final de temporada, en career.js)
export function forceFinishComp(st, comp) {
  if (!comp || comp.done) return
  safeStep(`cerrar ${comp.id}`, () => finishComp(st, comp), () => { comp.done = true })
  if (!comp.done) comp.done = true
}

function depsOk(st, comp, p) {
  const s = comp.stages[p]
  if (!s.waitFor) return true
  return s.waitFor.every(([cid, si]) => { const c = st.comps[cid]; return !c || c.done || c.stages[si]?.status === 'done' || si >= c.stages.length })
}

function startPO(st, comp) {
  comp.waiting = false
  const s = comp.stages[0]
  const upTier = LEAGUE_BY_ID[comp.upper]?.tier ?? 1
  s.seedPos = {}
  const worstCache = {}
  s.seeds = comp.entrants.map((e) => {
    const lc = st.comps[e.league]
    if (!lc) return null
    if (e.worst) {
      // el rank-ésimo peor de los clasificados en la posición `pos` de todos los grupos (puntos, diferencia, goles)
      const key = `${e.league}:${e.worst.pos}`
      if (!worstCache[key]) {
        const rr = lc.stages.find((x) => x.type === 'rr')
        worstCache[key] = (rr?.groups || []).map((g, gi) => groupRows(st, lc, gi)[e.worst.pos - 1]).filter(Boolean)
          .sort((a, b) => a.pts / Math.max(1, a.pj) - b.pts / Math.max(1, b.pj) || a.dg - b.dg || a.gf - b.gf)
      }
      const row = worstCache[key][e.worst.rank - 1]
      if (row) s.seedPos[row.id] = [e.league, e.worst.pos]
      return row?.id ?? null
    }
    const t = e.group != null ? groupRows(st, lc, e.group) : finalTable(st, lc)
    const tt = e.league === comp.league && !comp.playout ? t.filter((r) => canPromote(st, r.id, upTier)) : t // filiales sin ascenso posible
    const id = tt[e.pos - 1]?.id ?? null
    if (id != null) s.seedPos[id] = [e.league, e.pos]
    return id
  })
  let last = '2000-01-01'
  for (const w of comp.waitFor) for (const f of fixturesOfComp(st, w)) if (f.date > last) last = f.date
  // sin chocar con otros partidos de los clubes del play-off (la final de copa, por ejemplo), ni la víspera ni el día después
  const skip = new Set()
  for (const id of s.seeds) if (id != null) for (const f of fixturesOfClub(st, id)) if (!f.r) for (const k of [-1, 0, 1]) skip.add(addD(f.date, k))
  const dates = afterDates(last > st.date ? last : st.date, s.rounds.reduce((a, r) => a + r.legs, 0), skip)
  let k = 0
  for (const r of s.rounds) { r.dates = dates.slice(k, k + r.legs); k += r.legs }
  s.status = 'active'
  createKORound(st, comp, 0, 0)
}

function onRoundDone(st, comp, sIdx, r) {
  const s = comp.stages[sIdx]
  const R = s.rounds[r]
  if (comp.kind === 'cont' && s.type === 'ko') {
    // premios y coeficiente por ronda eliminatoria superada (octavos en adelante)
    const next = s.rounds[r + 1]
    for (const t of R.ties) {
      if (t.w == null) continue
      if (!t.bye) prizeHook(st, comp, t.w, 'koWin', { round: r, rounds: s.rounds.length, name: next ? next.name : 'Campeón' })
      if (next && KO_BONUS[comp.id] && next.name !== 'Play-off') addCoefPoints(st, t.w, KO_BONUS[comp.id])
    }
  }
  if (s.type === 'ladder' && r === s.rounds.length - 1) {
    const losers = R.ties.map((t) => t.l).filter(Boolean)
    const next = DROP_TO[comp.id]
    if (next && st.comps[next]) st.comps[next].drop = losers
  }
}

function finishStage(st, comp, sIdx) {
  const s = comp.stages[sIdx]
  s.status = 'done'
  if (comp.kind === 'league' && s.phase != null) {
    const ph = comp.phases[s.phase]
    if (ph && ph.last === sIdx) comp.champions[s.phase] = phaseChampion(st, comp, s.phase)
  }
  if (s.type === 'swiss' && comp.kind === 'cont' && !s.regions && UEFA_IDS.has(comp.id)) {
    // bonus por la clasificación final de la fase liga
    for (const r of groupTable(st, comp, sIdx, 0)) { const b = lpBonus(comp.id, r.pos); if (b) addCoefPoints(st, r.id, b) }
  }
  if (s.type === 'ko' && (s.final || sIdx === comp.stages.length - 1)) {
    const lastR = s.rounds[s.rounds.length - 1]
    const w = lastR.ties[0]?.w
    if (w != null) {
      if (comp.kind === 'po') { comp.winners = poWinners(s); comp.champion = comp.winners[comp.winners.length - 1] ?? w }
      else if (s.final) comp.champion = w
      else if (comp.kind !== 'league' && !s.noChampion) comp.champion = w
    }
  }
  // copa nacional: una sola fase de rondas con entrada escalonada; el campeón es el ganador de la final
  if (s.type === 'ladder' && comp.kind === 'cup' && sIdx === comp.stages.length - 1) comp.champion = s.rounds[s.rounds.length - 1].ties[0]?.w ?? null
  const nxt = sIdx + 1
  if (nxt < comp.stages.length) { if (depsOk(st, comp, nxt)) activateStage(st, comp, nxt) }
  else finishComp(st, comp)
}

function phaseChampion(st, comp, pi) {
  const ph = comp.phases[pi]
  const s = comp.stages[ph.last]
  if (s.type === 'ko') return s.rounds[s.rounds.length - 1].ties[0]?.w ?? null
  if (s.type === 'split') return groupTable(st, comp, ph.last, 0)[0]?.id ?? null
  return regularTable(st, comp, ph.last)[0]?.id ?? null
}

function finishComp(st, comp) {
  if (comp.done) return
  comp.done = true
  if (comp.kind === 'league') {
    const fin = comp.stages.find((s) => s.final)
    const rr = comp.stages.find((s) => s.type === 'rr')
    const koLast = comp.stages[comp.stages.length - 1]?.type === 'ko'
    if (!fin && !koLast && comp.tier > 1 && rr?.groups.length > 1 && groupRanked(LEAGUE_BY_ID[comp.id])) {
      // categorías por grupos (Segunda y Tercera Federación, Serie D, Regionalliga…): un campeón por grupo
      comp.groupChampions = rr.groups.map((g, gi) => groupRows(st, comp, gi)[0]?.id).filter((x) => x != null)
      comp.champions = comp.groupChampions.slice()
      comp.champion = null
    } else if (fin) comp.champion = comp.champion ?? fin.rounds[0].ties[0]?.w ?? comp.champions[0]
    else comp.champion = comp.champions[comp.champions.length - 1] ?? comp.champions[0] ?? null
  }
  if (comp.kind === 'cont' && comp.champion != null) prizeHook(st, comp, comp.champion, 'title')
  HOOKS.compDone?.(st, comp)
}

// ───────────── Competiciones continentales ─────────────
function koRounds(defs) {
  return defs.map(([name, legs, pairs, dates]) => ({ name, legs, pairs, dates, ties: [], left: 0 }))
}
const UEFA_KO_PAIRS = [
  [['S9', 'S24'], ['S10', 'S23'], ['S11', 'S22'], ['S12', 'S21'], ['S13', 'S20'], ['S14', 'S19'], ['S15', 'S18'], ['S16', 'S17']],
  [['S1', 'W1.8'], ['S8', 'W1.1'], ['S4', 'W1.5'], ['S5', 'W1.4'], ['S2', 'W1.7'], ['S7', 'W1.2'], ['S3', 'W1.6'], ['S6', 'W1.3']],
  [['W2.1', 'W2.2'], ['W2.3', 'W2.4'], ['W2.5', 'W2.6'], ['W2.7', 'W2.8']],
  [['W3.1', 'W3.2'], ['W3.3', 'W3.4']],
  [['W4.1', 'W4.2']],
]
const QF8 = [['W1.1', 'W1.2'], ['W1.3', 'W1.4'], ['W1.5', 'W1.6'], ['W1.7', 'W1.8']]
const SF4 = (r) => [[`W${r}.1`, `W${r}.2`], [`W${r}.3`, `W${r}.4`]]
const F2 = (r) => [[`W${r}.1`, `W${r}.2`]]
const LADDER_NAMES = {
  UEFA: ['Primera ronda previa', 'Segunda ronda previa', 'Tercera ronda previa', 'Eliminatoria (play-off)'],
  CONMEBOL: ['Fase 1', 'Fase 2', 'Fase 3'], CAF: ['Primera ronda', 'Segunda ronda', 'Tercera ronda'], OTHER: ['Ronda previa'],
}

function newCont(st, id) {
  const d = CONT[id]
  const comp = { id, kind: 'cont', name: d.name, short: d.short, abbr: d.abbr, conf: d.conf, level: d.level, stages: [], champion: null, done: false, h2h: false, drop: null }
  st.comps[id] = comp
  st.compOrder.push(id)
  return comp
}

// Añade una fase de rondas previas si hace falta. Devuelve los equipos con pase directo extra.
function addLadder(st, comp, entrants, S, slots, names, minDirect = 0) {
  // entrants: ordenados de más a menos «directos»
  if (!entrants.length || S <= 0) return { direct: [], lastTies: 0 }
  let plan = ladderPlan(entrants.length, S, slots.length, minDirect)
  let list = entrants.slice()
  while (!plan && list.length > S) { list = list.slice(0, -1); plan = ladderPlan(list.length, S, slots.length, minDirect) }
  if (!plan || !plan.plan.length) return { direct: list.slice(0, S), lastTies: 0 }
  const direct = list.slice(0, plan.direct)
  const rest = list.slice(plan.direct)
  const R = plan.plan.length
  const entries = Array.from({ length: R }, () => [])
  let k = 0
  for (let r = R - 1; r >= 0; r--) { entries[r] = rest.slice(k, k + plan.plan[r]); k += plan.plan[r] }
  const useSlots = slots.slice(slots.length - R)
  const useNames = names.slice(names.length - R)
  comp.stages.push({
    type: 'ladder', name: 'Rondas previas', entries, cur: 0, status: 'pending', left: 0,
    rounds: useSlots.map((d, r) => ({ name: useNames[r] || `Ronda previa ${r + 1}`, legs: 2, dates: d, ties: [], left: 0 })),
  })
  const lastTies = S - plan.direct
  return { direct, lastTies }
}

function buildContinental(st, Y, ent, { start }) {
  const cd = contDates(Y)
  const future = (slots) => slots.filter((p) => p[0] >= start)
  // UEFA
  let dropCount = 0
  for (const [id, pots, perPot, lp, day] of [['UCL', 4, 2, cd.lp, (x) => x], ['UEL', 4, 2, cd.lp.map(cd.thu), cd.thu], ['UECL', 6, 1, cd.uecl, cd.thu]]) {
    const e = ent[id]
    if (!e) continue
    const comp = newCont(st, id)
    const direct = e.direct.slice(0, 36)
    const S = 36 - direct.length - dropCount
    const qualSlots = future(cd.qual.map((p) => p.map(day)))
    const lad = addLadder(st, comp, (e.qual || []).slice().sort((a, b) => ratingValue(st, b) - ratingValue(st, a)), S, qualSlots, LADDER_NAMES.UEFA)
    dropCount = lad.lastTies
    const upper = id === 'UEL' ? 'UCL' : id === 'UECL' ? 'UEL' : null
    comp.stages.push({ type: 'swiss', name: 'Fase liga', pots, perPot, size: 36, dates: lp, direct: [...direct, ...lad.direct], status: 'pending', left: 0,
      waitFor: upper && st.comps[upper]?.stages[0]?.type === 'ladder' ? [[upper, 0]] : null })
    const lpIdx = comp.stages.length - 1
    comp.stages.push({
      type: 'ko', name: 'Eliminatorias', seedStage: lpIdx, seedsN: 24, rule: 'pens', neutralFinal: true, cur: 0, status: 'pending', left: 0,
      rounds: koRounds([
        ['Play-off', 2, UEFA_KO_PAIRS[0], cd.ko[0].map(day)], ['Octavos de final', 2, UEFA_KO_PAIRS[1], cd.ko[1].map(day)],
        ['Cuartos de final', 2, UEFA_KO_PAIRS[2], cd.ko[2].map(day)], ['Semifinales', 2, UEFA_KO_PAIRS[3], cd.ko[3].map(day)],
        ['Final', 1, UEFA_KO_PAIRS[4], [cd.finals[id]]],
      ]),
    })
  }
  // CONMEBOL Libertadores
  let libDrop = 0
  if (ent.LIB) {
    const comp = newCont(st, 'LIB')
    const slots = future(cd.qual.slice(1).map((p) => p.map(cd.tue)))
    const lad = addLadder(st, comp, ent.LIB.list, 32, slots, LADDER_NAMES.CONMEBOL, ent.LIB.minDirect ?? 28)
    libDrop = lad.lastTies
    const ladderTeams = comp.stages[0]?.entries.flat() || []
    const direct = ent.LIB.list.filter((id) => !ladderTeams.includes(id)).slice(0, 32)
    comp.stages.push({ type: 'rr', name: 'Fase de grupos', draw: true, nGroups: 8, cycles: 2, size: 32, direct, dates: cd.lp.slice(0, 6).map(cd.tue), groups: [], nRounds: 6, status: 'pending', left: 0 })
    const gIdx = comp.stages.length - 1
    comp.stages.push({
      type: 'ko', name: 'Eliminatorias', seedFrom: 'groups', seedStage: gIdx, rule: 'pens', neutralFinal: true, cur: 0, status: 'pending', left: 0,
      rounds: koRounds([
        ['Octavos de final', 2, [['A1', 'B2'], ['C1', 'D2'], ['E1', 'F2'], ['G1', 'H2'], ['B1', 'A2'], ['D1', 'C2'], ['F1', 'E2'], ['H1', 'G2']], cd.ko[1].map(cd.tue)],
        ['Cuartos de final', 2, QF8, cd.ko[2].map(cd.tue)], ['Semifinales', 2, SF4(2), cd.ko[3].map(cd.tue)], ['Final', 1, F2(3), [cd.finals.LIB]],
      ]),
    })
  }
  // CONMEBOL Sudamericana
  if (ent.SUD) {
    const comp = newCont(st, 'SUD')
    const slots = future([cd.qual[3].map(cd.thu)])
    addLadder(st, comp, ent.SUD.list, 32 - libDrop, slots, ['Primera fase'], ent.SUD.minDirect ?? 12)
    const ladderTeams = comp.stages[0]?.entries.flat() || []
    const direct = ent.SUD.list.filter((id) => !ladderTeams.includes(id)).slice(0, 32 - libDrop)
    const libLad = st.comps.LIB?.stages[0]?.type === 'ladder'
    comp.stages.push({ type: 'rr', name: 'Fase de grupos', draw: true, nGroups: 8, cycles: 2, size: 32, direct, dates: cd.lp.slice(0, 6).map(cd.thu), groups: [], nRounds: 6, status: 'pending', left: 0,
      waitFor: libLad ? [['LIB', 0]] : null })
    const gIdx = comp.stages.length - 1
    const libG = st.comps.LIB ? st.comps.LIB.stages.findIndex((s) => s.type === 'rr') : -1
    comp.stages.push({
      type: 'ko', name: 'Eliminatorias', seedFrom: 'groups', seedStage: gIdx, ext: libG >= 0 ? { comp: 'LIB', stage: libG, pos: 3 } : null,
      waitFor: libG >= 0 ? [['LIB', libG]] : null, rule: 'pens', neutralFinal: true, cur: 0, status: 'pending', left: 0,
      rounds: koRounds([
        ['Play-off', 2, [0, 1, 2, 3, 4, 5, 6, 7].map((g) => [`X${GL[7 - g]}`, `${GL[g]}2`]), cd.ko[0].map(cd.thu)],
        ['Octavos de final', 2, [0, 1, 2, 3, 4, 5, 6, 7].map((g) => [`${GL[g]}1`, `W1.${8 - g}`]), cd.ko[1].map(cd.thu)],
        ['Cuartos de final', 2, [['W2.1', 'W2.2'], ['W2.3', 'W2.4'], ['W2.5', 'W2.6'], ['W2.7', 'W2.8']], cd.ko[2].map(cd.thu)],
        ['Semifinales', 2, SF4(3), cd.ko[3].map(cd.thu)], ['Final', 1, F2(4), [cd.finals.SUD]],
      ]),
    })
  }
  // AFC Champions League Elite
  if (ent.AFC) {
    const comp = newCont(st, 'AFC')
    comp.stages.push({ type: 'swiss', name: 'Fase liga', regions: [{ name: 'Oeste' }, { name: 'Este' }], direct: ent.AFC.list, dates: cd.lp.map(cd.tue), status: 'pending', left: 0 })
    comp.stages.push({
      type: 'ko', name: 'Eliminatorias', seedFrom: 'groups', seedStage: 0, rule: 'pens', neutralFinal: true, cur: 0, status: 'pending', left: 0,
      rounds: koRounds([
        ['Octavos de final', 2, [['A1', 'A8'], ['A4', 'A5'], ['A2', 'A7'], ['A3', 'A6'], ['B1', 'B8'], ['B4', 'B5'], ['B2', 'B7'], ['B3', 'B6']], cd.ko[1].map(cd.tue)],
        ['Cuartos de final', 1, QF8, [cd.tue(cd.ko[2][0])]], ['Semifinales', 1, SF4(2), [cd.tue(cd.ko[3][0])]], ['Final', 1, F2(3), [cd.finals.AFC]],
      ]),
    })
  }
  // CAF Champions League
  if (ent.CAF) {
    const comp = newCont(st, 'CAF')
    const slots = future(cd.caf.qual)
    addLadder(st, comp, ent.CAF.list, 16, slots, LADDER_NAMES.CAF, ent.CAF.minDirect ?? 0)
    const ladderTeams = comp.stages[0]?.entries.flat() || []
    const direct = ent.CAF.list.filter((id) => !ladderTeams.includes(id)).slice(0, 16)
    comp.stages.push({ type: 'rr', name: 'Fase de grupos', draw: true, nGroups: 4, cycles: 2, size: 16, direct, dates: cd.caf.groups, groups: [], nRounds: 6, status: 'pending', left: 0 })
    const gIdx = comp.stages.length - 1
    comp.stages.push({
      type: 'ko', name: 'Eliminatorias', seedFrom: 'groups', seedStage: gIdx, rule: 'pens', neutralFinal: false, cur: 0, status: 'pending', left: 0,
      rounds: koRounds([
        ['Cuartos de final', 2, [['A1', 'B2'], ['B1', 'A2'], ['C1', 'D2'], ['D1', 'C2']], cd.caf.ko[0]],
        ['Semifinales', 2, [['W1.1', 'W1.3'], ['W1.2', 'W1.4']], cd.caf.ko[1]], ['Final', 2, F2(2), cd.caf.ko[2]],
      ]),
    })
  }
  // CONCACAF Champions Cup
  if (ent.CCC) {
    const comp = newCont(st, 'CCC')
    const seeds = ent.CCC.list.slice(0, 16).sort((a, b) => ratingValue(st, b) - ratingValue(st, a))
    comp.stages.push({
      type: 'ko', name: 'Eliminatorias', seedFrom: 'list', seeds, rule: 'pens', neutralFinal: false, cur: 0, status: 'pending', left: 0,
      rounds: koRounds([
        ['Octavos de final', 2, [['S1', 'S16'], ['S8', 'S9'], ['S4', 'S13'], ['S5', 'S12'], ['S2', 'S15'], ['S7', 'S10'], ['S3', 'S14'], ['S6', 'S11']], cd.ko[0].map(cd.tue)],
        ['Cuartos de final', 2, QF8, cd.ko[1].map(cd.tue)], ['Semifinales', 2, SF4(2), cd.ko[2].map(cd.tue)], ['Final', 1, F2(3), [cd.finals.CCC]],
      ]),
    })
  }
}

// ───────────── Partidas empezadas antes de las copas y las selecciones ─────────────
// Al cargarlas se añaden las competiciones de la temporada en curso que aún no han empezado (las copas, con las rondas
// que quedan; la Copa Asiática, la clasificación para la Eurocopa, la Copa Africana, la Copa Oro…)
// Copas de partidas antiguas que aún no han empezado: se rehacen con su formato real
export function upgradeSeasonCups(st) {
  const n = upgradeCups(st) + addLeagueCups(st)
  if (n) progressComps(st)
  return n
}

export function addMissingSeasonComps(st) {
  if (st.seasonOver || Object.values(st.comps).some((c) => c.kind === 'cup' || c.kind === 'nt')) return 0
  const Y = st.seasonYear
  const before = st.compOrder.length
  let prev = null
  if (Y !== 2026) {
    // campeones de la temporada anterior, del palmarés de la partida
    const label = seasonLabel(Y - 1)
    prev = { league: {}, cup: {}, cont: {} }
    for (const [cid, list] of Object.entries(st.honours || {})) {
      const h = list.find((x) => x.season === label)
      if (!h || h.champion == null) continue
      const L = LEAGUE_BY_ID[cid]
      if (L && Number(L.tier) === 1) prev.league[L.country] = { champ: h.champion }
      if (CONT[cid]) prev.cont[cid] = h.champion
    }
  }
  buildCups(st, Y, { first: Y === 2026, prev, from: st.date })
  buildNational(st, Y, { from: st.date })
  progressComps(st)
  return st.compOrder.length - before
}

// ───────────── Campeones de la temporada que acaba (supercopas y competiciones de campeones de la siguiente) ─────────────
export function seasonSnapshot(st) {
  const prev = { league: {}, cup: {}, cont: {} }
  for (const L of LEAGUES) {
    if (Number(L.tier) !== 1) continue
    const comp = st.comps[L.id]
    if (!comp) continue
    const t = finalTable(st, comp)
    const champ = comp.champion ?? t[0]?.id ?? null
    const runner = t.find((r) => r.id !== champ)?.id ?? null
    prev.league[L.country] = { champ, runner }
    // clasificación completa (cabezas de serie de las copas que se sortean por ranking, como la Coppa Italia)
    prev.table = prev.table || {}
    prev.table[L.country] = t.map((r) => r.id)
  }
  for (const comp of Object.values(st.comps)) {
    if (comp.champion == null) continue
    // (la copa de la liga, la Carabao Cup, no cuenta para la supercopa: la Community Shield es de la FA Cup)
    if (comp.kind === 'cup' && !comp.lc) {
      const s = comp.stages[comp.stages.length - 1]
      prev.cup[comp.country] = { champ: comp.champion, runner: s.rounds?.[s.rounds.length - 1]?.ties?.[0]?.l ?? null }
    }
    if (comp.kind === 'cont') prev.cont[comp.id] = comp.champion
  }
  return prev
}

// ───────────── Participantes ─────────────
function uniqueKeep(lists) {
  const seen = new Set()
  return lists.map((l) => l.filter((id) => { if (seen.has(id)) return false; seen.add(id); return true }))
}

function season1Entrants(st) {
  const ok = (id) => !!st.clubs[id]
  const byR = (a, b) => ratingValue(st, b) - ratingValue(st, a)
  const [ucl, uel, uecl] = uniqueKeep([SEASON1.UCL.filter(ok), SEASON1.UEL.filter(ok), SEASON1.UECL.filter(ok)])
  const lib = SEASON1.LIB.filter(ok).sort(byR)
  const sud = SEASON1.SUD.filter(ok).filter((id) => !lib.includes(id))
  sud.sort((a, b) => ((['BRA', 'ARG'].includes(st.clubs[b].country) ? 1 : 0) - (['BRA', 'ARG'].includes(st.clubs[a].country) ? 1 : 0)) || byR(a, b))
  // AFC: 12 por región
  const afc = SEASON1.AFC.filter(ok)
  const region = (id) => (WEST.has(st.clubs[id].country) ? 'W' : 'E')
  const afcList = []
  for (const R of ['W', 'E']) {
    let l = afc.filter((id) => region(id) === R).sort(byR).slice(0, 12)
    if (l.length < 12) {
      const extra = Object.values(st.clubs).filter((c) => c.conf === 'AFC' && c.league && region(c.id) === R && !afc.includes(c.id)).map((c) => c.id).sort(byR)
      l = [...l, ...extra.slice(0, 12 - l.length)]
    }
    afcList.push(...l)
  }
  const caf = SEASON1.CAF.filter(ok).sort(byR)
  // Concachampions: participantes reales + mejores de cada liga hasta 16
  const ccc = SEASON1.CCC.filter(ok)
  const quota = { MEX: 6, USA: 5, CRC: 1, HON: 1, GUA: 1, SLV: 1, CAN: 1 }
  for (const [code, q] of Object.entries(quota)) {
    const have = ccc.filter((id) => st.clubs[id].country === code).length
    const L = topLeagueOf(code)
    const pool = Object.values(st.clubs).filter((c) => (L ? c.league === L.id : c.country === code && c.guest) && !ccc.includes(c.id)).map((c) => c.id).sort(byR)
    ccc.push(...pool.slice(0, Math.max(0, q - have)))
  }
  if (ccc.length < 16) {
    const pool = Object.values(st.clubs).filter((c) => c.conf === 'CONCACAF' && c.league && !ccc.includes(c.id)).map((c) => c.id).sort(byR)
    ccc.push(...pool.slice(0, 16 - ccc.length))
  }
  return {
    UCL: { direct: ucl, qual: [] }, UEL: { direct: uel, qual: [] }, UECL: { direct: uecl, qual: [] },
    LIB: { list: lib, minDirect: 28 }, SUD: { list: sud, minDirect: 12 }, AFC: { list: afcList }, CAF: { list: caf, minDirect: 0 }, CCC: { list: ccc.slice(0, 16) },
  }
}

// Orden de los clubes de una asociación al terminar la temporada (liga o «liga virtual» de invitados)
function assocOrder(st, code) {
  const L = topLeagueOf(code)
  if (L && st.comps[L.id]) return seasonOrder(st, st.comps[L.id])
  const guests = Object.values(st.clubs).filter((c) => c.guest && c.country === code)
  return guests.map((c) => ({ id: c.id, v: ratingValue(st, c.id) + (rand() - 0.5) * 6 })).sort((a, b) => b.v - a.v).map((x) => x.id)
}

export function computeEntrants(st) {
  const ranking = coefRanking(st)
  const eps = europeanPerformanceSpots(st)
  const out = { UCL: { direct: [], qual: [] }, UEL: { direct: [], qual: [] }, UECL: { direct: [], qual: [] } }
  const taken = new Set()
  const holders = [st.comps.UCL?.champion, st.comps.UEL?.champion].filter((x) => x != null && st.clubs[x])
  for (const h of holders) { out.UCL.direct.push(h); taken.add(h) }
  for (const r of ranking) {
    const [cl, el, ecl] = r.places
    let order = assocOrder(st, r.code).filter((id) => !taken.has(id))
    // play-off europeo: su ganador ocupa la plaza siguiente a la del campeón (la de copa, que no se juega, pasa al mejor
    // clasificado que quede, como manda la UEFA cuando el campeón de copa ya está clasificado)
    const epo = st.comps[`EPO-${topLeagueOf(r.code)?.id}`]
    if (epo?.champion != null && order.includes(epo.champion) && order.length > 1) order = [order[0], epo.champion, ...order.slice(1).filter((x) => x !== epo.champion)]
    let i = 0
    const take = () => { while (i < order.length && taken.has(order[i])) i++; const id = order[i++]; if (id != null) taken.add(id); return id }
    const extra = eps.has(r.code) ? 1 : 0
    for (let k = 0; k < cl + extra; k++) {
      const id = take(); if (id == null) break
      if (k < uclDirect(r.rank) || k >= cl) out.UCL.direct.push(id); else out.UCL.qual.push(id)
    }
    for (let k = 0; k < el; k++) { const id = take(); if (id == null) break; if (k < uelDirect(r.rank)) out.UEL.direct.push(id); else out.UEL.qual.push(id) }
    for (let k = 0; k < ecl; k++) { const id = take(); if (id == null) break; if (k < ueclDirect(r.rank)) out.UECL.direct.push(id); else out.UECL.qual.push(id) }
  }
  // el resto de confederaciones: cupos fijos
  const quotaList = (quota, skip) => {
    const list = []
    for (const [code, q] of Object.entries(quota)) {
      const order = assocOrder(st, code).filter((id) => !skip.has(id))
      list.push(...order.slice(0, q))
    }
    return list
  }
  const libSkip = new Set()
  const libHolders = [st.comps.LIB?.champion, st.comps.SUD?.champion].filter((x) => x != null && st.clubs[x])
  libHolders.forEach((h) => libSkip.add(h))
  // Libertadores: campeones vigentes + cupos; los primeros de cada país, directos
  const lib = [...libHolders]
  const libQual = []
  for (const [code, q] of Object.entries(QUOTAS.LIB)) {
    const order = assocOrder(st, code).filter((id) => !libSkip.has(id))
    const nDirect = code === 'BRA' || code === 'ARG' ? 5 : code === 'BOL' || code === 'VEN' ? 2 : 2
    order.slice(0, q).forEach((id, k) => { (k < nDirect ? lib : libQual).push(id); libSkip.add(id) })
  }
  const sudList = []
  for (const [code, q] of Object.entries(QUOTAS.SUD)) {
    const L = topLeagueOf(code)
    const c = L && st.comps[L.id]
    // finalistas derrotados de cada torneo corto (Liga FUTVE), si la liga lo prevé
    const first = L?.sudRunnersUp && c?.phases ? c.phases.map((ph) => { const s = c.stages[ph.last]; return s?.type === 'ko' ? s.rounds[s.rounds.length - 1].ties?.[0]?.l : null }) : []
    const order = [...new Set([...first, ...assocOrder(st, code)])].filter((id) => id != null && !libSkip.has(id))
    sudList.push(...order.slice(0, q))
  }
  const sud = sudList
  sud.sort((a, b) => ((['BRA', 'ARG'].includes(st.clubs[b].country) ? 1 : 0) - (['BRA', 'ARG'].includes(st.clubs[a].country) ? 1 : 0)))
  const afcW = quotaList(QUOTAS.AFC_W, new Set()), afcE = quotaList(QUOTAS.AFC_E, new Set())
  const fillAFC = (list, codes) => {
    for (const code of codes) {
      if (list.length >= 12) break
      const more = assocOrder(st, code).filter((id) => !list.includes(id))
      list.push(...more.slice(0, 12 - list.length))
    }
    return list.slice(0, 12)
  }
  const caf = quotaList(QUOTAS.CAF, new Set())
  for (const code of Object.keys(COUNTRIES)) {
    if (COUNTRIES[code].conf !== 'CAF' || QUOTAS.CAF[code]) continue
    const o = assocOrder(st, code)
    if (o.length) caf.push(o[0])
  }
  const ccc = quotaList(QUOTAS.CCC, new Set())
  for (const code of ['MEX', 'USA']) {
    if (ccc.length >= 16) break
    ccc.push(...assocOrder(st, code).filter((id) => !ccc.includes(id)).slice(0, 16 - ccc.length))
  }
  return {
    ...out,
    LIB: { list: [...lib, ...libQual], minDirect: Math.min(28, lib.length) }, SUD: { list: sud, minDirect: 12 },
    AFC: { list: [...fillAFC(afcW, ['KSA']), ...fillAFC(afcE, ['JPN', 'CHN', 'AUS'])] }, CAF: { list: caf.sort((a, b) => ratingValue(st, b) - ratingValue(st, a)), minDirect: 0 },
    CCC: { list: ccc.slice(0, 16) },
  }
}

// ───────────── Ascensos y descensos ─────────────
export function computeMoves(st) {
  const moves = []
  for (const L of LEAGUES) {
    const comp = st.comps[L.id]
    const low = lowerLeague(L.id)
    if (!comp || !low || !st.comps[low.id]) continue
    const lowComp = st.comps[low.id]
    const ok = (id) => canPromote(st, id, L.tier, true)
    const lowGroups = () => lowComp.stages.find((x) => x.type === 'rr')?.groups.map((g, gi) => groupRows(st, lowComp, gi)) || []
    // descensos directos
    const down = L.down?.direct || 0
    let relegated = []
    if (down) {
      if (L.down.perGroup && comp.stages.find((x) => x.type === 'rr')?.groups.length > 1) {
        const gs = comp.stages.find((x) => x.type === 'rr').groups.map((g, gi) => groupRows(st, comp, gi))
        relegated = gs.flatMap((rows) => rows.slice(-down).map((r) => r.id))
      } else relegated = finalTable(st, comp).slice(-down).map((r) => r.id)
    }
    // perdedores del play-out por la permanencia
    const pl = st.comps[`PL-${L.id}`]
    if (pl && pl.done) for (const id of poLosers(pl.stages[0])) if (!relegated.includes(id) && st.clubs[id]?.league === L.id) relegated.push(id)
    // ascensos directos
    let promoted = []
    const up = upOf(st, low) || {}
    if (up.zoneWinners) promoted = lowGroups().map((rows) => rows.find((r) => ok(r.id))?.id).filter((x) => x != null)
    else if (up.direct) {
      if (up.byKO) promoted = koOrder(st, lowComp).filter(ok).slice(0, up.direct)
      else if (up.perGroup) promoted = lowGroups().flatMap((rows, gi) => (!up.groups || up.groups.includes(gi)) ? rows.filter((r) => ok(r.id)).slice(0, up.direct).map((r) => r.id) : [])
      else promoted = finalTable(st, lowComp).filter((r) => ok(r.id)).slice(0, up.direct).map((r) => r.id)
    }
    // play-off (puede tener varios ganadores; los equipos de la superior que pierden bajan)
    const po = st.comps[`PO-${low.id}`]
    if (po && po.done) {
      const winners = po.winners || (po.champion != null ? [po.champion] : [])
      const upperEntrants = (po.stages[0].seeds || []).filter((id) => id != null && st.clubs[id].league === L.id)
      for (const w of winners) if (st.clubs[w]?.league === low.id && !promoted.includes(w)) promoted.push(w)
      for (const id of upperEntrants) if (!winners.includes(id) && !relegated.includes(id)) relegated.push(id)
    }
    // equilibrio de plazas (mismo nº de clubes en cada categoría)
    const k = Math.min(promoted.length, relegated.length)
    const pr = promoted.slice(0, k), rl = relegated.slice(relegated.length - k)
    for (const id of rl) moves.push({ club: id, from: L.id, to: low.id, kind: 'down' })
    for (const id of pr) moves.push({ club: id, from: low.id, to: L.id, kind: 'up' })
  }
  return resolveReserves(st, moves)
}

// ───────────── Filiales: nunca en la misma categoría que su primer equipo ni por encima ─────────────
// · Si el primer equipo baja a la categoría de su filial, el filial baja a la de abajo aunque haya quedado arriba en la
//   tabla, y se salva el mejor de los que bajaban de esa categoría (como en España: el Girona baja a Primera Federación
//   y el Girona B, que estaba ahí, baja a Segunda Federación).
// · Si el filial iba a subir a la categoría de su primer equipo (o a la que baja el primer equipo ese mismo año), no
//   sube y sube el siguiente de la tabla.
// · En la última categoría del juego no hay dónde bajarlo: si la liga tiene grupos, cada uno juega en un grupo distinto
//   (separateReserves); si es de un solo grupo, el filial se queda sin liga (como si bajara a una regional) y la liga
//   juega con uno menos hasta que el primer equipo vuelva a subir: entonces el filial vuelve a su liga.
// Lo mismo entre un filial y su propio filial (el Sevilla Atlético y el Sevilla C).
function resolveReserves(st, moves) {
  const tierOf = (lid) => LEAGUE_BY_ID[lid]?.tier ?? 99
  const countryOf = (lid) => LEAGUE_BY_ID[lid]?.country
  // índice club → movimiento (se rehace tras cada cambio: son pocos)
  let byClub = new Map()
  const reindex = () => { byClub = new Map(moves.map((m) => [m.club, m])) }
  reindex()
  const moveOf = (id) => byClub.get(id)
  const finalLeague = (id) => { const m = byClub.get(id); return m ? m.to : st.clubs[id]?.league || null }
  const drop = (m) => { moves.splice(moves.indexOf(m), 1); reindex() }
  const add = (m) => { moves.push(m); byClub.set(m.club, m) }
  const clubs = Object.values(st.clubs)
  const counts = () => { const n = new Map(); for (const c of clubs) { const l = finalLeague(c.id); if (l) n.set(l, (n.get(l) || 0) + 1) } return n }
  // tamaño de cada liga antes de los movimientos (y el que debe tener después)
  const before = new Map()
  for (const c of clubs) if (c.league) before.set(c.league, (before.get(c.league) || 0) + 1)
  const expected = new Map(before)
  const orders = new Map()
  const orderOf = (lid) => {
    if (!orders.has(lid)) {
      const out = new Map(), comp = st.comps[lid]
      if (comp) {
        const rr = comp.stages.find((x) => x.type === 'rr')
        if (rr && rr.groups.length > 1) rr.groups.forEach((g, gi) => groupRows(st, comp, gi).forEach((r, i) => out.set(r.id, { gi, pos: i + 1, ppg: r.pts / Math.max(1, r.pj) })))
        else {
          const list = upOf(st, LEAGUE_BY_ID[lid])?.byKO ? koOrder(st, comp) : finalTable(st, comp).map((r) => r.id)
          list.forEach((id, i) => out.set(id, { gi: 0, pos: i + 1, ppg: 1 - i / 1000 }))
        }
      }
      orders.set(lid, out)
    }
    return orders.get(lid)
  }
  // ¿puede jugar `id` en `lid` la próxima temporada? (un filial, solo por debajo de su primer equipo)
  const allowedIn = (id, lid) => {
    const c = st.clubs[id]
    if (!c?.reserve) return true
    if (c.reserve === true) return tierOf(lid) >= tierOf(c.league)
    const min = RESERVE_MIN_TIER[c.country]
    if (min && tierOf(lid) < min) return false
    const pl = finalLeague(c.reserve)
    if (!pl) return tierOf(lid) >= tierOf(c.league)
    return countryOf(pl) !== countryOf(lid) || tierOf(pl) < tierOf(lid)
  }
  // el mejor colocado de `from` que puede subir a `to` y aún no se mueve (primero de su mismo grupo)
  const nextUp = (from, to, likeId) => {
    const ord = orderOf(from), g0 = ord.get(likeId)?.gi
    const cand = [...ord.entries()].filter(([id]) => !moveOf(id) && id !== likeId && st.clubs[id]?.league === from && allowedIn(id, to))
    cand.sort((a, b) => ((a[1].gi === g0 ? 0 : 1) - (b[1].gi === g0 ? 0 : 1)) || a[1].pos - b[1].pos || b[1].ppg - a[1].ppg)
    return cand[0]?.[0] ?? null
  }
  const changed = { n: 0 }
  // 1) conflictos
  const resolveConflicts = () => {
    let any = false
    for (const R of clubs) {
      if (typeof R.reserve !== 'number') continue
      const P = st.clubs[R.reserve]
      if (!P) continue
      const rl = finalLeague(R.id), pl = finalLeague(P.id)
      if (!rl || !pl || countryOf(rl) !== countryOf(pl) || tierOf(rl) > tierOf(pl)) continue
      const mR = moveOf(R.id)
      if (mR && mR.kind === 'up') {
        // iba a subir a la categoría de su primer equipo: no sube; sube el siguiente
        drop(mR)
        const rep = nextUp(mR.from, mR.to, R.id)
        if (rep != null) add({ club: rep, from: mR.from, to: mR.to, kind: 'up' })
        any = true
        continue
      }
      const target = lowerLeague(pl)
      if (target && st.comps[target.id]) {
        // baja a la categoría de debajo de la de su primer equipo
        if (mR) drop(mR)
        if (R.league !== target.id) add({ club: R.id, from: R.league, to: target.id, kind: 'down', reserveOf: P.id })
        any = true
        continue
      }
      // última categoría del juego
      const L = LEAGUE_BY_ID[rl]
      const grouped = (L?.stages?.[0]?.groups || L?.phases?.[0]?.stages?.[0]?.groups || st.comps[rl]?.stages.find((x) => x.type === 'rr')?.groups.length > 1)
      if (grouped) continue // grupos distintos (separateReserves)
      if (R.id === st.clubId || mR) continue // (el club del usuario no se queda nunca sin liga)
      add({ club: R.id, from: R.league, to: null, kind: 'out', reserveOf: P.id })
      expected.set(R.league, (expected.get(R.league) || 0) - 1)
      any = true
    }
    // filiales sin liga que pueden volver (su primer equipo ya está por encima de su liga)
    for (const D of clubs) {
      if (D.league || !D.dormant || moveOf(D.id)) continue
      const pl = typeof D.reserve === 'number' ? finalLeague(D.reserve) : null
      if (!pl || (countryOf(pl) === countryOf(D.dormant) && tierOf(pl) >= tierOf(D.dormant))) continue
      add({ club: D.id, from: null, to: D.dormant, kind: 'in' })
      expected.set(D.dormant, (expected.get(D.dormant) || 0) + 1)
      any = true
    }
    if (any) changed.n++
    return any
  }
  // 2) mismo número de clubes en cada categoría: se salva el mejor de los que bajaban (o sube el siguiente) donde falta
  //    uno; donde sobra, no sube el último de los que subían (o baja el último que se salvaba)
  const rebalance = () => {
    let any = false
    let n = counts()
    const off = new Set([...new Set([...n.keys(), ...expected.keys()])].filter((lid) => (n.get(lid) || 0) !== (expected.get(lid) || 0)).map(countryOf))
    for (const code of off) {
      const ls = (LEAGUES_BY_COUNTRY[code] || []).filter((L) => st.comps[L.id]).sort((a, b) => a.tier - b.tier)
      for (const L of ls) {
        for (let guard = 0; guard < 6; guard++) {
          const diff = (n.get(L.id) || 0) - (expected.get(L.id) || 0)
          if (!diff) break
          const low = lowerLeague(L.id)
          const ord = orderOf(L.id)
          if (diff < 0) {
            const saved = moves.filter((m) => m.from === L.id && m.kind === 'down' && !m.reserveOf && allowedIn(m.club, L.id))
              .sort((a, b) => (ord.get(b.club)?.ppg ?? 0) - (ord.get(a.club)?.ppg ?? 0) || (ord.get(a.club)?.pos ?? 99) - (ord.get(b.club)?.pos ?? 99))[0]
            if (saved) { drop(saved); any = true; n = counts(); continue }
            const rep = low && st.comps[low.id] ? nextUp(low.id, L.id, null) : null
            if (rep != null) { add({ club: rep, from: low.id, to: L.id, kind: 'up' }); any = true; n = counts(); continue }
            break // última categoría: juega con uno menos
          } else {
            const ups = moves.filter((m) => m.to === L.id && m.kind === 'up')
            const lastUp = ups.sort((a, b) => (orderOf(b.from).get(b.club)?.pos ?? 0) - (orderOf(a.from).get(a.club)?.pos ?? 0))[0]
            if (lastUp) { drop(lastUp); any = true; n = counts(); continue }
            const stay = [...ord.entries()].filter(([id]) => !moveOf(id) && st.clubs[id]?.league === L.id && low && st.comps[low.id]).sort((a, b) => a[1].ppg - b[1].ppg || b[1].pos - a[1].pos)[0]
            if (stay) { add({ club: stay[0], from: L.id, to: low.id, kind: 'down' }); any = true; n = counts(); continue }
            break
          }
        }
      }
    }
    return any
  }
  for (let k = 0; k < 6; k++) {
    const a = resolveConflicts()
    const b = rebalance()
    if (!a && !b) break
  }
  return moves
}

// En la última categoría del juego (sin descensos), un filial y su primer equipo (o su propio filial) nunca en el mismo
// grupo: el filial cambia de grupo con el club más cercano del grupo vecino
function separateReserves(st, groups) {
  if (groups.length < 2) return
  const family = (a, b) => st.clubs[a]?.reserve === b || st.clubs[b]?.reserve === a
  const geo = (id) => st.clubs[id]?.geo
  const center = (g) => { const p = g.teams.map(geo).filter(Boolean); return p.length ? [p.reduce((x, q) => x + q[0], 0) / p.length, p.reduce((x, q) => x + q[1], 0) / p.length] : null }
  const dist = (a, b) => (a && b ? km(a, b) : 1e9)
  for (let guard = 0; guard < 40; guard++) {
    let hit = null
    for (const [gi, g] of groups.entries()) {
      for (const id of g.teams) {
        const c = st.clubs[id]
        if (typeof c?.reserve === 'number' && g.teams.includes(c.reserve)) { hit = { gi, id }; break }
      }
      if (hit) break
    }
    if (!hit) return
    const g = groups[hit.gi], gc = center(g), rGeo = geo(hit.id) || gc
    let best = null
    for (const [gj, h] of groups.entries()) {
      if (gj === hit.gi || h.teams.some((x) => family(x, hit.id))) continue
      for (const other of h.teams) {
        if (g.teams.some((x) => x !== hit.id && family(x, other))) continue
        const d = dist(rGeo, center(h)) + dist(geo(other) || center(h), gc)
        if (!best || d < best.d) best = { gj, other, d }
      }
    }
    if (!best) return
    const h = groups[best.gj]
    g.teams[g.teams.indexOf(hit.id)] = best.other
    h.teams[h.teams.indexOf(best.other)] = hit.id
    st.clubs[best.other].group = g.name
    st.clubs[hit.id].group = h.name
  }
}

// Orden de una liga con fase final: campeón, finalista, eliminados de cada ronda (de la última a la primera) y el resto
export function koOrder(st, comp) {
  const out = []
  const push = (id) => { if (id != null && !out.includes(id)) out.push(id) }
  push(comp.champion)
  const ko = [...comp.stages].reverse().find((s) => s.type === 'ko' && !s.final)
  if (ko) for (let r = ko.rounds.length - 1; r >= 0; r--) for (const t of ko.rounds[r].ties || []) { push(t.w); push(t.l) }
  for (const r of finalTable(st, comp)) push(r.id)
  return out
}

export function applyMoves(st, moves) {
  for (const m of moves) {
    const c = st.clubs[m.club]
    if (!c) continue
    // filial que se queda sin liga (su primer equipo bajó a la suya, la última del juego) o que vuelve a ella
    if (m.to == null) { c.dormant = m.from; c.league = null; c.tier = null; c.group = null; continue }
    if (c.dormant) delete c.dormant
    c.league = m.to
    c.tier = LEAGUE_BY_ID[m.to].tier
    // la zona/conferencia se reasigna al construir la nueva temporada
    if (LEAGUE_BY_ID[m.to].stages?.[0]?.groups || LEAGUE_BY_ID[m.to].phases?.[0]?.stages?.[0]?.groups) c.group = null
  }
}

// ───────────── Zonas de la clasificación ─────────────
export function leagueZones(st, lid, gi = null) {
  const L = LEAGUE_BY_ID[lid]
  const comp = st.comps[lid]
  if (!L || !comp) return []
  const ranked = groupRanked(L)
  const rr0 = comp.stages.find((x) => x.type === 'rr')
  if (ranked && gi != null && rr0?.groups.length > 1) return groupZones(st, L, comp, gi)
  const n = comp.teams.length
  const zones = []
  const conf = COUNTRIES[L.country].conf
  if (L.tier === 1) {
    if (conf === 'UEFA') {
      const r = coefRanking(st).find((x) => x.code === L.country)
      if (r) {
        const [cl, el, ecl] = r.places
        const eps = europeanPerformanceSpots(st).has(L.country)
        let p = 1
        const dcl = uclDirect(r.rank)
        if (dcl) { zones.push({ from: p, to: p + Math.min(dcl, cl) - 1, kind: 'ucl', label: 'Champions League' }); p += Math.min(dcl, cl) }
        if (cl > dcl) { zones.push({ from: p, to: p + cl - dcl - 1, kind: 'uclq', label: 'Champions League (previa)' }); p += cl - dcl }
        if (eps) { zones.push({ from: p, to: p, kind: 'ucl', label: 'Champions League (plaza por rendimiento europeo)' }); p++ }
        if (el) { zones.push({ from: p, to: p + el - 1, kind: 'uel', label: 'Europa League' }); p += el }
        if (ecl) { zones.push({ from: p, to: p + ecl - 1, kind: 'uecl', label: 'Conference League' }); p += ecl }
        if (L.euroPlayoff) {
          // Cymru Premier: del 2.º al 7.º se juega un play-off por la plaza de la Conference League
          const ps = L.euroPlayoff.entrants.filter((e) => e.league === lid).map((e) => e.pos)
          const lo = Math.min(...ps), hi = Math.max(...ps)
          for (let i = zones.length - 1; i >= 0; i--) if (['uel', 'uecl'].includes(zones[i].kind) && zones[i].to >= lo) zones.splice(i, 1)
          zones.push({ from: lo, to: hi, kind: 'uecl', label: L.euroPlayoff.name || 'Play-off europeo' })
        }
      }
    } else if (conf === 'CONMEBOL') {
      const q = QUOTAS.LIB[L.country] || 0, s = QUOTAS.SUD[L.country] || 0
      if (q) zones.push({ from: 1, to: q, kind: 'ucl', label: 'Copa Libertadores' })
      if (s) zones.push({ from: q + 1, to: q + s, kind: 'uel', label: 'Copa Sudamericana' })
    } else if (conf === 'AFC') {
      const q = QUOTAS.AFC_W[L.country] || QUOTAS.AFC_E[L.country] || 0
      if (q) zones.push({ from: 1, to: q, kind: 'ucl', label: 'AFC Champions League Elite' })
    } else if (conf === 'CAF') {
      const q = QUOTAS.CAF[L.country] || 1
      zones.push({ from: 1, to: q, kind: 'ucl', label: 'CAF Champions League' })
    } else if (conf === 'CONCACAF') {
      const q = QUOTAS.CCC[L.country] || 0
      if (q) zones.push({ from: 1, to: q, kind: 'ucl', label: 'Copa de Campeones CONCACAF' })
    }
  }
  const U = upOf(st, L)
  if (U && !ranked) {
    const d = U.zoneWinners ? 0 : U.direct || 0
    if (d) zones.push({ from: 1, to: d, kind: 'up', label: `Ascenso a ${upperLeague(lid)?.short || 'la categoría superior'}` })
    const own = (U.playoff?.entrants || []).filter((e) => e.league === lid).map((e) => e.pos)
    if (own.length) zones.push({ from: Math.min(...own), to: Math.max(...own), kind: 'upq', label: 'Play-off de ascenso' })
  }
  const low = lowerLeague(lid)
  if (low && st.comps[low.id] && L.down && !L.down.perGroup) {
    const d = L.down.direct || 0
    const poPos = (upOf(st, low)?.playoff?.entrants || []).filter((e) => e.league === lid).map((e) => e.pos)
    if (poPos.length) zones.push({ from: Math.min(...poPos), to: Math.max(...poPos), kind: 'downq', label: 'Play-off de descenso' })
    const plPos = (L.down.playout?.entrants || []).filter((e) => e.pos).map((e) => e.pos)
    if (plPos.length) zones.push({ from: Math.min(...plPos), to: Math.max(...plPos), kind: 'downq', label: L.down.playout.name || 'Play-out' })
    if (d) zones.push({ from: n - d + 1, to: n, kind: 'down', label: `Descenso a ${low.short}` })
  }
  // eliminatoria por el título (MLS, A-League, liguilla…)
  const ko = comp.stages.find((s) => s.type === 'ko' && !s.final)
  if (ko && ko.per === 'table' && ko.seedsN && comp.phases.length === 1) zones.push({ from: 1, to: ko.seedsN, kind: 'po', label: ko.name, side: true })
  return zones
}

// Zonas de un grupo concreto en ligas por grupos
function groupZones(st, L, comp, gi) {
  const zones = []
  const size = comp.stages.find((x) => x.type === 'rr').groups[gi]?.teams.length || 0
  const upName = upperLeague(L.id)?.short || 'la categoría superior'
  const U = upOf(st, L)
  if (U) {
    const d = U.zoneWinners ? 1 : (U.perGroup && (!U.groups || U.groups.includes(gi)) ? U.direct || 0 : 0)
    if (d) zones.push({ from: 1, to: d, kind: 'up', label: `Ascenso a ${upName}` })
    const own = (U.playoff?.entrants || []).filter((e) => e.league === L.id && e.group === gi).map((e) => e.pos)
    if (own.length) zones.push({ from: Math.min(...own), to: Math.max(...own), kind: 'upq', label: d ? 'Play-off de ascenso' : `Play-off de ascenso (campeón)` })
  }
  const low = lowerLeague(L.id)
  if (low && st.comps[low.id] && L.down?.perGroup) {
    const P = L.down.playout
    const plPos = (P?.entrants || []).filter((e) => e.league === L.id && (e.group == null || e.group === gi) && e.pos).map((e) => e.pos)
    if (plPos.length) zones.push({ from: Math.min(...plPos), to: Math.max(...plPos), kind: 'downq', label: P.name || 'Play-out' })
    const worst = (P?.entrants || []).find((e) => e.worst)
    if (worst) zones.push({ from: worst.worst.pos, to: worst.worst.pos, kind: 'downq', label: `${P.name || 'Play-out'} (los ${P.entrants.filter((e) => e.worst).length} peores ${worst.worst.pos}.º)` })
    if (L.down.direct) zones.push({ from: size - L.down.direct + 1, to: size, kind: 'down', label: `Descenso a ${low.short}` })
  }
  // fase final con cruces entre grupos (Liga FUTVE 2): clasificados directos y repesca de este grupo
  const ko = comp.stages.find((s) => s.type === 'ko' && !s.final && (s.per === 'cross' || s.per === 'group'))
  if (ko) {
    const re = new RegExp(`^${GL[gi]}(\\d+)$`)
    const posIn = (rounds) => rounds.flatMap((R) => R.pairs.flat()).map((ref) => re.exec(ref || '')).filter(Boolean).map((m) => Number(m[1]))
    const prelim = ko.rounds.length > 1 && ko.rounds[0].pairs.length < ko.rounds[1].pairs.length
    const main = posIn(prelim ? ko.rounds.slice(1) : ko.rounds), pre = prelim ? posIn([ko.rounds[0]]) : []
    if (main.length) zones.push({ from: Math.min(...main), to: Math.max(...main), kind: 'po', label: ko.name })
    if (pre.length) zones.push({ from: Math.min(...pre), to: Math.max(...pre), kind: 'upq', label: ko.rounds[0].name })
  }
  return zones
}

// ───────────── Ganchos (premios, fin de competición): los define la carrera ─────────────
export const HOOKS = { prize: null, compDone: null }
function prizeHook(st, comp, clubId, kind, extra) {
  HOOKS.prize?.(st, comp, clubId, kind, extra)
}

export { lowerLeague, upperLeague, groupTeams }

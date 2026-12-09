// Lógica de la carrera («Mundo»): creación de partida, calendario global, jornadas de todas las
// competiciones, estadísticas, mercado de fichajes, finanzas, bandeja de entrada y noticias.
import clubsData from '../data/clubs.json'
import {
  FORMATIONS, DEFAULT_TACTICS, compatOf, slotOvr, slotPenalty, POS_GROUP, TV_INCOME, COMMERCIAL_INCOME, INJURIES,
} from './constants'
import { simulateMatch, matchResult, createMatch, expectedGoals } from './engine'
import { addDays, ageAt, chance, clamp, daysBetween, money, rand, randInt, pick, windowAt, nextWindow, fmtDateLong, weightedPick, injuryLeft, spanText } from './utils'
import { COUNTRIES, LEAGUES, LEAGUE_BY_ID, CLUB_BASE, basePlayers, LEAGUES_BY_COUNTRY, baseInfoOf, baseFreeAgents, FREE_AGENTS_V, basePlayersReleased } from './world/data'
import {
  buildSeason, progressComps, finalTable, seasonOrder, leagueZones, computeMoves, applyMoves, computeEntrants, initCoefficients,
  coefCurrent, contMatchCoef, HOOKS, CONT, seasonLabel, lowerLeague, upperLeague, groupRanked, groupRows, groupIndexOf, canPromote, seasonSnapshot,
  buildPreseason, isFriendly, PRE_ID, forceFinishComp, repairCoefficients,
} from './world/season'
import { ensureNations, refreshSquads, saveNationalState, ntCompDone, NT_BY_FLAG } from './world/nations'
import { fixturesOnDate, fixturesOfComp, fixturesOfClub, fxById, markPlayed, groupTable, combinedTable, aggregateBefore, tableFrom, dropFixtureIndex } from './world/comps'
import { squadOf as squadIdx, squadSize, invalidateSquads, invalidateRating, ratingValue, setClub, addPlayer, removePlayer, allPlayers } from './world/squads'
import { quickSim, extraTime } from './world/quick'
import { rotationPlan, restSet, hasRotation, rotationValue } from './rotation'
import { computeAwards } from './awards'
import { randomEventsDay, pruneSeasonEvents } from './randomEvents'
import { squadNeeds, chooseNeededGroup, canSparePlayer, bestAcademyCandidate, academyBusinessFloor, roleNeedWeight } from './squadPlanning'
import { reportIssue, safeStep } from './issues'
import { seasonPrizes, leagueScale } from './prizes'
import { NATIONAL_ONLY, ATHLETIC, P_DOMESTIC_LOW, allowedFor, lowTier, flagOfClub, natWeight, skipForeignLow, domestic } from './policy'
import { ensureFacilities, facOf, upgradeFacility, relegationPenalty, aiInvestFacilities, focusInvest, trainMonthly, trainSeason, trainVeteranRelief, academyIntake, FAC_LABEL } from './facilities'
import { roundMoney, marketValue, capValues } from './value'
import { rollAcademy, ACADEMY_Q, seeded } from './academy'

// la partida empieza el lunes siguiente a la final del Mundial 2026: tres semanas y media de mercado y pretemporada
// (tres amistosos) antes de que arranquen las ligas
export const START_DATE = '2026-07-20'
export const SAVE_KEY = 'misterfc:career:v3'

export const CLUB_BY_ID = CLUB_BASE
export const CLUBS = Object.values(CLUB_BASE)
const LALIGA_PLAYERS = new Map(clubsData.flatMap((c) => c.players.map((p) => [p.id, p])))

const AI_FORMATION = {
  418: '4-2-3-1', 131: '4-2-3-1', 13: '4-4-2', 1050: '4-4-2', 681: '4-3-3', 150: '4-2-3-1', 621: '4-2-3-1', 940: '3-4-3',
  368: '4-2-3-1', 1049: '4-4-2', 714: '4-3-3', 897: '4-3-3', 630: '4-4-2', 367: '4-3-3', 3709: '4-4-2', 3368: '4-2-3-1',
  331: '4-4-2', 1531: '3-4-3', 1108: '4-4-2', 1084: '4-2-3-1',
}
const AI_TACTICS = {
  131: { style: 'possession', pressing: 'high_press', defLine: 'high_line' },
  418: { style: 'counter_attack' },
  13: { style: 'counter_attack', pressing: 'standard', defLine: 'deep' },
  3709: { style: 'direct', pressing: 'high_press' },
  621: { pressing: 'high_press' },
  681: { style: 'possession' },
  150: { style: 'possession' },
  714: { style: 'possession' },
  1108: { defLine: 'deep' },
  1049: { style: 'direct' },
}
const GENERIC_FORMATIONS = ['4-3-3', '4-2-3-1', '4-4-2', '4-2-3-1', '4-3-3', '4-1-4-1', '3-5-2', '4-4-2']

// ───────────────────────── Utilidades de estado ─────────────────────────
export const squadOf = (st, clubId) => squadIdx(st, clubId)
export const userClub = (st) => st.clubs[st.clubId]
export const isAvailable = (p) => !p.injury && !(p.susp > 0)
export const seasonEndYear = (st) => st.seasonYear + 1
export const wageBill = (st, clubId) => squadOf(st, clubId).reduce((a, p) => a + p.wage, 0)
export const squadValue = (st, clubId) => squadOf(st, clubId).reduce((a, p) => a + p.value, 0)
export const userLeague = (st) => st.clubs[st.clubId]?.league
export const leagueOf = (lid) => LEAGUE_BY_ID[lid]
export { COUNTRIES, LEAGUES, LEAGUE_BY_ID, LEAGUES_BY_COUNTRY, CONT, seasonLabel }

function blankStats() {
  return { apps: 0, starts: 0, mins: 0, goals: 0, assists: 0, yel: 0, red: 0, rSum: 0, rN: 0, cs: 0, ga: 0, motm: 0 }
}
export function avgRating(p) {
  return p.stats?.rN ? p.stats.rSum / p.stats.rN : null
}
function nextId(st, prefix) {
  st.seq = (st.seq || 1) + 1
  return `${prefix}${st.seq}`
}
function clauseFor(p, rep) {
  const mult = rep >= 5 ? 6 : rep === 4 ? 4 : rep === 3 ? 3 : 2.5
  let c = Math.max(p.value * mult, 2e6)
  if (rep >= 5 && p.ovr >= 86) c = Math.max(c, 1e9)
  return roundMoney(c)
}
// (el redondeo del dinero vive en value.js, con el valor de mercado de los jugadores)
export { roundMoney, marketValue, capValues }

export function teamStrength(st, clubId) {
  // selecciones: su convocatoria
  const base = st.clubs[clubId]?.nt ? (st.ntSquads?.[clubId] || []).map((id) => st.players[id]).filter(Boolean) : squadOf(st, clubId)
  const sq = base.filter(isAvailable).sort((a, b) => b.ovr - a.ovr)
  const top = sq.slice(0, 11)
  return top.length ? top.reduce((a, p) => a + p.ovr, 0) / top.length : 50
}

// Nombre de competición para la interfaz
export function compName(st, compId, short = false) {
  const c = st.comps?.[compId]
  if (c) return short ? c.short || c.name : c.name
  if (CONT[compId]) return short ? CONT[compId].short : CONT[compId].name
  const L = LEAGUE_BY_ID[compId]
  return L ? (short ? L.short : L.name) : compId
}
// Etiqueta de ronda/jornada de un partido
export function roundLabel(st, f) {
  const comp = st.comps[f.comp]
  if (!comp) return ''
  const s = comp.stages[f.stage]
  if (!s) return ''
  if (comp.kind === 'friendly') return `Amistoso ${f.md}${comp.rounds > 1 ? ` de ${comp.rounds}` : ''}`
  if (f.round != null) {
    const r = s.rounds[f.round]
    const name = r ? r.name : s.name
    return f.leg ? `${name} · ${f.leg === 1 ? 'ida' : 'vuelta'}` : name
  }
  if (s.type === 'swiss') return `${s.name} · J${f.md}`
  if (comp.kind === 'cont' || comp.kind === 'nt' || comp.kind === 'intl') return `${s.groups?.[f.group]?.name || s.name} · J${f.md}`
  const ph = comp.phases?.[s.phase]
  const g = s.groups?.length > 1 ? ` · ${s.groups[f.group]?.name}` : ''
  return `${ph && comp.phases.length > 1 ? ph.name + ' · ' : ''}Jornada ${f.md}${s.type === 'split' ? g : s.groups?.length > 1 ? g : ''}`
}

// Goles de la prórroga: llevan la marca 2 en g[5] para mostrarlos con su minuto (105') y no como descuento (90+15'). Los
// resultados nuevos ya vienen marcados; en las partidas de antes se deducen del marcador a los 90' (los últimos goles de
// cada equipo pasado el 90')
export function markExtraTimeGoals(st) {
  let n = 0
  for (const f of st.fixtures || []) {
    const r = f.r
    if (!r || !r.et || r.hs90 == null || !Array.isArray(r.g) || r.g.some((g) => g[5] === 2)) continue
    for (const side of [0, 1]) {
      let k = side ? r.as - r.as90 : r.hs - r.hs90
      const mine = r.g.filter((g) => g[0] === side)
      for (let i = mine.length - 1; i >= 0 && k > 0; i--) if (mine[i][3] > 90) { mine[i][5] = 2; k--; n++ }
    }
  }
  return n
}

// ───────────────────────── Inbox / noticias ─────────────────────────
export function pushInbox(st, msg) {
  st.inbox.unshift({ id: nextId(st, 'm'), date: st.date, read: false, ...msg })
  if (st.inbox.length > 120) st.inbox.length = 120
}
export function pushNews(st, n) {
  st.news.unshift({ id: nextId(st, 'n'), date: st.date, ...n })
  if (st.news.length > 100) st.news.length = 100
}
// Apunte en las cuentas del club del usuario. Con { budget: true }, el dinero ya entró o salió del presupuesto de
// fichajes (premios, cantera, instalaciones): solo queda anotado y no vuelve a contar en el saldo de la temporada.
function ledger(st, concept, amount, kind = 'other', { budget = false } = {}) {
  const c = userClub(st)
  c.ledger = c.ledger || []
  c.ledger.unshift({ date: st.date, concept, amount, kind, ...(budget ? { budget: true } : {}) })
  if (c.ledger.length > 300) c.ledger.length = 300
  if (!budget) c.balance = (c.balance || 0) + amount
  c.fin = c.fin || {}
  c.fin[kind] = (c.fin[kind] || 0) + amount
}

// ───────────────────────── Economía por club ─────────────────────────
export function tvIncome(st, clubId) {
  const c = st.clubs[clubId]
  if (!c) return 0
  if (c.tv != null) return c.tv
  return TV_INCOME[clubId] ?? roundMoney((c.wageBill || 1e6) * 1.1)
}
export function commercialIncome(st, clubId) {
  const c = st.clubs[clubId]
  if (!c) return 0
  if (c.comm != null) return c.comm
  return COMMERCIAL_INCOME[clubId] ?? roundMoney((c.wageBill || 1e6) * 0.7)
}
// Los premios (liga, copas y competiciones continentales) se cobran al acabar la temporada: ver payPrizes y prizes.js
HOOKS.compDone = (st, comp) => {
  const qualified = comp.kind === 'nt' ? ntCompDone(st, comp) : []
  if (st.fast) return
  const me = st.clubs[st.clubId]
  const myNT = NT_BY_FLAG[COUNTRIES[me?.country]?.flag]?.id
  if (comp.kind === 'nt' && myNT && qualified.includes(myNT) && comp.qual?.key) pushNews(st, { kind: 'league', title: `¡${st.clubs[myNT].name}, clasificada!`, body: `${st.clubs[myNT].name} se clasifica para ${comp.qual.key.startsWith('WC') ? `el Mundial ${comp.edition}` : comp.qual.key.startsWith('EURO') ? `la Eurocopa ${comp.edition}` : `la ${comp.name.replace(/^Clasificación para la /, '')}`}.`, clubs: [myNT], comp: comp.id })
  if (comp.champion != null && (comp.kind === 'nt' || comp.kind === 'intl')) {
    const name = st.clubs[comp.champion]?.name
    if (comp.kind === 'nt') pushNews(st, { kind: 'league', title: `¡${name} gana ${/^(Liga|Copa|Eurocopa)/.test(comp.name) ? 'la' : 'el'} ${comp.name}!`, body: `${name} se proclama campeona: ${comp.name}.`, clubs: [comp.champion], comp: comp.id })
    else pushNews(st, { kind: 'league', title: `¡El ${name} gana ${/^(Copa|Supercopa|Recopa)/.test(comp.name) ? 'la' : 'el'} ${comp.name}!`, body: `El ${name} se proclama campeón: ${comp.name} ${seasonLabel(st.seasonYear)}.`, clubs: [comp.champion], comp: comp.id })
    if (comp.champion === st.clubId) pushInbox(st, { from: 'Presidencia', kind: 'board', subject: `¡Campeones: ${comp.short || comp.name}!`, body: `Un título mundial para la historia del club. Gracias, ${st.manager.name}.` })
  }
  if ((comp.kind === 'cup' || comp.kind === 'super') && comp.champion != null) {
    const name = st.clubs[comp.champion]?.name
    if (comp.country === me?.country || comp.champion === st.clubId) pushNews(st, { kind: 'league', title: `¡El ${name} gana ${/^(Copa|Supercopa|Coppa|Coupe|Taça|Supercoppa|Supercupa)|Cup$|Pokal$|Beker$|Shield$/.test(comp.name) ? 'la' : 'el'} ${comp.name}!`, body: `El ${name} se proclama campeón: ${comp.name} ${seasonLabel(st.seasonYear)}.`, clubs: [comp.champion], comp: comp.id })
    if (comp.champion === st.clubId) pushInbox(st, { from: 'Presidencia', kind: 'board', subject: `¡Campeones: ${comp.name}!`, body: `Un título más para las vitrinas. Enhorabuena, ${st.manager.name}.` })
  }
  const ul = userLeague(st)
  if (comp.groupChampions?.includes(st.clubId)) {
    const rr = comp.stages.find((s) => s.type === 'rr')
    const g = rr?.groups.find((x) => x.teams.includes(st.clubId))
    const name = st.clubs[st.clubId].name
    pushNews(st, { kind: 'league', title: `¡El ${name}, campeón de grupo!`, body: `El ${name} termina primero del ${g?.name || 'grupo'} de ${comp.name} ${seasonLabel(st.seasonYear)}.`, clubs: [st.clubId], comp: comp.id })
    pushInbox(st, { from: 'Presidencia', kind: 'board', subject: `¡Campeones del ${g?.name || 'grupo'}!`, body: `Primeros de grupo en ${comp.name}. Enhorabuena, ${st.manager.name}.` })
  }
  if (comp.champion == null) return
  const name = st.clubs[comp.champion]?.name
  if (comp.kind === 'cont') {
    const conf = st.clubs[st.clubId].conf
    if (comp.conf === conf || comp.champion === st.clubId) pushNews(st, { kind: 'league', title: `¡El ${name} gana la ${comp.name}!`, body: `El ${name} se proclama campeón de la ${comp.name} ${seasonLabel(st.seasonYear)}.`, clubs: [comp.champion], comp: comp.id })
    if (comp.champion === st.clubId) pushInbox(st, { from: 'Presidencia', kind: 'board', subject: `¡Campeones de la ${comp.short}!`, body: `Histórico. La ${comp.name} ya está en nuestras vitrinas. Gracias, ${st.manager.name}.` })
  } else if (comp.kind === 'po') {
    const lc = comp.name.charAt(0).toLowerCase() + comp.name.slice(1)
    if (comp.league === ul || comp.upper === ul || comp.of === ul) pushNews(st, { kind: 'league', title: `${name} gana el ${lc}`, body: comp.euro ? `El ${name} se impone en el ${lc} y jugará la ${comp.name.replace(/^Play-off de la /, '')} la próxima temporada.` : `El ${name} se impone en el ${lc}.`, clubs: [comp.champion], comp: comp.id })
  } else if (comp.id === ul) {
    pushNews(st, { kind: 'league', title: `¡El ${name}, campeón de ${comp.name} ${seasonLabel(st.seasonYear)}!`, body: `El ${name} conquista el título de ${comp.name}.`, clubs: [comp.champion], comp: comp.id })
  }
}

// ───────────────────────── Objetivos ─────────────────────────
export function objectiveInfo(st, clubId, fresh = false) {
  const c = st.clubs[clubId]
  const lid = c?.league
  const L = LEAGUE_BY_ID[lid]
  const key = c?.objective || 'top_half'
  if (!fresh && c?.objectiveSnapshot?.year === st.seasonYear && c.objectiveSnapshot.league === lid && c.objectiveSnapshot.info?.key === key) return c.objectiveSnapshot.info
  if (!L) return { key, label: 'Competir con dignidad', short: '—', target: 99 }
  const comp = st.comps[lid]
  const grp = comp && isGroupLeague(st, lid) ? groupIndexOf(st, comp, clubId) : -1
  const n = grp >= 0 ? comp.stages.find((s) => s.type === 'rr').groups[grp].teams.length : (comp?.teams.length || Object.values(st.clubs).filter((x) => x.league === lid).length)
  const zones = grp >= 0 ? leagueZones(st, lid, grp) : leagueZones(st, lid)
  const ownPO = (L.up?.playoff?.entrants || []).filter((e) => e.league === lid && (grp < 0 || e.group == null || e.group === grp)).map((e) => e.pos)
  const lastOf = (kinds) => Math.max(0, ...zones.filter((z) => kinds.includes(z.kind)).map((z) => z.to))
  const hasDown = !!(lowerLeague(lid) && L.down)
  const down = hasDown ? L.down.direct || 0 : 0
  const contName = { UEFA: 'la Champions League', CONMEBOL: 'la Copa Libertadores', CONCACAF: 'la Copa de Campeones', AFC: 'la Champions de Asia', CAF: 'la Champions africana' }[COUNTRIES[L.country].conf]
  switch (key) {
    case 'title': return { key, label: `Ganar ${L.short}`, short: 'Campeón', target: 1 }
    case 'champions': { const t = lastOf(['ucl', 'uclq']) || 2; return { key, label: `Clasificarse para ${contName}`, short: `Top ${t}`, target: t } }
    case 'europa': { const t = lastOf(['ucl', 'uclq', 'uel', 'uecl']) || Math.ceil(n / 3); return { key, label: 'Clasificarse para competición continental', short: `Top ${t}`, target: t } }
    case 'promotion': { const t = (L.up?.direct && (!L.up.groups || L.up.groups.includes(grp))) ? L.up.direct : (ownPO.length ? Math.max(...ownPO) : 1); return { key, label: `Ascender a ${upperLeague(lid)?.short || 'la categoría superior'}`, short: `Top ${t}`, target: t } }
    case 'playoff': { const own = ownPO; const t = own.length ? Math.max(...own) : Math.max(L.up?.direct || 2, 4); return { key, label: 'Pelear por el ascenso (play-off)', short: `Top ${t}`, target: t } }
    case 'survival': return hasDown ? { key, label: 'Evitar el descenso', short: 'Permanencia', target: n - down } : { key, label: 'Evitar los últimos puestos', short: `Top ${n - 2}`, target: n - 2 }
    default: { const t = Math.floor(n / 2); return { key, label: 'Terminar en la mitad superior', short: `Top ${t}`, target: t } }
  }
}

// Cada grupo se compara consigo mismo: no se mide al campeón potencial de un grupo contra 300 clubes de la misma categoría.
export function assignObjectives(st) {
  const clubsByLeague = new Map()
  for (const c of Object.values(st.clubs)) if (c.league) {
    if (!clubsByLeague.has(c.league)) clubsByLeague.set(c.league, [])
    clubsByLeague.get(c.league).push(c.id)
  }
  for (const L of LEAGUES) {
    const ids = clubsByLeague.get(L.id) || []
    if (!ids.length || !st.comps[L.id]) continue
    const comp = st.comps[L.id]
    const rr = comp.stages?.find((s) => s.type === 'rr')
    const grouped = groupRanked(L) && (rr?.groups?.length || 0) > 1
    const pools = grouped ? rr.groups.map((g, gi) => ({ ids: g.teams.filter((id) => st.clubs[id]?.league === L.id), gi })) : [{ ids, gi: null }]
    for (const pool of pools) {
      const ranked = pool.ids.slice().sort((a, b) => ratingValue(st, b) - ratingValue(st, a) || Number(a) - Number(b))
      const n = ranked.length
      if (!n) continue
      const zones = leagueZones(st, L.id, pool.gi)
      const lastOf = (kinds) => Math.max(0, ...zones.filter((z) => kinds.includes(z.kind)).map((z) => z.to))
      const champ = lastOf(['ucl', 'uclq']), euro = lastOf(['ucl', 'uclq', 'uel', 'uecl'])
      const up = lastOf(['up']) || (grouped ? 0 : L.up?.direct || 0)
      const po = lastOf(['upq']) || Math.max(0, ...(L.up?.playoff?.entrants || []).filter((e) => e.league === L.id && (pool.gi == null || e.group == null || e.group === pool.gi)).map((e) => e.pos))
      ranked.forEach((id, i) => {
        const r = i + 1
        const eligible = !upperLeague(L.id) || canPromote(st, id, upperLeague(L.id).tier)
        let o
        if (L.tier === 1) o = r <= Math.max(1, Math.round(n / 10)) ? 'title' : r <= champ ? 'champions' : r <= euro ? 'europa' : r <= n / 2 ? 'top_half' : 'survival'
        else if (!eligible) o = r <= n / 2 ? 'top_half' : 'survival'
        else o = up && r <= up ? 'promotion' : po && r <= po ? 'playoff' : r <= n / 2 ? 'top_half' : 'survival'
        st.clubs[id].objective = o
        delete st.clubs[id].objectiveSnapshot
      })
      for (const id of ranked) st.clubs[id].objectiveSnapshot = { year: st.seasonYear, league: L.id, info: objectiveInfo(st, id, true) }
    }
  }
  st.objectivesV = 1
}
export function objectiveAchieved(st, clubId, moves, position = null) {
  const c = st.clubs[clubId]
  if (!c?.league) return false
  const obj = objectiveInfo(st, clubId)
  const pos = position ?? leagueRow(st, clubId)?.pos
  if (pos == null) return false
  const move = Array.isArray(moves) ? moves.find((m) => m.club === clubId) : null
  if (obj.key === 'promotion') return !!move && move.kind === 'up'
  if (obj.key === 'survival' && lowerLeague(c.league) && Array.isArray(moves)) return move?.kind !== 'down'
  if (obj.key === 'title') {
    const comp = st.comps[c.league]
    if (comp?.champion != null) return comp.champion === clubId
    if (comp?.groupChampions?.length) return comp.groupChampions.includes(clubId)
  }
  return objectivePos(st, clubId, pos, obj.key) <= obj.target
}

// ───────────────────────── Nueva partida ─────────────────────────
function hashId(id) { let h = id * 2654435761; h ^= h >>> 13; return Math.abs(h) }

function makeClub(base) {
  const lal = clubsData.find((c) => c.id === base.id)
  const formation = AI_FORMATION[base.id] || GENERIC_FORMATIONS[hashId(base.id) % GENERIC_FORMATIONS.length]
  return {
    ...base,
    stadium: base.stadium || `Estadio del ${base.short || base.name}`,
    city: base.city || COUNTRIES[base.country]?.name || '',
    capacity: base.capacity || 8000,
    objective: base.objective || (base.guest ? null : 'top_half'),
    transferBudget: base.budget, balance: 0,
    formation, tactics: { ...DEFAULT_TACTICS, ...(AI_TACTICS[base.id] || {}) },
    lineup: null, ledger: [], ticket: base.ticket, fin: {}, lastAttendance: null,
    tv: TV_INCOME[base.id] ?? roundMoney((base.wageBill || 1e6) * 1.1),
    comm: COMMERCIAL_INCOME[base.id] ?? roundMoney((base.wageBill || 1e6) * 0.7),
    ...(lal ? { founded: lal.founded, nick: lal.nick, captain: lal.captain, kitMaker: lal.kitMaker, sponsor: lal.sponsor } : {}),
  }
}

// Fechas de nacimiento imposibles en los datos (1876, 0000-00-00, 1901-01-01, veteranos retirados hace décadas…): en
// el mercado salían jugadores de 149 años. Se cambian por una edad creíble a la fecha `date` (entre 21 y 32 años, igual
// en cada partida; los de menos de 15, 16) y se conserva el día y el mes si eran válidos.
const BIRTH_RE = /^(19|20)\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/
export function sanePlayerBirth(birth, id, date, { checkYoung = true } = {}) {
  const ok = typeof birth === 'string' && BIRTH_RE.test(birth)
  const a = ok ? ageAt(birth, date) : null
  if (a != null && a <= 45 && (a >= 15 || !checkYoung)) return birth
  const h = Math.imul(Number(id) || 7, 2654435761) >>> 0
  const age = a != null && a < 15 ? 16 : 21 + (h % 12)
  const md = ok ? birth.slice(5) : `${String(1 + ((h >>> 8) % 12)).padStart(2, '0')}-${String(1 + ((h >>> 16) % 28)).padStart(2, '0')}`
  return `${Number(date.slice(0, 4)) - age - (md > date.slice(5, 10) ? 1 : 0)}-${md}`
}
// Partidas ya empezadas: las mismas edades imposibles se corrigen al abrirlas (solo los jugadores de los datos, que
// nacieron antes de 1981 o tienen una fecha rota; los canteranos y jugadores nuevos ya tienen fechas buenas)
export function fixPlayerBirths(st) {
  let n = 0
  for (const p of Object.values(st.players)) {
    const ok = typeof p.birth === 'string' && BIRTH_RE.test(p.birth)
    if (ok && ageAt(p.birth, START_DATE) <= 45 && ageAt(p.birth, st.date) >= 15) continue
    p.birth = sanePlayerBirth(p.birth, p.id, st.date)
    p.age = ageAt(p.birth, st.date)
    n++
  }
  return n
}

function makePlayer(p, date, rep) {
  const lal = LALIGA_PLAYERS.get(p.id)
  const birth = sanePlayerBirth(p.birth, p.id, date)
  return {
    ...p,
    ...(lal ? { sec: lal.sec, nat2: lal.nat2, flag2: lal.flag2, last: lal.last, avg: lal.avg } : {}),
    birth, age: ageAt(birth, date), fitness: randInt(92, 100), morale: randInt(64, 80),
    injury: null, susp: 0, yAcc: 0, stats: blankStats(), clause: clauseFor(p, rep),
    scouted: false, joined: null, prevOvr: p.ovr,
  }
}

// Potenciales dinámicos: el techo de los jóvenes varía en cada partida, así que cada
// mundo tiene sus propias joyas ocultas y sus decepciones (el potencial solo se ve tras ojearlos)
function dynamicPotentials(st) {
  for (const p of Object.values(st.players)) {
    if (p.age > 23 || !p.pot) continue
    const r = rand()
    let d = Math.round((rand() + rand() + rand() - 1.5) * 3)
    if (r < 0.05) d = randInt(5, 10) // joya oculta
    else if (r < 0.1) d = -randInt(4, 8) // decepción
    // las grandes promesas ya conocidas apenas cambian (las sorpresas están entre los menos conocidos)
    if (p.pot[1] >= 85) d = clamp(d, -3, 2)
    const hi = clamp(p.pot[1] + d, p.ovr, Math.max(p.pot[1], 94))
    p.pot = [clamp(p.pot[0] + d, p.ovr, hi), hi]
  }
}

export function newCareer({ clubId, managerName }) {
  const st = {
    v: 2, mode: 'career', clubId, manager: { name: managerName || 'Míster' }, date: START_DATE, seasonYear: 2026,
    clubs: {}, players: {}, fixtures: [], comps: {}, compOrder: [], pstats: {}, honours: {}, inbox: [], news: [], offersIn: [], talks: {}, pending: [], namesV: NAMES_V,
    faV: FREE_AGENTS_V, shortlist: [], scouting: [], transfers: [], history: [], seq: 1, seasonOver: false,
    createdAt: Date.now(), lastSeen: null, matchesManaged: 0, record: { w: 0, d: 0, l: 0 }, clubCoefHist: {},
  }
  for (const base of Object.values(CLUB_BASE)) st.clubs[base.id] = makeClub(base)
  for (const p of basePlayers()) {
    if (!st.clubs[p.club]) continue
    st.players[p.id] = makePlayer(p, START_DATE, st.clubs[p.club].rep)
  }
  // agentes libres reales (sin club)
  for (const p of baseFreeAgents()) if (!st.players[p.id]) st.players[p.id] = makePlayer(p, START_DATE, 1)
  dynamicPotentials(st)
  // los valores reales se quedan, salvo los que pasan de lo que le corresponde a cada uno (las estrellas y los jóvenes
  // de los datos costaban hasta 220 M): value.js
  capValues(st)
  st.popTarget = Object.keys(st.players).length
  for (const p of squadOf(st, clubId)) p.scouted = true
  ensureFacilities(st)
  ensureNations(st)
  initCoefficients(st)
  st.fast = true
  buildSeason(st, 2026, { first: true, start: START_DATE })
  st.fast = false
  st.date = START_DATE
  const club = st.clubs[clubId]
  club.ledger = []; club.balance = 0; club.fin = {}
  club.lineup = autoLineup(st, clubId, club.formation)
  assignObjectives(st)
  ensureAcademy(st)
  preseasonMessage(st)
  welcomeMessages(st)
  return st
}

// Mensaje con los amistosos de pretemporada del usuario (rivales sorteados al azar en todo el mundo)
function preseasonMessage(st) {
  const fs = fixturesOfComp(st, PRE_ID).filter((f) => f.h === st.clubId || f.a === st.clubId).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  if (!fs.length) return
  const L = LEAGUE_BY_ID[userClub(st).league]
  const lines = fs.map((f) => {
    const home = f.h === st.clubId
    const o = st.clubs[home ? f.a : f.h]
    const where = [COUNTRIES[o.country]?.name, LEAGUE_BY_ID[o.league]?.name].filter(Boolean).join(', ')
    return `· ${fmtDateLong(f.date)}: ${home ? 'en casa contra el' : 'en el campo del'} ${o.name}${where ? ` (${where})` : ''}`
  })
  pushInbox(st, {
    from: 'Secretaría técnica', kind: 'league', subject: `Pretemporada: ${fs.length} amistosos`,
    body: `Antes de que empiece ${L?.name || 'la liga'} jugamos ${fs.length} amistosos de pretemporada contra rivales sorteados al azar:\n${lines.join('\n')}\n\nNo cuentan para las estadísticas ni para las sanciones. Mientras tanto, el mercado de verano sigue abierto.`,
  })
}
// Partidas guardadas antes de la pretemporada (julio de una temporada ya creada): se añaden los amistosos
export function ensurePreseason(st) {
  if (!st || st.comps?.[PRE_ID] || st.seasonOver) return
  if (buildPreseason(st, st.date)) preseasonMessage(st)
}

function welcomeMessages(st) {
  const c = userClub(st)
  const obj = objectiveInfo(st, c.id)
  const L = LEAGUE_BY_ID[c.league]
  pushInbox(st, {
    from: 'Presidencia', kind: 'board', subject: `Bienvenido al ${c.name}, ${st.manager.name}`,
    body: `En nombre de la directiva, te damos la bienvenida al banquillo del ${c.full || c.name}. Arrancamos juntos la temporada ${seasonLabel(st.seasonYear)} de ${L.name}.\n\nNuestro objetivo para esta temporada es claro: ${obj.label.toLowerCase()}. Dispones de un presupuesto de fichajes de ${money(c.transferBudget)}. Al acabar la temporada cobraremos premios según el puesto en la liga y hasta dónde lleguemos en las copas, y ese dinero irá directo al presupuesto.\n\nLa afición del ${c.stadium} confía en ti. ¡Mucha suerte!`,
  })
  const sq = squadOf(st, c.id).sort((a, b) => b.ovr - a.ovr)
  const young = squadOf(st, c.id).filter((p) => p.age <= 21).sort((a, b) => b.pot[1] - a.pot[1])[0]
  const expiring = squadOf(st, c.id).filter((p) => p.contract <= seasonEndYear(st))
  const conts = Object.values(st.comps).filter((x) => x.kind === 'cont' && compHasClub(st, x, c.id)).map((x) => x.name)
  pushInbox(st, {
    from: 'Secretaría técnica', kind: 'scout', subject: 'Informe de la plantilla',
    body: `La plantilla cuenta con ${sq.length} jugadores y una media de ${Math.round(teamStrength(st, c.id))} en el once ideal. Los pilares del equipo son ${sq.slice(0, 3).map((p) => p.name).join(', ')}.${young ? `\n\nOjo a ${young.name} (${young.age} años): potencial de hasta ${young.pot[1]}.` : ''}${expiring.length ? `\n\n${expiring.length} jugadores terminan contrato en junio de ${seasonEndYear(st)}: ${expiring.slice(0, 5).map((p) => p.short).join(', ')}${expiring.length > 5 ? '…' : ''}. Valora sus renovaciones.` : ''}${conts.length ? `\n\nEsta temporada también disputamos: ${conts.join(', ')}.` : ''}`,
    link: { page: 'plantilla' },
  })
  const w = windowAt(st.date)
  pushInbox(st, {
    from: 'Dirección deportiva', kind: 'transfer', subject: w ? 'El mercado de fichajes está abierto' : 'Mercado de fichajes cerrado',
    body: w ? `El mercado de verano permanece abierto hasta el 1 de septiembre. Puedes negociar con cualquier club del mundo y fichar jugadores libres: todos los jugadores tienen precio.` : `El mercado de invierno abrirá el 2 de enero. Puedes negociar desde ya: los acuerdos se harán efectivos al abrirse la ventana.`,
    link: { page: 'fichajes' },
  })
  pushNews(st, { kind: 'board', title: `${st.manager.name}, nuevo entrenador del ${c.name}`, body: `El club presenta a su nuevo técnico a pocos días del arranque de ${L.name} ${seasonLabel(st.seasonYear)}.`, clubs: [c.id] })
}

export function compHasClub(st, comp, clubId) {
  for (const s of comp.stages) {
    if ((s.direct || []).includes(clubId)) return true
    if ((s.entries || []).some((e) => e.includes(clubId))) return true
    if ((s.groups || []).some((g) => g.teams?.includes(clubId))) return true
    if ((s.seeds || []).includes(clubId)) return true
  }
  return fixturesOfComp(st, comp.id).some((f) => f.h === clubId || f.a === clubId)
}

// ───────────────────────── Alineaciones ─────────────────────────
export function autoLineup(st, clubId, formation, opts = {}) {
  const F = FORMATIONS[formation] || FORMATIONS['4-3-3']
  const pool = squadOf(st, clubId).filter((p) => isAvailable(p) && !(opts.exclude || []).includes(p.id))
  const fitF = (p) => (opts.ignoreFitness ? 1 : p.fitness < 55 ? 0.72 : p.fitness < 70 ? 0.88 : p.fitness < 82 ? 0.97 : 1)
  const rot = opts.rot || null // rotación de la CPU: { rest, swap, youth }
  const pairs = []
  F.slots.forEach((sl, i) => {
    for (const p of pool) {
      const c = compatOf(p, sl.role)
      if (c < 0.6) continue
      const v = slotPenalty(p.ovr, c) * fitF(p)
      pairs.push({ i, pid: p.id, v: (rot ? rotationValue(p, v, rot, rot.youth) : v) + (c === 1 ? 1.5 : 0) })
    }
  })
  pairs.sort((a, b) => b.v - a.v)
  const slots = Array(F.slots.length).fill(null)
  const used = new Set()
  for (const pr of pairs) {
    if (slots[pr.i] !== null || used.has(pr.pid)) continue
    slots[pr.i] = pr.pid
    used.add(pr.pid)
  }
  for (let i = 0; i < slots.length; i++) {
    if (slots[i] !== null) continue
    const rest = pool.filter((p) => !used.has(p.id)).sort((a, b) => slotOvr(b, F.slots[i].role) - slotOvr(a, F.slots[i].role))
    if (rest[0]) { slots[i] = rest[0].id; used.add(rest[0].id) }
  }
  return { formation: F === FORMATIONS[formation] ? formation : '4-3-3', slots }
}

// Once de un club de la CPU para un partido concreto, con su rotación (descansos, suplentes en la copa…).
// La previa y el partido usan el mismo: la rotación va con semilla por partido y club
export function cpuLineup(st, clubId, f) {
  const c = st.clubs[clubId]
  const formation = c.formation
  const plan = f ? rotationPlan(st, f, clubId) : null
  if (!hasRotation(plan)) return autoLineup(st, clubId, formation)
  const F = FORMATIONS[formation] || FORMATIONS['4-3-3']
  const reg = autoLineup(st, clubId, formation, { ignoreFitness: true })
  const gkIdx = F.slots.findIndex((sl) => sl.role === 'PO')
  const rs = restSet(st, plan, reg.slots.filter(Boolean), gkIdx >= 0 ? reg.slots[gkIdx] : null)
  const lu = autoLineup(st, clubId, formation, { rot: { ...rs, youth: plan.youth } })
  lu.rotated = [...rs.rest].filter((id) => !lu.slots.includes(id))
  return lu
}

export function benchFor(st, clubId, slots) {
  return squadOf(st, clubId).filter((p) => isAvailable(p) && !slots.includes(p.id)).sort((a, b) => b.ovr - a.ovr).map((p) => p.id)
}

export function lineupIssues(st) {
  const c = userClub(st)
  const lu = c.lineup
  const issues = []
  if (!lu) return [{ kind: 'error', text: 'No has definido tu once titular.' }]
  const F = FORMATIONS[lu.formation]
  lu.slots.forEach((pid, i) => {
    const p = pid && st.players[pid]
    if (!p || p.club !== c.id) { issues.push({ kind: 'error', text: `Hueco vacío en la posición ${F.slots[i].role}.` }); return }
    if (p.injury) issues.push({ kind: 'error', text: `${p.short} está lesionado: ${p.injury.name.toLowerCase()} (${injuryLeft(p.injury).toLowerCase()}).` })
    else if (p.susp > 0) issues.push({ kind: 'error', text: `${p.short} está sancionado.` })
    else if (p.fitness < 65) issues.push({ kind: 'warn', text: `${p.short} acusa el cansancio (${Math.round(p.fitness)}% de energía).` })
    if (p && compatOf(p, F.slots[i].role) < 0.7) issues.push({ kind: 'warn', text: `${p.short} juega fuera de posición (${F.slots[i].role}).` })
  })
  return issues
}

export function fixLineup(st) {
  const c = userClub(st)
  if (!c.lineup) { c.lineup = autoLineup(st, c.id, c.formation); return [] }
  const F = FORMATIONS[c.lineup.formation]
  const changes = []
  const slots = [...c.lineup.slots]
  slots.forEach((pid, i) => {
    const p = pid && st.players[pid]
    if (p && p.club === c.id && isAvailable(p)) return
    const used = new Set(slots.filter(Boolean))
    const cand = squadOf(st, c.id).filter((x) => isAvailable(x) && !used.has(x.id))
      .sort((a, b) => slotOvr(b, F.slots[i].role) - slotOvr(a, F.slots[i].role))[0]
    slots[i] = cand ? cand.id : null
    if (cand) changes.push(`${p ? p.short : 'Hueco'} → ${cand.short}`)
  })
  c.lineup = { ...c.lineup, slots }
  return changes
}

// ───────────────────────── Partidos ─────────────────────────
export function sideConfig(st, clubId, { user = false, f = null } = {}) {
  const c = st.clubs[clubId]
  let formation, slots
  if (user && c.lineup) { formation = c.lineup.formation; slots = c.lineup.slots }
  else { const lu = cpuLineup(st, clubId, f); formation = lu.formation; slots = lu.slots }
  return { clubId, name: c.name, short: c.short, formation, slots, bench: benchFor(st, clubId, slots).slice(0, 12), tactics: c.tactics, auto: !user }
}

// Posición en su liga (caché por día)
const posCache = new WeakMap()
export function leaguePos(st, clubId) {
  const lid = st.clubs[clubId]?.league
  if (!lid || !st.comps[lid]) return null
  return leagueTableMap(st, lid).get(clubId)?.pos ?? null
}
// Tabla que cuenta para un club: la de su grupo en ligas por grupos (Primera/Segunda Federación, Serie C…)
export function clubTable(st, clubId) {
  const lid = st.clubs[clubId]?.league
  const comp = lid && st.comps[lid]
  if (!comp) return []
  if (isGroupLeague(st, lid)) {
    const gi = groupIndexOf(st, comp, clubId)
    if (gi >= 0) return groupRows(st, comp, gi)
  }
  return finalTable(st, comp)
}
export function isGroupLeague(st, lid) {
  const comp = st.comps[lid]
  return !!comp && groupRanked(LEAGUE_BY_ID[lid]) && (comp.stages.find((s) => s.type === 'rr')?.groups.length || 0) > 1
}
function leagueTableMap(st, lid) {
  let e = posCache.get(st.comps)
  const n = (st.resN || 0) * 100000 + st.fixtures.length
  if (!e || e.date !== st.date || e.n !== n) { e = { date: st.date, n, map: new Map() }; posCache.set(st.comps, e) }
  if (!e.map.has(lid)) {
    const comp = st.comps[lid]
    if (isGroupLeague(st, lid)) {
      const rr = comp.stages.find((s) => s.type === 'rr')
      e.map.set(lid, new Map(rr.groups.flatMap((g, gi) => groupRows(st, comp, gi).map((r) => [r.id, { ...r, group: g.name }]))))
    } else e.map.set(lid, new Map(finalTable(st, comp).map((r) => [r.id, r])))
  }
  return e.map.get(lid)
}
// Posición «efectiva» para objetivos de ascenso: los filiales que van por delante no ocupan plaza
export function objectivePos(st, clubId, pos, key) {
  if (pos == null || (key !== 'promotion' && key !== 'playoff')) return pos
  const lid = st.clubs[clubId]?.league
  if (!lid || !st.comps[lid]) return pos
  const upTier = upperLeague(lid)?.tier ?? 1
  if (!canPromote(st, clubId, upTier)) return pos
  let ahead = 0
  for (const r of clubTable(st, clubId)) if (r.pos < pos && !canPromote(st, r.id, upTier)) ahead++
  return pos - ahead
}
// Fila de la clasificación de su liga (null para invitados sin liga)
export function leagueRow(st, clubId) {
  const lid = st.clubs[clubId]?.league
  if (!lid || !st.comps[lid]) return null
  return leagueTableMap(st, lid).get(clubId) || null
}

export function attendanceFor(st, homeId, awayId, ticketOverride, f = null) {
  const h = st.clubs[homeId], a = st.clubs[awayId]
  const n = st.comps[h.league]?.teams.length || 20
  const pos = leaguePos(st, homeId) ?? Math.round(n / 2)
  const price = ticketOverride ?? h.ticket
  const base = CLUB_BY_ID[homeId]?.ticket || h.ticket || 20
  const priceF = Math.pow(base / Math.max(3, price), 1.25)
  const form = 0.9 + ((n - pos) / Math.max(1, n - 1)) * 0.23
  const big = f && st.comps[f.comp]?.kind !== 'league' ? 0.12 : 0
  const opp = 0.88 + a.rep * 0.06 + (a.rep >= 5 ? 0.15 : 0) + big
  const demand = h.fans * 1.05 * form * opp * priceF
  const season = h.capacity * 0.55
  const att = Math.round(clamp(season + (demand - season) * 0.9, h.capacity * 0.3, h.capacity) * (0.97 + rand() * 0.03))
  return Math.min(att, h.capacity)
}

export function simulateFixture(st, f, { userTactics = false } = {}) {
  const home = sideConfig(st, f.h, { user: userTactics && f.h === st.clubId, f })
  const away = sideConfig(st, f.a, { user: userTactics && f.a === st.clubId, f })
  const att = f.neutral ? Math.round(Math.min(st.clubs[f.h].capacity, 60000) * 0.9) : attendanceFor(st, f.h, f.a, undefined, f)
  const m = simulateMatch({ home, away, players: st.players, venue: f.neutral ? 'Campo neutral' : st.clubs[f.h].stadium, attendance: att, md: f.md })
  const res = matchResult(m)
  res.attendance = att
  return res
}

export function createLiveMatch(st, f) {
  const userHome = f.h === st.clubId
  const home = sideConfig(st, f.h, { user: userHome, f })
  const away = sideConfig(st, f.a, { user: !userHome, f })
  const att = f.neutral ? Math.round(Math.min(st.clubs[f.h].capacity, 60000) * 0.9) : attendanceFor(st, f.h, f.a, undefined, f)
  const m = createMatch({ home, away, players: st.players, venue: f.neutral ? 'Campo neutral' : st.clubs[f.h].stadium, attendance: att, md: f.md, userSide: userHome ? 'home' : 'away' })
  m.attendanceCapacity = st.clubs[f.h].capacity
  // (en un amistoso basta con «Amistoso 1 de 3»: con «Pretemporada ·» delante no cabe en el marcador)
  m.compLabel = isFriendly(st, f) ? roundLabel(st, f) : `${compName(st, f.comp, true)} · ${roundLabel(st, f)}`
  m.comp = f.comp
  const agg = aggregateBefore(st, f)
  m.ko = f.ko
  m.koResolved = ['pens', 'pk', 'etseed'].includes(f.ko)
  m.aggregate = agg || [0, 0]
  const tieTxt = f.ko === 'etseed' ? 'prórroga y, si persiste, pasa el mejor clasificado' : f.ko === 'seed' ? 'pasa el mejor clasificado' : f.ko === 'pk' ? 'penaltis (sin prórroga)' : 'prórroga y penaltis'
  if (agg) m.koNote = `Ida: ${st.clubs[f.a].short} ${agg[1]}-${agg[0]} ${st.clubs[f.h].short} · si el global acaba empatado, ${tieTxt}`
  else if (f.ko && !f.leg) m.koNote = `Eliminatoria a partido único: si hay empate, ${tieTxt}`
  return m
}

export function previewXG(st, f) {
  if (!f) return null
  const userHome = f.h === st.clubId
  const c = userClub(st)
  if (!c.lineup || c.lineup.slots.some((x) => !x)) return null
  const home = sideConfig(st, f.h, { user: userHome, f })
  const away = sideConfig(st, f.a, { user: !userHome, f })
  const m = createMatch({ home, away, players: st.players, venue: '', md: f.md })
  const xg = expectedGoals(m)
  return userHome ? { mine: xg.home, theirs: xg.away } : { mine: xg.away, theirs: xg.home }
}

function bumpP(ps, pid, k, n = 1) {
  const e = ps[pid] || (ps[pid] = [0, 0, 0])
  e[k] += n
}

// Resultado del motor completo (estadísticas, lesiones, tarjetas)
export function applyResult(st, f, res) {
  const compact = { hs: res.hs, as: res.as, att: res.attendance, g: [], c: [], mvp: res.mvp ? res.mvp.pid : null }
  for (const k of ['home', 'away']) {
    const s = res.sides[k]
    for (const g of s.goals) compact.g.push([k === 'home' ? 0 : 1, g.pid, g.assist || 0, g.minute, g.type === 'penalty' ? 1 : 0, g.phase === 'extra_first' || g.phase === 'extra_second' ? 2 : g.phase === 'first_half' && g.minute > 45 ? 1 : 0])
  }
  for (const e of res.events) {
    if (e.type === 'yellow') compact.c.push([e.side === 'home' ? 0 : 1, e.pid, 'Y', e.minute])
    if (e.type === 'red' || e.type === 'second_yellow') compact.c.push([e.side === 'home' ? 0 : 1, e.pid, e.type === 'red' ? 'R' : 'YR', e.minute])
  }
  compact.g.sort((a, b) => a[3] - b[3])
  compact.c.sort((a, b) => a[3] - b[3])
  const isUser = f.h === st.clubId || f.a === st.clubId
  if (isUser) {
    compact.full = {
      stats: { home: res.sides.home.stats, away: res.sides.away.stats },
      ratings: { home: res.sides.home.ratings, away: res.sides.away.ratings },
      starters: { home: res.sides.home.starters, away: res.sides.away.starters },
      formation: { home: res.sides.home.formation, away: res.sides.away.formation },
      subs: { home: res.sides.home.subs, away: res.sides.away.subs },
      injuries: [...res.sides.home.injuries, ...res.sides.away.injuries],
      events: res.events, summary: res.summary,
    }
  } else {
    // en partidos ajenos solo se guardan los titulares (para la ficha del partido)
    compact.xi = [res.sides.home.starters, res.sides.away.starters]
  }
  if (res.et) { compact.et = 1; compact.hs90 = res.hs90; compact.as90 = res.as90 }
  if (res.pens) compact.pens = res.pens
  if (res.shootout) compact.shootout = res.shootout
  f.r = compact
  if (!res.koResolved) extraTime(st, f, compact, aggregateBefore(st, f))
  // amistoso de pretemporada: solo cansancio y lesiones (sin estadísticas, tarjetas ni sanciones)
  const friendly = isFriendly(st, f)
  const ps = friendly ? null : st.pstats[f.comp] || (st.pstats[f.comp] = {})
  for (const k of ['home', 'away']) {
    const s = res.sides[k]
    const conceded = k === 'home' ? compact.as : compact.hs
    for (const [pidS, mins] of Object.entries(s.minutes)) {
      const p = st.players[pidS]
      if (!p) continue
      p.fitness = clamp(s.fitness[pidS] ?? p.fitness, 25, 100)
      if (p.fitness < 100) markActive(st, p)
      if (friendly) continue
      p.stats.apps++
      bumpP(ps, p.id, 0)
      if (s.starters.includes(Number(pidS))) p.stats.starts++
      p.stats.mins += mins
      const r = s.ratings[pidS]
      if (r) { p.stats.rSum += r; p.stats.rN++ }
      if (p.pos === 'PO' && mins >= 45) {
        p.stats.ga += conceded
        if (conceded === 0 && mins >= 60) p.stats.cs++
      }
    }
    if (!friendly) for (const y of s.yellows) {
      const p = st.players[y.pid]
      if (!p) continue
      const sentOff = s.reds.some((r) => r.pid === y.pid && r.second)
      if (sentOff) { p.stats.yel += 1; continue }
      p.stats.yel += y.n
      p.yAcc += y.n
      if (p.yAcc >= 5) { p.yAcc -= 5; p.newSusp = (p.newSusp || 0) + 1; p.suspReason = 'Acumulación de 5 amarillas' }
    }
    if (!friendly) for (const r of s.reds) {
      const p = st.players[r.pid]
      if (!p) continue
      p.stats.red++
      p.newSusp = (p.newSusp || 0) + (r.second ? 1 : randInt(1, 3))
      p.suspReason = r.second ? 'Expulsión por doble amarilla' : 'Tarjeta roja directa'
    }
    for (const inj of s.injuries) {
      const p = st.players[inj.pid]
      if (!p) continue
      p.injury = { name: inj.name, days: inj.days, total: inj.days }
      markActive(st, p)
      if (p.club === st.clubId) {
        pushInbox(st, { from: 'Servicios médicos', kind: 'medical', subject: `Lesión: ${p.name}`, body: `${p.name} sufre ${injArt(inj.name)} ${inj.name.toLowerCase()}. Tiempo estimado de baja: ${spanText(inj.days)} (alta prevista el ${fmtDateLong(addDays(st.date, inj.days))}).`, link: { page: 'plantilla', pid: p.id } })
      } else if (p.ovr >= 84) {
        pushNews(st, { kind: 'injury', title: `${p.name}, baja por lesión`, body: `El ${st.clubs[p.club].name} pierde a ${p.short} durante ${weeksText(inj.days)} por ${injArt(inj.name)} ${inj.name.toLowerCase()}.`, clubs: [p.club] })
      }
    }
    if (!friendly && res.mvp && res.mvp.side === k) {
      const p = st.players[res.mvp.pid]
      if (p) p.stats.motm++
    }
  }
  if (!friendly) for (const g of compact.g) {
    const p = st.players[g[1]]
    if (p) { p.stats.goals++; bumpP(ps, p.id, 1) }
    const a = g[2] && st.players[g[2]]
    if (a) { a.stats.assists++; bumpP(ps, a.id, 2) }
  }
}

// Lesión en un partido del simulador rápido (mismas lesiones y duraciones que en el motor completo)
function quickInjury(st, f, p, club) {
  const inj = weightedPick(INJURIES, (i) => i.w)
  const days = randInt(inj.min, inj.max)
  p.injury = { name: inj.name, days, total: days }
  markActive(st, p)
  if (p.club === st.clubId) {
    const where = club ? `en el partido ante el ${st.clubs[f.h === p.club ? f.a : f.h]?.name || 'rival'}` : 'con su selección'
    pushInbox(st, { from: 'Servicios médicos', kind: 'medical', subject: `Lesión: ${p.name}`, body: `${p.name} se lesiona ${where}: ${inj.name.toLowerCase()}. Tiempo estimado de baja: ${spanText(days)} (alta prevista el ${fmtDateLong(addDays(st.date, days))}).`, link: { page: 'plantilla', pid: p.id } })
  } else if (p.ovr >= 84 && days >= 21 && p.club && st.clubs[p.club]) {
    pushNews(st, { kind: 'injury', title: `${p.name}, baja por lesión`, body: `El ${st.clubs[p.club].name} pierde a ${p.short} durante ${weeksText(days)} por ${injArt(inj.name)} ${inj.name.toLowerCase()}${club ? '' : ' sufrida con su selección'}.`, clubs: [p.club] })
  }
}
// Resultado del simulador rápido: estadísticas y lesiones (el cansancio de estos equipos lo lleva la rotación, según
// el calendario: si vuelven a jugar enseguida, descansan titulares)
export function applyQuick(st, f, out, { discipline = true } = {}) {
  const { res, H, A } = out
  f.r = res
  const ps = st.pstats[f.comp] || (st.pstats[f.comp] = {})
  const club = st.comps[f.comp]?.kind !== 'nt'
  ;[[H, res.as], [A, res.hs]].forEach(([R, conceded], side) => {
    for (const pid of R.xi) {
      const p = st.players[pid]
      if (!p) continue
      const dismissal = (res.c || []).find((c) => c[0] === side && c[1] === pid && (c[2] === 'R' || c[2] === 'YR'))
      if (club) { p.stats.apps++; p.stats.starts++; p.stats.mins += dismissal ? dismissal[3] : 90 }
      bumpP(ps, pid, 0)
      if (club && p.pos === 'PO') { p.stats.ga += conceded; if (!conceded) p.stats.cs++ }
      if (!p.injury && rand() < 0.011) quickInjury(st, f, p, club)
    }
    const subs = R.bench.slice(0, 3)
    for (const pid of subs) {
      const p = st.players[pid]
      if (!p || rand() < 0.25) continue
      if (club) { p.stats.apps++; p.stats.mins += 20 }
      bumpP(ps, pid, 0)
      if (!p.injury && rand() < 0.004) quickInjury(st, f, p, club)
    }
  })
  // Las tarjetas del simulador rápido cuentan igual que las del motor completo.
  if (club) for (const c of res.c || []) {
    const p = st.players[c[1]]
    if (!p) continue
    if (c[2] === 'Y') {
      p.stats.yel = (p.stats.yel || 0) + 1
      // Una doble amarilla se sanciona por la expulsión, sin sumar esas tarjetas al ciclo de cinco.
      const double = (res.c || []).some((x) => x[0] === c[0] && x[1] === c[1] && x[2] === 'YR')
      if (discipline && !double) {
        p.yAcc = (p.yAcc || 0) + 1
        if (p.yAcc >= 5) { p.yAcc -= 5; p.newSusp = (p.newSusp || 0) + 1; p.suspReason = 'Acumulación de 5 amarillas' }
      }
    } else if (c[2] === 'R' || c[2] === 'YR') {
      p.stats.red = (p.stats.red || 0) + 1
      if (discipline) {
        p.newSusp = (p.newSusp || 0) + (c[2] === 'YR' ? 1 : randInt(1, 3))
        p.suspReason = c[2] === 'YR' ? 'Expulsión por doble amarilla' : 'Tarjeta roja directa'
      }
    }
  }
  for (const g of res.g) {
    const p = st.players[g[1]]
    if (p) { if (club) p.stats.goals++; bumpP(ps, p.id, 1) }
    const a = g[2] && st.players[g[2]]
    if (a) { if (club) a.stats.assists++; bumpP(ps, a.id, 2) }
  }
}

// artículo de cada lesión («un esguince», «una rotura fibrilar»)
const injArt = (name) => (/^esguince/i.test(name) ? 'un' : 'una')
function weeksText(days) {
  if (days < 7) return `${days} días`
  const w = Math.round(days / 7)
  if (w >= 8) return `${Math.round(days / 30)} meses`
  return `${w} semana${w > 1 ? 's' : ''}`
}

// Sanciones: los sancionados de los equipos que juegan hoy cumplen un partido
export function serveSuspensions(st, fs) {
  for (const f of fs) {
    for (const cid of [f.h, f.a]) {
      for (const p of squadOf(st, cid)) {
        if (p.susp > 0) {
          p.susp--
          if (p.susp === 0) delete p.suspDetail
          if (p.susp === 0 && p.club === st.clubId) pushInbox(st, { from: 'Secretaría técnica', kind: 'match', subject: `${p.short} cumple sanción`, body: `${p.name} ya ha cumplido su sanción y vuelve a estar disponible.`, link: { page: 'plantilla', pid: p.id } })
        }
      }
    }
  }
}
export function newSuspensions(st, fs) {
  for (const f of fs) {
    for (const cid of [f.h, f.a]) {
      for (const p of squadOf(st, cid)) {
        if (!p.newSusp) continue
        p.susp = (p.susp || 0) + p.newSusp
        p.suspDetail = p.suspDetail || p.suspReason
        if (p.club === st.clubId) pushInbox(st, { from: 'Comité de Competición', kind: 'match', subject: `Sanción: ${p.name}`, body: `${p.suspReason}. ${p.name} se perderá ${p.newSusp === 1 ? 'el próximo partido' : `los próximos ${p.newSusp} partidos`}.`, link: { page: 'plantilla', pid: p.id } })
        delete p.newSusp
        delete p.suspReason
      }
    }
  }
}

function updateMorale(st, f) {
  for (const [cid, gf, gc] of [[f.h, f.r.hs, f.r.as], [f.a, f.r.as, f.r.hs]]) {
    const sq = squadOf(st, cid)
    const top = sq.slice().sort((a, b) => b.ovr - a.ovr).slice(0, 14)
    const avg = top.reduce((a, p) => a + p.ovr, 0) / Math.max(1, top.length)
    const full = f.r.full
    const side = cid === f.h ? 'home' : 'away'
    const played = full ? new Set(Object.keys(full.ratings[side]).map(Number)) : f.r.xi ? new Set(f.r.xi[cid === f.h ? 0 : 1]) : null
    const won = gf > gc || (gf === gc && f.r.pens && f.r.pens[cid === f.h ? 0 : 1] > f.r.pens[cid === f.h ? 1 : 0])
    for (const p of sq) {
      const d = won ? 5 : gf === gc ? 0.5 : -4.5
      const didPlay = played ? played.has(p.id) : rand() < 0.6
      let delta = didPlay ? d : d * 0.4 - (p.ovr >= avg ? 2.5 : 0.4)
      delta += (70 - p.morale) * 0.04
      p.morale = clamp(Math.round(p.morale + delta), 15, 100)
    }
  }
}

// Juega todos los partidos pendientes de un día. results: resultados ya calculados (motor completo)
// En ligas de muchos grupos (Tercera Federación, Serie D…) el motor completo solo se usa en el grupo del usuario
function userGroupFilter(st, ul) {
  const comp = st.comps[ul]
  if (!comp) return null
  const rrIdx = comp.stages.findIndex((s) => s.type === 'rr')
  const rr = comp.stages[rrIdx]
  if (!rr || rr.groups.length < 3) return null
  const gi = rr.groups.findIndex((g) => g.teams.includes(st.clubId))
  return gi < 0 ? null : { rrIdx, gi }
}
function simDay(st, date, opts) {
  const fs = fixturesOnDate(st, date).filter((f) => !f.r && st.clubs[f.h] && st.clubs[f.a])
  if (!fs.length) return []
  // mientras se juega el día, lo que se sortee (rondas nuevas) va como pronto a mañana: hoy ya no se jugaría
  const prevSim = st.simDate
  st.simDate = date
  try { return simDayInner(st, date, fs, opts) } finally { if (prevSim) st.simDate = prevSim; else delete st.simDate }
}
function simDayInner(st, date, fs, { fast = false, results = null } = {}) {
  const ul = userLeague(st)
  const ugf = fast ? null : safeStep('grupo del usuario', () => userGroupFilter(st, ul), null)
  const official = fs.filter((f) => !isFriendly(st, f))
  for (const f of fs) {
    // cada partido por separado: si uno falla (un caso raro), se le da un resultado y el día sigue (si no, la partida se
    // quedaba parada en ese día para siempre)
    let marked = false
    try {
      const pre = results?.[f.id]
      const userMatch = f.h === st.clubId || f.a === st.clubId
      if (isFriendly(st, f)) {
        // amistoso de pretemporada: el tuyo con el motor completo (se cansan y se pueden lesionar); los del resto del
        // mundo, solo el marcador. Ni estadísticas, ni tarjetas, ni moral, ni récord del míster
        if (pre) applyResult(st, f, pre)
        else if (!fast && userMatch) applyResult(st, f, simulateFixture(st, f, { userTactics: true }))
        else f.r = quickSim(st, f).res
        markPlayed(st, f); marked = true
        if (userMatch) st.lastUserFixture = f.id
        continue
      }
      const full = f.comp === ul && (!ugf || f.stage !== ugf.rrIdx || f.group === ugf.gi)
      if (pre) applyResult(st, f, pre)
      else if (!fast && (full || userMatch)) applyResult(st, f, simulateFixture(st, f, { userTactics: userMatch }))
      else applyQuick(st, f, quickSim(st, f, { agg: aggregateBefore(st, f) }), { discipline: !fast })
      markPlayed(st, f); marked = true
      if (st.comps[f.comp]?.kind === 'cont') contMatchCoef(st, f)
      if (!fast && f.r.full) updateMorale(st, f)
      else if (!fast && f.comp === ul) updateMorale(st, f)
      if (!fast && userMatch) afterUserMatch(st, f)
    } catch (e) {
      reportIssue(`partido ${f.comp} ${f.h}-${f.a}`, e)
      if (!marked) {
        if (!f.r) f.r = fallbackResult(st, f)
        safeStep('marcar partido', () => markPlayed(st, f))
      }
    }
  }
  // Se cumple la sanción durante este partido, no antes de elegir la alineación.
  if (!fast) safeStep('sanciones cumplidas', () => serveSuspensions(st, official))
  if (!fast) safeStep('sanciones nuevas', () => newSuspensions(st, official))
  progressComps(st)
  if (!fast) safeStep('noticias del día', () => dayNews(st, official))
  if (!st.seasonOver && st.compOrder.every((id) => !st.comps[id] || st.comps[id].done)) seasonEnd(st)
  return fs
}
// Resultado de reserva para un partido que no se ha podido simular (el simulador rápido o, si también falla, un 1-0)
function fallbackResult(st, f) {
  return safeStep('resultado de reserva', () => quickSim(st, f, { agg: aggregateBefore(st, f) }).res, () => ({ hs: 1, as: 0, g: [], q: 1 }))
}

// Tras un partido del usuario: taquilla y récord (sin confianza de la directiva ni destituciones)
function afterUserMatch(st, f) {
  const c = userClub(st)
  const home = f.h === st.clubId
  if (home && f.r.att) {
    const gate = Math.round(f.r.att * c.ticket * 1.12 * (st.comps[f.comp]?.kind === 'cont' ? 1.3 : 1))
    c.lastAttendance = f.r.att
    ledger(st, `Taquilla: ${compName(st, f.comp, true)} vs ${st.clubs[f.a].short} (${f.r.att.toLocaleString('es-ES')} espectadores)`, gate, 'gate')
  }
  st.matchesManaged++
  const gf = home ? f.r.hs : f.r.as
  const ga = home ? f.r.as : f.r.hs
  const opp = st.clubs[home ? f.a : f.h]
  if (gf > ga) st.record.w++; else if (gf === ga) st.record.d++; else st.record.l++
  void opp
  st.lastUserFixture = f.id
}

export function expectedPoints(st, clubId, oppId, home) {
  const d = ratingValue(st, clubId) - ratingValue(st, oppId) + (home ? 2.2 : -2.2)
  const pWin = 1 / (1 + Math.exp(-d / 3.6)) * 0.78
  const pDraw = 0.27 - Math.min(0.12, Math.abs(d) * 0.012)
  return 3 * pWin + pDraw
}

// Noticias del día (solo de la liga del usuario y de sus competiciones)
function dayNews(st, fs) {
  const ul = userLeague(st)
  const mine = fs.filter((f) => f.comp === ul)
  if (mine.length) {
    const big = mine.slice().sort((a, b) => Math.abs(b.r.hs - b.r.as) + (b.r.hs + b.r.as) * 0.1 - (Math.abs(a.r.hs - a.r.as) + (a.r.hs + a.r.as) * 0.1))[0]
    if (big && Math.abs(big.r.hs - big.r.as) >= 3) {
      const w = big.r.hs > big.r.as ? big.h : big.a, l = w === big.h ? big.a : big.h
      pushNews(st, { kind: 'result', title: `Goleada del ${st.clubs[w].name} (${big.r.hs}-${big.r.as})`, body: `${st.clubs[big.h].name} ${big.r.hs}-${big.r.as} ${st.clubs[big.a].name}. Contundente triunfo que deja tocado al ${st.clubs[l].name}.`, clubs: [w, l], fixture: big.id })
    }
    const comp = st.comps[ul]
    const s = comp.stages[mine[0].stage]
    if (s && (s.type === 'rr' || s.type === 'split') && s.groups.length === 1 && mine.every((f) => f.stage === mine[0].stage)) {
      const t = groupTable(st, comp, mine[0].stage, 0)
      const leader = t[0]
      if (leader && t[1]) pushNews(st, { kind: 'league', title: `${comp.short}: el ${st.clubs[leader.id].name} ${s.left === 0 ? 'termina' : 'sigue'} líder con ${leader.pts} puntos`, body: `El ${st.clubs[t[1].id].name} es segundo a ${leader.pts - t[1].pts} punto${leader.pts - t[1].pts === 1 ? '' : 's'}.`, clubs: [leader.id], comp: ul })
    }
  }
  for (const f of fs) {
    if (f.comp !== ul && f.h !== st.clubId && f.a !== st.clubId) continue
    const cnt = {}
    for (const g of f.r.g || []) cnt[g[1]] = (cnt[g[1]] || 0) + 1
    for (const [pid, n] of Object.entries(cnt)) {
      if (n >= 3 && st.players[pid]) pushNews(st, { kind: 'result', title: `¡Hat-trick de ${st.players[pid].name}!`, body: `${st.players[pid].short} firmó ${n} goles en el ${st.clubs[f.h].name} ${f.r.hs}-${f.r.as} ${st.clubs[f.a].name}.`, clubs: [st.players[pid].club], fixture: f.id })
    }
  }
}

// Partido del usuario ya jugado (en directo o simulado) + resto de partidos del día
export function playUserDay(st, fixtureId, userRes, others = {}) {
  const f = fxById(st, fixtureId)
  if (!f || f.r) return
  simDay(st, f.date, { results: { ...others, [f.id]: userRes } })
}

// Partidos del mismo día y competición que el del usuario (se ven en directo)
export function sameDayFixtures(st, f) {
  if (isFriendly(st, f)) return [] // amistosos de todo el mundo: no se juegan en directo con el tuyo
  return fixturesOnDate(st, f.date).filter((x) => !x.r && x.id !== f.id && x.comp === f.comp)
}

// ───────────────────────── Clasificaciones ─────────────────────────
// Tabla «principal» de una liga (la que decide el puesto final)
export function standings(st, lid = userLeague(st)) {
  const comp = st.comps[lid]
  if (comp && lid === st.clubs[st.clubId]?.league && isGroupLeague(st, lid)) return clubTable(st, st.clubId)
  return comp ? finalTable(st, comp) : []
}
// Tabla que se muestra en los resúmenes (fase en curso que contiene al club)
export function currentTable(st, lid = userLeague(st), clubId = st.clubId) {
  const comp = st.comps[lid]
  if (!comp) return { rows: [], title: '', zones: [] }
  const zonesAll = leagueZones(st, lid)
  let idx = comp.stages.findIndex((s) => s.status === 'active' && (s.type === 'rr' || s.type === 'split'))
  if (idx < 0) {
    for (let i = comp.stages.length - 1; i >= 0; i--) if ((comp.stages[i].type === 'rr' || comp.stages[i].type === 'split') && comp.stages[i].status !== 'pending') { idx = i; break }
  }
  if (idx < 0) idx = 0
  const s = comp.stages[idx]
  if (comp.phases.length === 2) {
    const ph = comp.phases[s.phase]
    const rows = s.groups.length > 1 ? groupTable(st, comp, idx, Math.max(0, s.groups.findIndex((g) => g.teams.includes(clubId)))) : groupTable(st, comp, idx, 0)
    const ko = comp.stages.find((x, i) => i > idx && x.phase === s.phase && x.type === 'ko')
    const zones = ko && ko.seedsN && ko.per === 'table' ? [{ from: 1, to: ko.seedsN, kind: 'po', label: ko.name }] : []
    return { rows, title: `${ph.name}${s.groups.length > 1 ? ' · ' + s.groups.find((g) => g.teams.includes(clubId))?.name : ''}`, zones, phase: true }
  }
  if (s.type === 'split' && s.status !== 'pending') {
    const gi = Math.max(0, s.groups.findIndex((g) => g.teams.includes(clubId)))
    return { rows: groupTable(st, comp, idx, gi), title: s.groups[gi].name, zones: zonesAll }
  }
  if (s.groups.length > 1) {
    const gi = Math.max(0, s.groups.findIndex((g) => g.teams.includes(clubId)))
    const rows = groupTable(st, comp, idx, gi)
    if (isGroupLeague(st, lid)) return { rows, title: s.groups[gi].name, zones: leagueZones(st, lid, gi), group: gi }
    const ko = comp.stages.find((x) => x.type === 'ko')
    const zones = ko && ko.seedsN ? [{ from: 1, to: ko.seedsN, kind: 'po', label: ko.name }] : []
    return { rows, title: s.groups[gi].name, zones }
  }
  return { rows: groupTable(st, comp, idx, 0), title: 'Clasificación', zones: zonesAll }
}

// ───────────────────────── Calendario y avance ─────────────────────────
const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id)

// ───── Jornada de un partido («Resultados de la jornada» tras jugar) ─────
// Partidos de la misma competición, fase y jornada (o ronda e ida/vuelta) que `f`, también los de otros días
export function roundFixtures(st, f) {
  if (isFriendly(st, f)) return friendlyFixtures(st, f.md)
  return fixturesOfComp(st, f.comp)
    .filter((x) => x.stage === f.stage && (f.round != null ? x.round === f.round && x.leg === f.leg : x.round == null && x.md === f.md))
    .sort(byDate)
}
// Amistosos de pretemporada que interesan al usuario: el suyo y los de los equipos de su liga (de su grupo en las ligas
// por grupos), el suyo primero. md: ronda (1, 2, 3); sin md, los de toda la pretemporada
export function friendlyCircle(st) {
  const lid = st.clubs[st.clubId]?.league
  const near = new Set(lid && st.comps[lid] ? currentTable(st, lid).rows.map((r) => r.id) : [])
  near.add(st.clubId)
  return near
}
export function friendlyFixtures(st, md = null) {
  const near = friendlyCircle(st)
  const mine = (x) => (x.h === st.clubId || x.a === st.clubId ? 1 : 0)
  return fixturesOfComp(st, PRE_ID).filter((x) => (md == null || x.md === md) && (near.has(x.h) || near.has(x.a)))
    .sort((a, b) => mine(b) - mine(a) || byDate(a, b))
}
// Clasificación del grupo de `f` tras su jornada, con los puestos ganados o perdidos respecto a la anterior
export function roundTable(st, f) {
  const comp = st.comps[f.comp]
  const s = comp?.stages[f.stage]
  if (!s || f.round != null || !['rr', 'split', 'swiss'].includes(s.type)) return null
  const gi = f.group ?? 0
  const g = s.groups?.[gi]
  if (!g?.teams?.length) return null
  // la tabla tal y como quedó tras esa jornada (también al abrir el informe de una jornada antigua)
  const fx = fixturesOfComp(st, comp.id).filter((x) => x.stage === f.stage && (x.group ?? 0) === gi && x.md <= f.md)
  const opts = { carry: g.carry, h2h: comp.h2h, offset: g.offset || 0 }
  const rows = tableFrom(st, g.teams, fx, opts)
  const before = fx.filter((x) => x.md < f.md)
  if (before.some((x) => x.r)) {
    const prev = new Map(tableFrom(st, g.teams, before, opts).map((r) => [r.id, r.pos]))
    for (const r of rows) r.move = (prev.get(r.id) ?? r.pos) - r.pos
  }
  let zones = []
  if (comp.kind === 'league') {
    const cur = currentTable(st, comp.id, g.teams.includes(st.clubId) ? st.clubId : g.teams[0])
    if (cur.rows.length === rows.length && cur.rows.every((r) => g.teams.includes(r.id))) zones = cur.zones || []
  } else if (s.type === 'swiss' && !s.regions && g.teams.length === 36) {
    zones = [{ from: 1, to: 8, kind: 'up', label: 'Octavos de final' }, { from: 9, to: 24, kind: 'upq', label: 'Play-off de eliminatorias' }, { from: 25, to: 36, kind: 'down', label: 'Eliminado' }]
  }
  const title = s.groups.length > 1 ? g.name : comp.kind === 'league' ? (comp.phases?.length > 1 ? comp.phases[s.phase]?.name : 'Clasificación') : s.name
  return { rows, zones, title, swiss: s.type === 'swiss' }
}
export function nextUserFixture(st) {
  return fixturesOfClub(st, st.clubId).filter((f) => !f.r).sort(byDate)[0] || null
}
export function clubFixtures(st, clubId) {
  return fixturesOfClub(st, clubId).slice().sort(byDate)
}
export function lastPlayedMd(st, lid = userLeague(st)) {
  const played = fixturesOfComp(st, lid).filter((f) => f.r && f.md)
  return played.length ? Math.max(...played.map((f) => f.md)) : 0
}
export function currentMatchday(st, lid = userLeague(st)) {
  const f = fixturesOfComp(st, lid).filter((x) => !x.r && x.md).sort(byDate)[0]
  return f ? f.md : lastPlayedMd(st, lid)
}
export function seasonComplete(st) {
  return st.compOrder.every((id) => st.comps[id].done)
}

export function advanceTo(st, target) {
  let guard = 0
  while (st.date < target && guard++ < 400) advanceDay(st)
}

// Avanza hasta el próximo partido del usuario o hasta el final de la temporada
export function advanceUntilEvent(st, maxDays = 150) {
  if (!st.seasonOver) safeStep('partido atrasado', () => unstickUserFixture(st))
  let last = null
  for (let i = 0; i < maxDays; i++) {
    if (st.seasonOver) return
    const f = nextUserFixture(st)
    if (f && f.date <= st.date) return
    if (f) { advanceTo(st, f.date); return }
    // sin partidos tuyos: si ya no queda nada en el calendario y la temporada no termina, algo se ha quedado atascado
    if (last == null || st.date > last) last = lastFixtureDate(st)
    if (st.date > last) {
      safeStep('desatascar la temporada', () => rescueSeason(st))
      last = null
      if (st.seasonOver) return
      if (nextUserFixture(st)) continue
    }
    advanceDay(st)
  }
}

// ───────────────────────── Red de seguridad: la temporada siempre avanza ─────────────────────────
// Antes, una competición atascada (partidos con la fecha ya pasada sin jugar, una fase que espera a algo que no llega,
// un club que no existe…) impedía cerrar la temporada: «Continuar» pasaba días sin que pasara nada y nunca llegaba la
// siguiente. Ahora se desatasca sola: los partidos atrasados se juegan y, si aun así no puede acabar, se da por terminada.

// Fecha del último partido oficial programado (jugado o no)
function lastFixtureDate(st) {
  let last = ''
  for (const f of st.fixtures) if (f.date && f.date > last && st.comps[f.comp]?.kind !== 'friendly') last = f.date
  return last
}
// Partido sin jugar con un club que no existe: resultado administrativo (3-0 para el que sí está)
function walkover(st, f) {
  f.r = { hs: st.clubs[f.h] ? 3 : 0, as: st.clubs[f.a] ? 3 : 0, g: [], q: 1, wo: true }
  safeStep('marcar partido', () => markPlayed(st, f))
}
// Día libre para los dos clubes de un partido a partir de una fecha (como mucho 30 días después)
function freeDayFor(st, f, from) {
  const busy = (id, d) => fixturesOfClub(st, id).some((x) => x !== f && x.date === d)
  let d = from
  for (let k = 0; k < 30; k++, d = addDays(d, 1)) if (!busy(f.h, d) && !busy(f.a, d)) return d
  return from
}
// Partidos sin jugar con la fecha ya pasada (una ronda que se sorteó tarde, una partida antigua…): nunca se jugaban y,
// si era el tuyo, «Continuar» no hacía nada. Se pasan a hoy (el tuyo, al primer día libre desde hoy, y lo juegas con
// normalidad); los de un club que no existe, resultado administrativo
function redateOverdue(st, { userFree = false } = {}) {
  let n = 0, moved = false
  for (const f of st.fixtures) {
    if (f.r) continue
    const comp = st.comps[f.comp]
    if (!comp || comp.done) continue
    if (!st.clubs[f.h] || !st.clubs[f.a]) { if (!f.date || f.date < st.date) { walkover(st, f); n++ } continue }
    if (f.date && f.date >= st.date) continue
    const mine = f.h === st.clubId || f.a === st.clubId
    f.date = mine && userFree ? freeDayFor(st, f, st.date) : st.date
    moved = true
    n++
  }
  if (moved) st.fixtures = st.fixtures.slice() // los índices por fecha se rehacen
  return n
}
export function unstickUserFixture(st) {
  const f = nextUserFixture(st)
  if (f && (!st.clubs[f.h] || !st.clubs[f.a])) walkover(st, f)
  return redateOverdue(st, { userFree: true })
}
// Vacía (sin cambiar los objetos de sitio) los partidos, las competiciones y las estadísticas de la temporada que acaba
function releaseOldSeason(st) {
  dropFixtureIndex(st)
  if (Array.isArray(st.fixtures)) st.fixtures.length = 0
  for (const k of Object.keys(st.comps || {})) delete st.comps[k]
  for (const k of Object.keys(st.pstats || {})) delete st.pstats[k]
}
export function rescueSeason(st) {
  if (!st || st.seasonOver) return false
  const allDone = () => st.compOrder.every((id) => !st.comps[id] || st.comps[id].done)
  // ¿queda algún partido por jugar de hoy en adelante? Entonces la temporada sigue con normalidad
  const hasFuture = () => st.fixtures.some((f) => !f.r && f.date >= st.date && st.comps[f.comp] && !st.comps[f.comp].done && st.comps[f.comp].kind !== 'friendly' && st.clubs[f.h] && st.clubs[f.a])
  const userToday = () => { const uf = nextUserFixture(st); return !!(uf && uf.date <= st.date) }
  // los partidos atrasados se juegan hoy (y lo que salga de ellos, en los días siguientes, con normalidad)
  const playOverdue = () => {
    for (let k = 0; k < 40 && !st.seasonOver; k++) {
      const moved = redateOverdue(st)
      if (userToday()) return // te toca jugar: tu partido lo juegas tú
      if (!moved) return
      simDay(st, st.date, { fast: true })
    }
  }
  const settled = () => {
    if (st.seasonOver || userToday()) return true
    progressComps(st)
    if (allDone()) { seasonEnd(st); return true }
    return hasFuture()
  }
  // 1) partidos atrasados
  playOverdue()
  if (settled()) return true
  // 2) fases que esperan a algo que ya no va a llegar: se sueltan
  for (const id of st.compOrder) {
    const c = st.comps[id]
    if (!c || c.done) continue
    if (c.waiting) c.waitFor = []
    for (const sg of c.stages || []) if (sg.status === 'pending') sg.waitFor = null
  }
  playOverdue()
  if (settled()) return true
  // 3) lo que aun así no puede terminar se da por acabado tal cual
  const left = st.compOrder.filter((id) => st.comps[id] && !st.comps[id].done)
  if (left.length) reportIssue('temporada atascada', new Error(`se cierran ${left.join(', ')} el ${st.date}`))
  for (const id of left) forceFinishComp(st, st.comps[id])
  if (!st.seasonOver) seasonEnd(st)
  return true
}

// Jugadores que necesitan actualización diaria (cansados o lesionados): no se recorre toda la base cada día
const ACTIVE = new WeakMap()
function activeSet(st) {
  let set = ACTIVE.get(st.players)
  if (!set) {
    set = new Set()
    const all = allPlayers(st)
    for (let i = 0; i < all.length; i++) if (all[i].fitness < 100 || all[i].injury) set.add(all[i])
    ACTIVE.set(st.players, set)
  }
  return set
}
function markActive(st, p) {
  const set = ACTIVE.get(st.players)
  if (set) set.add(p)
}
export function advanceDay(st) {
  // (si algo de un día falla, el día pasa igual: la partida nunca se queda parada en una fecha)
  safeStep('jugar el día', () => simDay(st, st.date))
  const prev = st.date
  st.date = addDays(st.date, 1)
  const day = Number(st.date.slice(8, 10)), month = Number(st.date.slice(5, 7))
  safeStep('forma y lesiones', () => dailyFitness(st))
  safeStep('sucesos aleatorios', () => randomEventsDay(st, RANDOM_EVENT_HOOKS, rand))
  safeStep('moral', () => weeklyMorale(st))
  if (day === 1) safeStep('cuentas del mes', () => { monthlyFinances(st, month); if ([1, 3, 6, 9, 11].includes(month)) refreshSquads(st) })
  safeStep('mercado', () => dailyMarket(st, prev))
  safeStep('ojeadores', () => dailyScouting(st))
  if (day === 15) safeStep('progresión mensual', () => monthlyDevelopment(st))
  if (month === 1 && day === 20) safeStep('instalaciones de la CPU', () => aiInvestFacilities(st, { maxPerClub: 1 }))
}
function dailyFitness(st) {
  const act = activeSet(st)
  for (const p of act) {
    if (st.players[p.id] !== p) { act.delete(p); continue }
    if (p.fitness < 100) {
      const rate = p.age <= 23 ? 9 : p.age <= 29 ? 8 : p.age <= 32 ? 6.5 : 5.5
      p.fitness = Math.min(100, p.fitness + rate)
    }
    if (p.injury) {
      p.injury.days--
      if (p.injury.days <= 0) {
        if (p.club === st.clubId) pushInbox(st, { from: 'Servicios médicos', kind: 'medical', subject: `${p.short}, recuperado`, body: `${p.name} ha superado su ${p.injury.name.toLowerCase()} y recibe el alta médica.`, link: { page: 'plantilla', pid: p.id } })
        p.injury = null
        p.fitness = Math.min(p.fitness, 78)
      }
    }
    if (p.fitness >= 100 && !p.injury) act.delete(p)
  }
}
function weeklyMorale(st) {
  // la moral vuelve poco a poco a su valor normal (una vez por semana, equivalente al 1 % diario)
  if (new Date(st.date + 'T12:00:00Z').getUTCDay() === 1) {
    const all = allPlayers(st)
    for (let i = 0; i < all.length; i++) {
      const p = all[i]
      if (p.morale !== 70 && p.club) { const m = p.morale + (70 - p.morale) * 0.068; p.morale = Math.abs(m - 70) < 0.5 ? 70 : m }
    }
  }
}
function dailyMarket(st, prev) {
  const wPrev = windowAt(prev), wNow = windowAt(st.date)
  if (!wPrev && wNow) {
    pushInbox(st, { from: 'Dirección deportiva', kind: 'transfer', subject: `Se abre el ${wNow.label.toLowerCase()}`, body: `El mercado permanecerá abierto hasta el ${fmtDateLong(wNow.to)}.`, link: { page: 'fichajes' } })
  }
  // los acuerdos cerrados con el mercado cerrado se ejecutan en cuanto está abierto (también si la temporada nueva empieza
  // ya dentro de la ventana, el 1 de julio)
  if (wNow && st.pending?.length) executePending(st)
  if (wPrev && !wNow) {
    const n = st.transfers.filter((t) => t.date >= wPrev.from).length
    pushInbox(st, { from: 'Dirección deportiva', kind: 'transfer', subject: `Cierra el ${wPrev.label.toLowerCase()}`, body: `El mercado se ha cerrado con ${n} operaciones en todo el mundo durante la ventana. En «Últimos traspasos» tienes todos los fichajes, club a club.`, link: { page: 'fichajes', tab: 'traspasos' } })
    st.offersIn = st.offersIn.filter((o) => o.status !== 'pending')
  }
  if (wNow) {
    safeStep('ofertas de la CPU', () => aiOffersForUser(st))
    safeStep('fichajes de la CPU', () => aiTransfers(st))
  }
}
function dailyScouting(st) {
  for (const sc of st.scouting || []) {
    if (!sc.done && st.date >= sc.until) {
      sc.done = true
      const p = st.players[sc.pid]
      if (p) {
        p.scouted = true
        pushInbox(st, { from: 'Departamento de ojeo', kind: 'scout', subject: `Informe de ojeo: ${p.name}`, body: scoutReport(st, p), link: { page: 'player', pid: p.id } })
      }
    }
  }
  st.scouting = (st.scouting || []).filter((s) => !s.done || daysBetween(s.until, st.date) < 30)
  for (const [k, t] of Object.entries(st.talks || {})) if ((t.blockedUntil && st.date >= t.blockedUntil) || (t.until && st.date > t.until)) delete st.talks[k]
}

function monthlyFinances(st, month) {
  const c = userClub(st)
  const wages = Math.round(wageBill(st, c.id) / 12)
  const tv = tvIncome(st, c.id), comm = commercialIncome(st, c.id)
  ledger(st, 'Nóminas de la plantilla', -wages, 'wages')
  ledger(st, 'Gastos de staff y operaciones', -Math.round(wages * 0.14 + (tv + comm) * 0.55 / 12), 'ops')
  ledger(st, 'Ingresos comerciales y patrocinio', Math.round(comm / 12), 'commercial')
  if (month >= 8 || month <= 5) ledger(st, `Derechos de TV (${LEAGUE_BY_ID[c.league]?.short || 'liga'})`, Math.round(tv / 10), 'tv')
}

function monthlyDevelopment(st) {
  for (const p of Object.values(st.players)) {
    if (!p.club || p.age > 23 || p.ovr >= p.pot[1]) continue
    const playF = p.stats.apps ? Math.min(1, p.stats.mins / Math.max(1, p.stats.apps * 70)) : 0.2
    if (chance((0.12 + 0.22 * playF + (p.age <= 20 ? 0.08 : 0)) * trainMonthly(st, p.club))) {
      p.ovr++
      if (p.club === st.clubId && p.ovr >= p.prevOvr + 2) {
        pushInbox(st, { from: 'Cuerpo técnico', kind: 'scout', subject: `${p.short} progresa adecuadamente`, body: `${p.name} ha mejorado notablemente en los entrenamientos. Su media sube hasta ${p.ovr}.`, link: { page: 'player', pid: p.id } })
        p.prevOvr = p.ovr
      }
      p.value = Math.min(marketValue(p), roundMoney(p.value * 1.06))
    }
  }
}

function scoutReport(st, p) {
  const c = st.clubs[p.club]
  const lvl = p.pot[1] >= 88 ? 'un talento de nivel mundial' : p.pot[1] >= 82 ? 'un jugador de primer nivel' : p.pot[1] >= 76 ? 'un jugador sólido para una gran liga' : p.pot[1] >= 68 ? 'un jugador de rotación' : 'un jugador modesto'
  return `${p.name} (${p.age} años, ${c ? c.name : 'sin equipo'}) es ${lvl}. Media actual ${p.ovr}, potencial estimado ${p.pot[0]}-${p.pot[1]}.\n\nValor de mercado: ${money(p.value)}.`
}

// ───────────────────────── Mercado de fichajes ─────────────────────────
export function transferWindowOpen(st) { return !!windowAt(st.date) }

// Precio de venta: todos los jugadores son transferibles; los importantes cuestan más
export function askingPrice(st, pid, knownRank = null) {
  const p = st.players[pid]
  if (!p || !p.club) return 0
  const c = st.clubs[p.club]
  // (la IA, que mira cientos de jugadores al día, pasa el puesto ya calculado: ordenar la plantilla cada vez era lento)
  const rank = knownRank ?? squadOf(st, p.club).sort((a, b) => b.ovr - a.ovr).findIndex((x) => x.id === pid)
  // (entre clubes de la CPU; tú pagas su valor de mercado). Como mucho 1,6 veces su valor: antes llegaba a 2,4 y en
  // «Últimos traspasos» salían jugadores de 50 M vendidos por 120 M
  let mult = rank < 3 ? 1.35 : rank < 8 ? 1.2 : rank < 14 ? 1.08 : 0.95
  if (c && ((c.rep >= 5 && rank < 5) || (c.rep === 4 && rank < 2))) mult *= 1.2 // estrellas: más caras, pero se pueden comprar
  const left = p.contract - seasonEndYear(st)
  if (left <= 0) mult *= 0.55; else if (left === 1) mult *= 0.85
  if (p.age >= 31) mult *= 0.85
  const price = Math.min(roundMoney(p.value * mult), p.clause)
  return p.club !== st.clubId ? Math.max(price, academyBusinessFloor(p, st.date)) : price
}

export function wageDemand(st, pid, toClub = st.clubId) {
  const p = st.players[pid]
  const from = p.club ? st.clubs[p.club] : null
  const to = st.clubs[toClub]
  const repGap = from ? from.rep - to.rep : 0
  let d = p.wage * (1.12 + Math.max(0, repGap) * 0.22)
  if (!from) d = p.wage * 1.05
  const scale = (LEAGUE_BY_ID[to.league]?.wage?.[0] || 0.6)
  const floor = 200_000 * Math.exp((p.ovr - 70) * 0.11) * (to.rep / 3) * Math.min(1.2, scale)
  return roundMoney(Math.max(d, floor))
}

export function playerInterest(st, pid, toClub = st.clubId) {
  const p = st.players[pid]
  const from = p.club ? st.clubs[p.club] : null
  const to = st.clubs[toClub]
  const top = squadOf(st, toClub).sort((a, b) => b.ovr - a.ovr).slice(0, 11)
  const avg = top.reduce((a, x) => a + x.ovr, 0) / Math.max(1, top.length)
  let v = 60 + (to.rep - (from ? from.rep : 2)) * 16 + (p.ovr <= avg + 2 ? -6 : 6) + (p.morale < 50 ? 12 : 0)
  if (p.age >= 32) v += 10
  if (p.ovr - avg > 8) v -= 12
  if (from && to.country === p.nat) v += 4
  return clamp(Math.round(v), 0, 100)
}

export function talkKey(kind, pid) { return `${kind}:${pid}` }

// ───── Fichajes del usuario: se paga el valor de mercado y listo ─────
// Precio de un jugador para el usuario: su valor de mercado. También el de los agentes libres: no hay club al que
// pagar, pero ese precio es la prima de fichaje, el sueldo y las comisiones, todo junto (y
// sin regateos: nunca piden más).
export function userPrice(st, pid) {
  const p = st.players[pid]
  const effectiveDate = windowAt(st.date) ? st.date : (nextWindow(st.date)?.from || st.date)
  return p ? Math.max(roundMoney(Math.max(p.value || 0, 50_000)), p.club !== st.clubId ? academyBusinessFloor(p, effectiveDate) : 0) : 0
}
// Muy de vez en cuando (1 de cada 10) el club pide algo más que su valor: 3, 5, 8 millones…, nunca más de 10
export const EXTRA_ASK_CHANCE = 0.1
function extraAsk(value) {
  const steps = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((x) => x * 1e6).filter((x) => x >= value * 0.05 && x <= value * 0.25)
  if (steps.length) return steps[Math.floor(rand() * steps.length)]
  return Math.min(10e6, roundMoney(Math.max(50_000, value * (0.1 + rand() * 0.15))))
}
// Lo que pide el club por el jugador (se decide una vez: volver a abrir la ficha no cambia la respuesta)
export function clubAsk(st, pid) {
  const p = st.players[pid]
  const base = userPrice(st, pid)
  const key = talkKey('ask', pid)
  let t = st.talks[key]
  if (!t || t.base !== base || t.club !== p.club || st.date > t.until) {
    const extra = rand() < EXTRA_ASK_CHANCE ? extraAsk(base) : 0
    t = st.talks[key] = { base, extra, price: base + extra, club: p.club, until: addDays(st.date, 45) }
  }
  return t
}

export function clubRespond(st, pid, fee) {
  const p = st.players[pid]
  const c = st.clubs[p.club]
  const bud = userClub(st).transferBudget
  if (fee > bud) return { status: 'error', text: `No tienes presupuesto suficiente (${money(bud)} disponibles).` }
  const a = clubAsk(st, pid)
  if (fee >= a.price) return { status: 'accepted', text: `El ${c.name} acepta ${money(fee)} por ${p.name}.` }
  return {
    status: 'counter', counter: a.price, extra: a.extra,
    text: a.extra ? `El ${c.name} sube el precio: quiere ${money(a.extra)} más y deja a ${p.name} en ${money(a.price)}.` : `El ${c.name} pide su valor de mercado: ${money(a.price)}.`,
  }
}

// ───── Ventas del usuario: pulsas «Vender» y el jugador se va ─────
// Lo compra un club que pueda pagarlo y al que le encaje por nivel; paga su valor de mercado y, igual que cuando fichas
// tú, 1 de cada 10 veces pone algo más (3, 5, 8 millones…, nunca más de 10). La oferta se decide una vez y se mantiene
// 45 días (volver a abrir la ficha no cambia el club ni el precio).
export const MIN_SQUAD = 16
export function canSell(st, pid) {
  const p = st.players[pid]
  if (!p || p.club !== st.clubId) return { ok: false, why: '' }
  if (p.sold) return { ok: false, why: `Ya está vendido al ${st.clubs[p.sold.club]?.name || 'otro club'}.` }
  const sq = squadOf(st, st.clubId).filter((x) => !x.sold)
  if (sq.length <= MIN_SQUAD) return { ok: false, why: `Necesitas al menos ${MIN_SQUAD} jugadores en la plantilla.` }
  if (p.pos === 'PO' && sq.filter((x) => x.pos === 'PO').length <= 2) return { ok: false, why: 'Necesitas al menos dos porteros.' }
  return { ok: true, why: '' }
}
// filiales y equipos B (algunos no vienen marcados como filial en los datos)
const RESERVE_RE = /\bNXT\b|\bJong\b|Next Gen|\bU-?2[13]\b|Sub-?2[13]|\bReserves\b/
export const isReserveClub = (c) => !!c?.reserve || RESERVE_RE.test(c?.name || '')
function saleBuyer(st, p, fee) {
  const me = userClub(st)
  const clubs = Object.values(st.clubs).filter((c) => c.id !== st.clubId && c.league && !isReserveClub(c) && !c.guest && allowedFor(c, p))
  const fits = (c) => { const r = ratingValue(st, c.id); return r - 6 <= p.ovr && r + 10 >= p.ovr }
  let cands = clubs.filter((c) => c.transferBudget >= fee && fits(c))
  if (!cands.length) cands = clubs.filter((c) => c.transferBudget >= fee)
  if (!cands.length) cands = clubs.sort((a, b) => b.transferBudget - a.transferBudget).slice(0, 8) // los más ricos
  // como en la realidad: la mayoría se quedan en el país, bastantes se van a otra liga del continente y pocos más lejos
  const w = (c) => Math.max(1, c.rep || 1) * (squadSize(st, c.id) < 26 ? 1.5 : 1) * natWeight(c, p)
  const tiers = [cands.filter((c) => c.country === me.country), cands.filter((c) => c.country !== me.country && c.conf === me.conf), cands.filter((c) => c.conf !== me.conf)]
  const r = rand()
  for (const i of r < 0.55 ? [0, 1, 2] : r < 0.88 ? [1, 0, 2] : [2, 1, 0]) if (tiers[i].length) return weightedPick(tiers[i], w)
  return weightedPick(cands, w)
}
export function saleOffer(st, pid) {
  const p = st.players[pid]
  if (!p || p.club !== st.clubId) return null
  const base = roundMoney(Math.max(p.value || 0, 50_000))
  const key = talkKey('sell', pid)
  let t = st.talks[key]
  if (!t || t.base !== base || st.date > t.until || !st.clubs[t.club]?.league) {
    const extra = rand() < EXTRA_ASK_CHANCE ? extraAsk(base) : 0
    const buyer = saleBuyer(st, p, base + extra)
    t = st.talks[key] = { base, extra, price: base + extra, club: buyer.id, until: addDays(st.date, 45) }
  }
  return t
}
// Vender: con el mercado abierto el jugador se va en el acto; con el mercado cerrado la venta queda cerrada, el dinero
// entra ya y el jugador se marcha el día que abre la ventana.
export function sellPlayer(st, pid) {
  const chk = canSell(st, pid)
  if (!chk.ok) return { ok: false, text: chk.why }
  const p = st.players[pid]
  const o = saleOffer(st, pid)
  const buyer = st.clubs[o.club]
  delete st.talks[talkKey('sell', pid)]
  for (const x of st.offersIn) if (x.pid === pid && x.status === 'pending') x.status = 'withdrawn'
  const wage = roundMoney(Math.max(p.wage * 1.1, p.wage))
  const years = p.age >= 32 ? 1 : p.age >= 29 ? 2 : randInt(3, 5)
  const plus = o.extra ? ` (${money(o.extra)} más que su valor)` : ''
  if (!transferWindowOpen(st)) {
    const nw = nextWindow(st.date)
    userClub(st).transferBudget += o.price
    p.sold = { club: buyer.id, fee: o.price, date: nw ? nw.from : null }
    st.pending.push({ pid, fee: o.price, wage, years, to: buyer.id, from: st.clubId, agreed: st.date, sale: true })
    pushInbox(st, { from: 'Dirección deportiva', kind: 'transfer', subject: `Venta cerrada: ${p.name}`, body: `El ${buyer.name} paga ${money(o.price)}${plus} por ${p.name}. El dinero ya está en caja; ${p.short} se marchará cuando abra el mercado${nw ? `, el ${fmtDateLong(nw.from)}` : ''}.` })
    return { ok: true, pending: true, club: buyer.id, fee: o.price, extra: o.extra, opens: nw ? nw.from : null }
  }
  doTransfer(st, pid, buyer.id, o.price, wage, years)
  pushInbox(st, { from: 'Dirección deportiva', kind: 'transfer', subject: `${p.name} vendido al ${buyer.name}`, body: `El ${buyer.name} paga ${money(o.price)}${plus} por ${p.name}. El dinero ya está en caja.` })
  return { ok: true, pending: false, club: buyer.id, fee: o.price, extra: o.extra }
}

function breakTalks(st, key, text) {
  st.talks[key] = { blockedUntil: addDays(st.date, 21) }
  return { status: 'broken', text }
}

// Sin salarios ni contratos a la vista: tras el acuerdo con el club (o si está libre), el jugador firma. El sueldo y la
// duración se fijan por dentro.
export function signTerms(st, pid) {
  const p = st.players[pid]
  return { wage: roundMoney(wageDemand(st, pid)), years: p.age >= 32 ? 1 : p.age >= 29 ? 2 : p.age >= 25 ? 3 : 4 }
}
export function playerAgree(st, pid) {
  const p = st.players[pid]
  const key = talkKey('player', pid)
  delete st.talks[key]
  return { status: 'accepted', text: `${p.name} acepta unirse al ${userClub(st).name}.`, ...signTerms(st, pid) }
}

export function playerRespond(st, pid, wage, years, { renewal = false } = {}) {
  const p = st.players[pid]
  const key = talkKey(renewal ? 'renew' : 'player', pid)
  const t = st.talks[key] || (st.talks[key] = { patience: 3, rounds: 0 })
  if (t.blockedUntil) return { status: 'blocked', text: `${p.short} no quiere hablar de su contrato hasta el ${fmtDateLong(t.blockedUntil)}.` }
  t.rounds++
  if (!renewal) {
    const interest = playerInterest(st, pid)
    if (interest < 28) return breakTalks(st, key, `${p.short} no está interesado en unirse al ${userClub(st).name} en este momento.`)
  }
  let demand = renewal ? renewalDemand(st, pid) : wageDemand(st, pid)
  if (p.age >= 30 && years >= 3) demand *= 0.95
  if (p.age <= 23 && years >= 4) demand *= 0.97
  if (years === 1 && p.age < 30) demand *= 1.06
  if (wage >= demand * 0.985) {
    return { status: 'accepted', text: renewal ? `${p.short} acepta la renovación: ${money(wage)}/año hasta junio de ${contractEndYear(st, years, true)}.` : `${p.short} acepta tus condiciones: ${money(wage)} por temporada durante ${years} año${years > 1 ? 's' : ''}.` }
  }
  const counter = roundMoney(demand)
  // si la cifra redondeada no supera lo ofrecido, la diferencia es simbólica: acepta
  if (counter <= wage) return { status: 'accepted', text: renewal ? `${p.short} acepta la renovación: ${money(wage)}/año hasta junio de ${contractEndYear(st, years, true)}.` : `${p.short} acepta tus condiciones: ${money(wage)} por temporada durante ${years} año${years > 1 ? 's' : ''}.` }
  t.patience -= wage < demand * 0.75 ? 2 : 1
  if (t.patience <= 0) return breakTalks(st, key, `${p.short} considera que no valoras su trabajo y rompe las conversaciones.`)
  return { status: 'counter', counter, text: `${p.short} pide ${money(counter)} por temporada para firmar.` }
}

export function renewalDemand(st, pid) {
  const p = st.players[pid]
  const c = st.clubs[p.club]
  const scale = Math.min(1.2, LEAGUE_BY_ID[c.league]?.wage?.[0] || 0.6)
  const market = 200_000 * Math.exp((p.ovr - 70) * 0.11) * (c.rep / 3) * 1.1 * scale
  let d = Math.max(p.wage * (1.08 + (p.morale < 50 ? 0.15 : 0)), market)
  if (p.age >= 33) d *= 0.8
  return roundMoney(d)
}

export function completeSigning(st, pid, fee, wage, years) {
  const p = st.players[pid]
  const open = transferWindowOpen(st)
  delete st.talks[talkKey('club', pid)]
  delete st.talks[talkKey('player', pid)]
  delete st.talks[talkKey('ask', pid)]
  if (!open) {
    st.pending.push({ pid, fee, wage, years, to: st.clubId, from: p.club, agreed: st.date })
    userClub(st).transferBudget -= fee
    pushInbox(st, { from: 'Dirección deportiva', kind: 'transfer', subject: `Acuerdo cerrado: ${p.name}`, body: `Hemos cerrado el fichaje de ${p.name} por ${money(fee)}. Se incorporará a la plantilla cuando se abra el mercado de fichajes.` })
    return { pending: true }
  }
  doTransfer(st, pid, st.clubId, fee, wage, years)
  return { pending: false }
}

function executePending(st) {
  for (const t of st.pending) {
    const p = st.players[t.pid]
    if (!p) continue
    if (t.sale) {
      if (p.club !== t.from) continue
      if (st.clubs[t.from]) st.clubs[t.from].transferBudget -= t.fee // ya se cobró al cerrar la venta: doTransfer lo vuelve a sumar
    } else if (st.clubs[t.to]) st.clubs[t.to].transferBudget += t.fee // ya se pagó al cerrar el fichaje: doTransfer lo vuelve a restar
    doTransfer(st, t.pid, t.to, t.fee, t.wage, t.years)
  }
  st.pending = []
}

export function doTransfer(st, pid, toClub, fee, wage, years) {
  const p = st.players[pid]
  const fromClub = p.club
  const from = fromClub ? st.clubs[fromClub] : null
  const to = st.clubs[toClub]
  if (from) from.transferBudget += fee
  to.transferBudget -= fee
  const used = new Set(squadOf(st, toClub).map((x) => x.num))
  if (used.has(p.num) || !p.num) {
    let n = p.pos === 'PO' ? 13 : 14
    while (used.has(n)) n++
    p.num = n
  }
  setClub(st, p, toClub)
  p.wage = wage
  p.contract = seasonEndYear(st) + years - 1
  delete p.listed
  delete p.sold
  p.joined = st.date
  delete p.academyBusiness // la inversión solo corresponde al club que ascendió al jugador
  p.morale = clamp(p.morale + 10, 0, 100)
  p.scouted = p.scouted || toClub === st.clubId
  p.clause = clauseFor(p, to.rep)
  // registro del mercado mundial («Últimos traspasos»): datos del jugador en el momento del fichaje
  st.transfers.unshift({ date: st.date, pid, from: fromClub, to: toClub, fee, name: p.name, pos: p.pos, age: p.age, ovr: p.ovr, flag: p.flag })
  if (st.transfers.length > TRANSFER_LOG) st.transfers.length = TRANSFER_LOG
  if (fromClub === st.clubId) {
    ledger(st, `Traspaso de ${p.name} al ${to.name}`, fee, 'transfers')
    const lu = userClub(st).lineup
    if (lu) lu.slots = lu.slots.map((x) => (x === pid ? null : x))
    st.shortlist = st.shortlist.filter((x) => x !== pid)
  }
  if (toClub === st.clubId) {
    if (fee) ledger(st, `Fichaje de ${p.name}${from ? ` (${from.name})` : ''}`, -fee, 'transfers')
    st.shortlist = st.shortlist.filter((x) => x !== pid)
    pushInbox(st, { from: 'Dirección deportiva', kind: 'transfer', subject: `¡${p.name} ya es jugador del ${to.name}!`, body: `${p.name} llega${fee ? ` tras un traspaso de ${money(fee)}` : ' como agente libre'}. Lucirá el dorsal ${p.num}.`, link: { page: 'player', pid } })
  }
  const ul = userLeague(st)
  const relevant = fromClub === st.clubId || toClub === st.clubId || p.ovr >= 82 || to.league === ul || (from && from.league === ul)
  if (relevant) {
    pushNews(st, {
      kind: 'transfer',
      title: `OFICIAL: ${p.name} ${from ? `ficha por el ${to.name}` : `firma con el ${to.name}`}`,
      body: from ? `El ${from.name} traspasa a ${p.short} al ${to.name} por ${fee ? money(fee) : 'una cantidad no revelada'}.` : `${p.short} llega libre al ${to.name}.`,
      clubs: [fromClub, toClub].filter(Boolean), pid,
    })
  }
}

export function contractEndYear(st, years, renewal = false) {
  return seasonEndYear(st) + years - (renewal ? 0 : 1)
}
export function renewalYearOptions(st, pid) {
  const p = st.players[pid]
  const min = Math.max(1, p.contract - seasonEndYear(st) + 1)
  const out = []
  for (let y = min; y <= Math.max(min, 5); y++) out.push(y)
  return out
}

export function renewContract(st, pid, wage, years) {
  const p = st.players[pid]
  p.wage = wage
  p.contract = contractEndYear(st, years, true)
  p.morale = clamp(p.morale + 12, 0, 100)
  delete st.talks[talkKey('renew', pid)]
  pushNews(st, { kind: 'transfer', title: `${p.name} renueva con el ${userClub(st).name}`, body: `${p.short} amplía su contrato hasta ${p.contract}.`, clubs: [st.clubId], pid })
}

export function startScouting(st, pid) {
  if (st.scouting.some((s) => s.pid === pid && !s.done)) return
  const days = randInt(3, 7)
  st.scouting.push({ pid, start: st.date, until: addDays(st.date, days), done: false })
  return days
}

// Búsqueda en el mercado mundial (todos los jugadores son fichables)
// Filtros del mercado (los mismos para la lista y para el número del botón «Ver jugadores»). La media va por tramos
// (mínima y máxima): «50 a 59» enseña solo jugadores de 50 a 59 de media.
function marketFilter(st, { q = '', pos = '', group = '', league = '', country = '', conf = '', club = 0, minOvr = 0, maxOvr = 99, minAge = 0, maxAge = 99, maxPrice = 0, free = false } = {}) {
  const needle = q.trim().toLowerCase()
  const lo = Number(minOvr) || 0, hi = maxOvr == null ? 99 : Number(maxOvr), aLo = Number(minAge) || 0, aHi = maxAge == null ? 99 : Number(maxAge)
  return (p) => {
    if (p.club === st.clubId) return false
    if (free && p.club) return false
    if (club && p.club !== club) return false
    if (p.ovr < lo || p.ovr > hi || p.age < aLo || p.age > aHi) return false
    if (pos && p.pos !== pos) return false
    if (group && POS_GROUP[p.pos] !== group) return false
    const c = p.club ? st.clubs[p.club] : null
    if (league && (!c || c.league !== league)) return false
    if (country && (!c || c.country !== country)) return false
    if (conf && (!c || c.conf !== conf)) return false
    if (needle && !p.name.toLowerCase().includes(needle) && !(c && c.name.toLowerCase().includes(needle))) return false
    if (maxPrice && userPrice(st, p.id) > maxPrice) return false
    return true
  }
}
export function countPlayers(st, filters = {}) {
  const ok = marketFilter(st, filters)
  let n = 0
  for (const p of Object.values(st.players)) if (ok(p)) n++
  return n
}
export function searchPlayers(st, filters = {}) {
  const { sort = 'ovr', limit = 120 } = filters
  const ok = marketFilter(st, filters)
  const out = []
  for (const p of Object.values(st.players)) if (ok(p)) out.push(p)
  const key = sort === 'value' ? (p) => -p.value : sort === 'age' ? (p) => p.age : sort === 'pot' ? (p) => -(p.scouted || p.club === st.clubId ? p.pot[1] : 0) : sort === 'ovrAsc' ? (p) => p.ovr : (p) => -p.ovr
  if (sort === 'name') out.sort((a, b) => a.name.localeCompare(b.name, 'es'))
  else out.sort((a, b) => key(a) - key(b) || b.ovr - a.ovr)
  return { total: out.length, list: out.slice(0, limit) }
}

// Ofertas de clubes de la IA por jugadores del usuario
function aiOffersForUser(st) {
  const mine = squadOf(st, st.clubId)
  // tras un descenso, las figuras de tu equipo reciben muchas más ofertas de clubes de más categoría
  const ex = st.exodus?.y === st.seasonYear && windowAt(st.date)?.kind === 'summer' ? new Map(st.exodus.list.filter((e) => e.user).map((e) => [e.pid, e.p])) : null
  const myTier = LEAGUE_BY_ID[userClub(st).league]?.tier || 9
  for (const p of mine) {
    if (p.sold) continue
    const boost = ex?.get(p.id) || 0
    const pChance = (p.ovr >= 80 ? 0.006 : 0.0025) * (1 + 14 * boost)
    if (!chance(pChance)) continue
    if (st.offersIn.some((o) => o.pid === p.id && o.status === 'pending')) continue
    let buyers = Object.values(st.clubs).filter((c) => c.id !== st.clubId && c.league && !c.reserve && allowedFor(c, p) && c.transferBudget >= p.value * 0.7 && ratingValue(st, c.id) - 4 <= p.ovr && ratingValue(st, c.id) + 10 >= p.ovr)
    if (boost) buyers = buyers.filter((c) => (LEAGUE_BY_ID[c.league]?.tier || 9) < myTier && ratingValue(st, c.id) >= ratingValue(st, st.clubId))
    if (!buyers.length) continue
    const b = weightedPick(buyers, (c) => (c.country === userClub(st).country ? 2 : 1) * c.rep * natWeight(c, p))
    const cap = p.value + 10e6 // como en las ventas: nunca más de 10 millones por encima de su valor
    const fee = roundMoney(Math.min(b.transferBudget, cap, p.value * (1.05 + rand() * 0.35)))
    if (fee <= 0) continue
    const offer = { id: nextId(st, 'o'), pid: p.id, club: b.id, fee, max: roundMoney(Math.min(cap, fee * (1.05 + rand() * 0.25))), date: st.date, status: 'pending', expires: addDays(st.date, 5) }
    st.offersIn.unshift(offer)
    pushInbox(st, { from: b.name, kind: 'offer', subject: `Oferta por ${p.name}`, body: `${boost ? `Tras el descenso, ${p.short} tiene pretendientes de más categoría. ` : ''}El ${b.name} (${LEAGUE_BY_ID[b.league]?.short || ''}) ofrece ${money(fee)} por el traspaso de ${p.name}. La oferta expira el ${fmtDateLong(offer.expires)}.`, link: { page: 'fichajes', tab: 'ofertas' }, offerId: offer.id })
  }
  for (const o of st.offersIn) if (o.status === 'pending' && st.date > o.expires) o.status = 'expired'
}

// lo que se pide al contestar una oferta: un 20 % más, sin pasar de 10 millones por encima de su valor
export function counterAsk(st, o) {
  const p = st.players[o.pid]
  return roundMoney(Math.min(o.fee * 1.2, (p?.value || 0) + 10e6))
}
export function answerOffer(st, offerId, action) {
  const o = st.offersIn.find((x) => x.id === offerId)
  if (!o || o.status !== 'pending') return { text: 'La oferta ya no está disponible.' }
  const p = st.players[o.pid]
  if (action === 'reject') { o.status = 'rejected'; return { text: `Has rechazado la oferta del ${st.clubs[o.club].name}.` } }
  if (action === 'counter') {
    const ask = counterAsk(st, o)
    if (ask <= o.max) { o.fee = ask; o.countered = true; return { text: `El ${st.clubs[o.club].name} acepta pagar ${money(ask)}. Confirma el traspaso para cerrarlo.`, ok: true } }
    o.status = 'withdrawn'
    return { text: `El ${st.clubs[o.club].name} considera excesiva tu petición y retira la oferta.` }
  }
  if (action === 'accept') {
    if (!transferWindowOpen(st)) return { text: 'El mercado está cerrado.' }
    if (p.club !== st.clubId || p.sold) { o.status = 'withdrawn'; return { text: `${p.name} ya no está disponible.` } }
    o.status = 'accepted'
    const wage = roundMoney(Math.max(p.wage * 1.1, p.wage))
    doTransfer(st, p.id, o.club, o.fee, wage, randInt(3, 5))
    return { text: `${p.name} ha sido traspasado al ${st.clubs[o.club].name} por ${money(o.fee)}.`, ok: true }
  }
}

// Fichajes entre clubes de la IA durante el mercado, en todo el mundo, con un volumen parecido al real: unos 110 intentos
// al día en verano y 45 en invierno (miles de operaciones por ventana), con el arreón de los últimos días. Además de los
// jugadores que dan el salto a un club mayor, los grandes venden a los que les sobran a clubes más modestos y muchos
// agentes libres encuentran equipo. Se guardan las últimas TRANSFER_LOG operaciones.
const TRANSFER_LOG = 25000
function aiTransfers(st) {
  const w = windowAt(st.date)
  if (!w) return
  if (w.kind === 'summer') exodusDay(st)
  const left = daysBetween(st.date, w.to)
  const base = w.kind === 'summer' ? 110 : 45
  const n = Math.round(base * (left <= 2 ? 2 : left <= 6 ? 1.4 : 1) * (0.75 + rand() * 0.5))
  if (!n) return
  // el Athletic gasta primero en cantera y entrenamiento (policy.js)
  for (const id of ATHLETIC) focusInvest(st, id)
  const buyers = Object.values(st.clubs).filter((c) => c.id !== st.clubId && c.league && c.transferBudget > 5e4)
  if (!buyers.length) return
  // comprador al azar según su presupuesto (pesos calculados una vez al día). El Athletic ficha menos (gasta en cantera)
  const cum = []
  let tot = 0
  for (const c of buyers) { tot += Math.sqrt(c.transferBudget) * (ATHLETIC.has(c.id) ? 0.5 : 1); cum.push(tot) }
  const pickBuyer = () => {
    const r = rand() * tot
    let lo = 0, hi = cum.length - 1
    while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid] < r) lo = mid + 1; else hi = mid }
    return buyers[lo]
  }
  // muestra del día (~10.000 jugadores) repartida por demarcaciones: recorrer los 83.000 en cada fichaje es lento.
  // No entran los del club del usuario (sus ventas van por ofertas) ni los que han cambiado de club hace menos de 150 días.
  const cut = addDays(st.date, -150)
  const all = allPlayers(st)
  const step = Math.max(1, Math.floor(all.length / 10000))
  const pool = { GK: [], DF: [], MF: [], FW: [] }
  for (let i = randInt(0, step - 1); i < all.length; i += step) {
    const p = all[i]
    if (p.club === st.clubId || (p.joined && p.joined > cut)) continue
    const g = pool[POS_GROUP[p.pos]]
    if (g) g.push(p)
  }
  // cada demarcación ordenada por media: cada intento solo recorre la franja de medias que le interesa
  for (const g of Object.values(pool)) g.sort((a, b) => a.ovr - b.ovr)
  const ctx = { pool, ranks: new Map(), all, cut, win: w }
  for (let k = 0; k < n; k++) {
    const buyer = pickBuyer()
    // Parte de los intentos busca en todo el mercado nacional, no solo en la muestra mundial del día.
    aiTransferOne(st, buyer, ctx, { domestic: !lowTier(buyer) && rand() < 0.2 })
  }
  // categorías modestas (de la tercera para abajo): fichan más, y casi siempre jugadores de su país (policy.js). Unos
  // 3 fichajes por club en verano y 1 en invierno, repartidos por los días de la ventana
  const low = lowBuyers(st)
  if (low.length) {
    const days = Math.max(20, daysBetween(w.from, w.to))
    const nLow = Math.round((low.length * (w.kind === 'summer' ? 3 : 1) * 1.6 / days) * (left <= 2 ? 1.6 : 1) * (0.75 + rand() * 0.5))
    for (let k = 0; k < nLow; k++) aiTransferOne(st, low[Math.floor(rand() * low.length)], ctx, { domestic: rand() < P_DOMESTIC_LOW })
  }
  // agentes libres: clubes de su nivel que los fichan sin pagar traspaso
  const free = []
  for (const g of Object.values(pool)) for (const p of g) if (!p.club && p.age <= 33) free.push(p)
  // pocos al día y solo clubes cortos de plantilla: la bolsa sigue ahí para el usuario
  const nf = Math.min(free.length, Math.round(n / 14))
  if (!nf) return
  const clubs = Object.values(st.clubs).filter((c) => c.league && c.id !== st.clubId)
  for (let k = 0; k < nf; k++) {
    const p = free[Math.floor(rand() * free.length)]
    if (p.club) continue
    let best = null, bd = 99
    for (let i = 0; i < 24; i++) {
      const c = clubs[Math.floor(rand() * clubs.length)]
      if (squadSize(st, c.id) >= 23) continue
      if (!allowedFor(c, p) || skipForeignLow(c, p, rand())) continue
      const d = Math.abs(ratingValue(st, c.id) - 2 - p.ovr)
      if (d > 4) continue
      const need = squadNeeds(squadOf(st, c.id))[POS_GROUP[p.pos]]
      const score = d - (domestic(c, p) ? 0.8 : 0) - Math.min(5, (need?.score || 0) * 0.3)
      if (score < bd) { bd = score; best = c }
    }
    if (!best) continue
    const scale = LEAGUE_BY_ID[best.league]?.wage?.[0] || 0.5
    doTransfer(st, p.id, best.id, 0, roundMoney(Math.max(p.wage * 0.9, 40_000 * scale)), randInt(1, 3))
  }
}
// Compradores de las categorías modestas (de la tercera para abajo): ni filiales ni invitados
function lowBuyers(st) {
  const out = []
  for (const c of Object.values(st.clubs)) if (c.id !== st.clubId && c.league && !c.guest && !isReserveClub(c) && lowTier(c)) out.push(c)
  return out
}
// Jugadores de una nacionalidad y demarcación, ordenados por media: índice de todo el mundo que se rehace una vez al mes
// (las medias cambian cada mes). Los filtros del día (los del usuario, los que acaban de cambiar de club, los que ya no
// están) se aplican al consultarlo, en aiTransferOne.
const FLAG_IDX = new WeakMap()
function playersOfFlag(st, ctx, flag, g) {
  const key = `${st.seasonYear}|${st.date.slice(0, 7)}`
  let e = FLAG_IDX.get(st.players)
  if (!e || e.key !== key) {
    const by = new Map()
    for (const p of ctx.all) {
      const grp = POS_GROUP[p.pos]
      if (!grp) continue
      for (const flag of new Set([p.flag, p.flag2].filter(Boolean))) {
        let x = by.get(flag)
        if (!x) by.set(flag, (x = { GK: [], DF: [], MF: [], FW: [] }))
        x[grp].push(p)
      }
    }
    for (const x of by.values()) for (const a of Object.values(x)) a.sort((u, v) => u.ovr - v.ovr)
    e = { key, by }
    FLAG_IDX.set(st.players, e)
  }
  return e.by.get(flag)?.[g] || []
}
// puesto del jugador en su plantilla por media (0 = el mejor)
const rankInSquad = (st, p) => squadOf(st, p.club).reduce((k, x) => k + (x.ovr > p.ovr ? 1 : 0), 0)
// lo mismo con las medias de cada plantilla ordenadas y guardadas durante el día (búsqueda binaria)
function rankCached(st, ranks, p) {
  let a = ranks.get(p.club)
  if (!a) { a = squadOf(st, p.club).map((x) => x.ovr).sort((x, y) => y - x); ranks.set(p.club, a) }
  let lo = 0, hi = a.length
  while (lo < hi) { const mid = (lo + hi) >> 1; if (a[mid] > p.ovr) lo = mid + 1; else hi = mid }
  return lo
}
function aiTransferOne(st, buyer, ctx, { domestic: dom = false } = {}) {
  const { pool, ranks } = ctx
  const sq = squadOf(st, buyer.id)
  if (sq.length >= 30) return
  const needs = squadNeeds(sq)
  const g = chooseNeededGroup(sq, rand)
  const mine = sq.filter((p) => POS_GROUP[p.pos] === g).sort((a, b) => b.ovr - a.ovr)
  const ref0 = mine[Math.min(g === 'GK' ? 0 : 2, mine.length - 1)]?.ovr ?? Math.round(ratingValue(st, buyer.id)) - 3
  const ref = needs[g].missing ? Math.min(ref0, Math.round(ratingValue(st, buyer.id)) - 8) : ref0
  const targets = []
  // el Athletic solo mira jugadores españoles; un club modesto que busca «de casa», solo los de su país (de todos los
  // jugadores, no de la muestra del día)
  const only = NATIONAL_ONLY[buyer.id]
  // el Athletic ficha poco (vive de su cantera): como mucho 2 jugadores en verano y 1 en invierno
  if (ATHLETIC.has(buyer.id) && ctx.win) {
    let k = 0
    for (const t of st.transfers) { if (t.date < ctx.win.from) break; if (t.to === buyer.id && t.from) k++ }
    if (k >= (ctx.win.kind === 'summer' ? 2 : 1)) return
  }
  const flag = only || (dom ? flagOfClub(buyer) : null)
  const arr = flag ? playersOfFlag(st, ctx, flag, g) : pool[g]
  let lo = 0, hi = arr.length
  while (lo < hi) { const mid = (lo + hi) >> 1; if (arr[mid].ovr <= ref) lo = mid + 1; else hi = mid }
  let end = lo, top = arr.length
  while (end < top) { const mid = (end + top) >> 1; if (arr[mid].ovr <= ref + 6) end = mid + 1; else top = mid }
  // en el índice por nacionalidad la franja puede tener cientos de jugadores: se miran como mucho 120 al azar
  const span = end - lo
  const probes = flag ? Math.min(span, 120) : span
  for (let k = 0; k < probes; k++) {
    const p = arr[flag && span > 120 ? lo + Math.floor(rand() * span) : lo + k]
    if (p.club === buyer.id || p.club === st.clubId || p.joined === st.date) continue
    if (flag && ((p.joined && p.joined > ctx.cut) || st.players[p.id] !== p)) continue
    if (p.club) {
      const sc = st.clubs[p.club]
      if (squadSize(st, p.club) <= 18 || !canSparePlayer(squadOf(st, p.club), p)) continue
      // a un club menor solo se vende a quien sobra (fuera de los 16 mejores de su plantilla); entre iguales, a veces
      if (sc.rep > buyer.rep) { if (rankCached(st, ranks, p) < 16) continue } else if (sc.rep === buyer.rep && rand() < 0.5) continue
    }
    targets.push(p)
  }
  if (!targets.length) { if (dom && !only) return aiTransferOne(st, buyer, ctx); return }
  // 40 al azar (Fisher-Yates parcial)
  const m = Math.min(40, targets.length)
  for (let i = 0; i < m; i++) {
    const j = i + Math.floor(rand() * (targets.length - i))
    const x = targets[i]; targets[i] = targets[j]; targets[j] = x
  }
  const affordable = []
  for (let i = 0; i < m; i++) {
    const p = targets[i]
    if (!p.club) { affordable.push(p); continue }
    if (askingPrice(st, p.id, rankCached(st, ranks, p)) > buyer.transferBudget) continue
    // un grande casi nunca vende a una de sus figuras a un rival directo de su liga
    const sc = st.clubs[p.club]
    if (sc.league === buyer.league && sc.rep >= 4 && rand() < 0.85 && rankCached(st, ranks, p) < 5) continue
    affordable.push(p)
  }
  if (!affordable.length) { if (dom && !only) return aiTransferOne(st, buyer, ctx); return }
  const t = weightedPick(affordable, (p) => (p.age <= 28 ? 1.5 : 0.7) * (st.clubs[p.club]?.country === buyer.country ? 2 : 1) * (p.club ? 1 : 0.6) * natWeight(buyer, p) * roleNeedWeight(sq, p))
  const fee = t.club ? askingPrice(st, t.id) : 0
  if (fee > buyer.transferBudget) return // la plantilla puede haber cambiado desde la primera valoración
  // cuanto más cara, más difícil que se cierre (como en la realidad: una docena de más de 60 M por verano y casi ninguna
  // de más de 120 M): se descarta con probabilidad 1 - e^(-traspaso / 29 M)
  if (fee > 3e6 && rand() < Math.min(0.99, 1 - Math.exp(-fee / 2.9e7))) return
  const scale = LEAGUE_BY_ID[buyer.league]?.wage?.[0] || 0.5
  const wage = roundMoney(Math.max(t.wage * 1.15, 60_000 * scale))
  doTransfer(st, t.id, buyer.id, fee, wage, randInt(2, 5))
  // el comprador libera al peor de la plantilla si se pasa de 30
  const after = squadOf(st, buyer.id)
  if (after.length > 30) {
    const worst = after.filter((p) => p.id !== t.id).sort((a, b) => a.ovr - b.ovr)[0]
    if (worst) setClub(st, worst, 0)
  }
}

// ───────────────────────── Estadísticas ─────────────────────────
// Máximos goleadores / asistentes de una competición: [{ p, pj, g, a }]
export function compLeaders(st, compId, kind = 'goals', n = 10) {
  const ps = st.pstats[compId] || {}
  const k = kind === 'assists' ? 2 : 1
  const rows = []
  for (const [pid, e] of Object.entries(ps)) {
    if (!e[k]) continue
    const p = st.players[pid]
    if (!p) continue
    rows.push({ p, pj: e[0], g: e[1], a: e[2] })
  }
  rows.sort((x, y) => (k === 1 ? y.g - x.g || y.a - x.a : y.a - x.a || y.g - x.g) || x.pj - y.pj || x.p.name.localeCompare(y.p.name))
  return rows.slice(0, n)
}

export function leaders(st, kind, n = 20, lid = userLeague(st)) {
  if (kind === 'goals' || kind === 'assists') return compLeaders(st, lid, kind, n).map((r) => r.p)
  const clubs = new Set(Object.values(st.clubs).filter((c) => c.league === lid).map((c) => c.id))
  const ps = Object.values(st.players).filter((p) => clubs.has(p.club))
  const md = lastPlayedMd(st, lid)
  if (kind === 'zamora') {
    const min = Math.max(1, Math.floor(md * 0.5))
    return ps.filter((p) => p.pos === 'PO' && p.stats.apps >= min).sort((a, b) => a.stats.ga / a.stats.apps - b.stats.ga / b.stats.apps).slice(0, n)
  }
  if (kind === 'rating') {
    const min = Math.max(1, Math.floor(md * 0.45))
    return ps.filter((p) => p.stats.rN >= min).sort((a, b) => avgRating(b) - avgRating(a)).slice(0, n)
  }
  if (kind === 'cards') return ps.filter((p) => p.stats.yel + p.stats.red > 0).sort((a, b) => b.stats.red * 3 + b.stats.yel - (a.stats.red * 3 + a.stats.yel)).slice(0, n)
  return []
}

// ───────────────────────── Fin de temporada ─────────────────────────
// Premios de la temporada (liga según el puesto y la categoría, copa y supercopa según la ronda, competiciones
// continentales y mundiales): al usuario se le pagan ya, directos al presupuesto de fichajes; a los clubes de la CPU,
// al empezar la temporada siguiente. Devuelve el detalle del usuario (para el resumen de la temporada).
export function payPrizes(st, moves = null) {
  const uc = userClub(st)
  if (!Array.isArray(moves)) moves = safeStep('ascensos para objetivos', () => computeMoves(st), null)
  const { totals, lines } = seasonPrizes(st, uc?.id, (id, row) => objectiveAchieved(st, id, moves, row.pos))
  for (const [id, v] of totals) if (id !== uc?.id) st.clubs[id].prize = v
  const total = totals.get(uc?.id) || 0
  if (!uc) return { total: 0, lines: [] }
  uc.prize = 0
  uc.transferBudget = (uc.transferBudget || 0) + total
  for (const l of lines.slice().reverse()) ledger(st, `Premio · ${l.name}: ${l.text}`, l.amount, 'prize', { budget: true })
  if (total > 0) {
    pushInbox(st, {
      from: 'Presidencia', kind: 'finance', subject: `Premios de la temporada: ${money(total)}`,
      body: `Por lo conseguido esta temporada cobramos ${money(total)}. Ya están en el presupuesto de fichajes, que ahora es de ${money(uc.transferBudget)}.\n\n${lines.map((l) => `· ${l.name} (${l.text}): ${money(l.amount)}`).join('\n')}`,
      link: { page: 'temporada' },
    })
  }
  return { total, lines }
}
// Partidas guardadas con la temporada ya terminada antes de que existieran estos premios: se cobran al cargarlas
export function ensureSeasonPrizes(st) {
  if (!st?.seasonOver || st.fast) return false
  const last = st.history?.[st.history.length - 1]
  if (!last || last.prizes || last.season !== seasonLabel(st.seasonYear)) return false
  last.prizes = payPrizes(st)
  return true
}
function seasonEnd(st) {
  if (st.seasonOver) return
  st.seasonOver = true
  if (st.fast) return
  // cada parte del cierre por separado: si una falla (una partida antigua con algún dato raro…), las demás se hacen igual y
  // siempre se puede pasar a la temporada siguiente
  st.pendingMoves = null
  const label = seasonLabel(st.seasonYear)
  st.honours = st.honours || {}
  // palmarés de todas las competiciones
  for (const id of st.compOrder) {
    const comp = st.comps[id]
    if (!comp || (comp.champion == null && !comp.groupChampions?.length)) continue
    safeStep(`palmarés ${id}`, () => {
      const top = compLeaders(st, id, 'goals', 1)[0]
      const h = st.honours[id] || (st.honours[id] = [])
      h.push({ season: label, champion: comp.champion, champions: comp.champions?.filter((x) => x != null), groupChampions: comp.groupChampions?.filter((x) => x != null), top: top ? { pid: top.p.id, name: top.p.name, club: top.p.club, n: top.g } : null })
    })
  }
  safeStep('premios individuales', () => seasonAwards(st, label))
  safeStep('resumen de la temporada', () => seasonSummary(st, label))
}
// Balón de Oro, Bota de Oro y Guante de Oro de la temporada que acaba
function seasonAwards(st, label) {
  // premios individuales: Balón de Oro, Bota de Oro y Guante de Oro (los títulos de selecciones suman en el Balón de Oro)
  const NT_BONUS = { WC: 20, EURO: 12, CA: 12, AFCON: 6, ASIAN: 6, GOLD: 6, UNL: 5 }
  const nationalChamps = {}
  for (const comp of Object.values(st.comps)) {
    if (comp.kind !== 'nt' || comp.champion == null) continue
    const flag = st.clubs[comp.champion]?.flag
    const b = NT_BONUS[comp.family] || 0
    if (flag && b) nationalChamps[flag] = Math.max(nationalChamps[flag] || 0, b)
  }
  const aw = computeAwards(st, { label, nationalChamps })
  st.awards = st.awards || []
  st.awards.push(aw)
  const clubName = (x) => st.clubs[x?.club]?.name || 'sin equipo'
  if (aw.bdo[0]) {
    const w = aw.bdo[0]
    pushNews(st, { kind: 'league', title: `¡${w.name} gana el Balón de Oro!`, body: `${w.name} (${clubName(w)}) se lleva el Balón de Oro ${label}${aw.bdo[1] ? `, por delante de ${aw.bdo[1].name}${aw.bdo[2] ? ` y ${aw.bdo[2].name}` : ''}` : ''}.${aw.bota ? ` Bota de Oro: ${aw.bota.name} (${aw.bota.goals} goles).` : ''}${aw.guante ? ` Guante de Oro: ${aw.guante.name}.` : ''}`, clubs: [w.club].filter(Boolean), pid: w.pid })
  }
  const mine = [['Balón de Oro', aw.bdo[0]], ['Bota de Oro', aw.bota], ['Guante de Oro', aw.guante]].filter(([, w]) => w && w.club === st.clubId)
  if (mine.length) pushInbox(st, { from: 'Presidencia', kind: 'board', subject: '¡Premio para un jugador nuestro!', body: mine.map(([k, w]) => `${w.name} gana el ${k} ${label}.`).join('\n'), link: { page: 'player', pid: mine[0][1].pid } })
}
// Partidas que se quedaron a medias al cerrar la temporada (con versiones anteriores, un fallo en el cierre dejaba la
// temporada terminada pero sin resumen, sin ascensos ni ofertas de trabajo): el cierre se completa al cargarlas
export function repairSeasonEnd(st) {
  if (!st?.seasonOver || st.fast) return false
  const label = seasonLabel(st.seasonYear)
  const last = st.history?.[st.history.length - 1]
  if (last?.season === label) return false
  // (los premios en dinero, si ya se habían cobrado, no se vuelven a cobrar)
  const paid = (st.inbox || []).some((m) => m.kind === 'finance' && /^Premios de la temporada/.test(m.subject || '') && m.date === st.date)
  safeStep('completar el cierre de la temporada', () => seasonSummary(st, label, { paid }))
  return true
}
// Resumen de tu temporada, premios en dinero, ascensos y descensos, ofertas de trabajo y noticias del cierre
function seasonSummary(st, label, { paid = false } = {}) {
  const c = userClub(st)
  const lc = st.comps[c.league]
  const table = safeStep('tabla final', () => clubTable(st, c.id), [])
  const row = table.find((r) => r.id === c.id) || { pos: table.length || 1, pts: 0 }
  const obj = safeStep('objetivo', () => objectiveInfo(st, c.id), () => ({ key: 'mid', target: 99, label: 'Temporada tranquila', short: 'Tranquila' }))
  const moves = safeStep('ascensos y descensos', () => computeMoves(st), null)
  const prizes = paid ? { total: 0, lines: [] } : safeStep('premios en dinero', () => payPrizes(st, moves), null)
  st.pendingMoves = moves // (si no se han podido calcular, se vuelve a intentar al empezar la temporada siguiente)
  st.pendingMovesVersion = 2 // los filiales se resuelven junto con los movimientos del primer equipo
  const myMove = (moves || []).find((m) => m.club === c.id)
  const effPos = safeStep('puesto del objetivo', () => objectivePos(st, c.id, row.pos, obj.key), row.pos)
  const met = objectiveAchieved(st, c.id, moves, row.pos)
  const top = safeStep('pichichi', () => compLeaders(st, c.league, 'goals', 1)[0], null)
  const zam = safeStep('zamora', () => leaders(st, 'zamora', 1)[0], null)
  const best = safeStep('mejor jugador', () => leaders(st, 'rating', 1)[0], null)
  const titles = st.compOrder.filter((id) => st.comps[id] && st.comps[id].kind !== 'po' && (st.comps[id].champion === c.id || (st.comps[id].champions || []).includes(c.id))).map((id) => st.comps[id].name)
  const summary = {
    season: label, league: c.league, champion: lc?.champion ?? table[0]?.id ?? null, pos: row.pos, pts: row.pts, objective: c.objective, objLabel: obj.label, met,
    pichichi: top ? { pid: top.p.id, name: top.p.name, club: top.p.club, n: top.g } : null,
    zamora: zam ? { pid: zam.id, name: zam.name, club: zam.club, ratio: zam.stats.ga / Math.max(1, zam.stats.apps) } : null,
    mvp: best ? { pid: best.id, name: best.name, club: best.club, r: safeStep('nota media', () => avgRating(best), 0) } : null,
    table: table.map((r) => ({ id: r.id, pts: r.pts, pos: r.pos })),
    record: { ...(st.record || {}) }, move: myMove ? myMove.kind : null, titles, club: c.id, prizes,
  }
  st.history = st.history || []
  st.history.push(summary)
  st.jobOffers = safeStep('ofertas de trabajo', () => makeJobOffers(st, summary), [])
  st.nextClub = null
  if (!lc || !moves) return
  safeStep('noticias del cierre', () => seasonEndNews(st, c, lc, moves, myMove, summary, row, obj, met, titles, effPos))
}
function seasonEndNews(st, c, lc, moves, myMove, summary, row, obj, met, titles, effPos) {
  const gIdx = isGroupLeague(st, c.league) ? groupIndexOf(st, lc, c.id) : -1
  const grp = gIdx >= 0 ? lc.stages.find((s) => s.type === 'rr').groups[gIdx] : null
  if (grp) {
    // categorías por grupos: la noticia se centra en el grupo del usuario (en Tercera Federación suben/bajan 27 clubes)
    const inG = (m) => grp.teams.includes(m.club)
    const upOut = moves.filter((m) => m.from === c.league && m.kind === 'up' && inG(m)).map((m) => st.clubs[m.club].name)
    const downOut = moves.filter((m) => m.from === c.league && m.kind === 'down' && inG(m)).map((m) => st.clubs[m.club].name)
    pushNews(st, { kind: 'league', title: `Fin de temporada en ${lc.name} · ${grp.name}`, body: `${st.clubs[summary.champion]?.name || '—'} es el campeón del ${grp.name}.${upOut.length ? ` Ascienden: ${upOut.join(', ')}.` : ''}${downOut.length ? ` Descienden: ${downOut.join(', ')}.` : ''}`, clubs: [summary.champion], comp: c.league })
  } else {
    const down = moves.filter((m) => m.from === c.league && m.kind === 'down').map((m) => st.clubs[m.club].name)
    const up = moves.filter((m) => m.to === c.league && m.kind === 'up').map((m) => st.clubs[m.club].name)
    pushNews(st, { kind: 'league', title: `Fin de temporada en ${lc.name}`, body: `${st.clubs[summary.champion]?.name || '—'} es el campeón.${down.length ? ` Descienden: ${down.join(', ')}.` : ''}${up.length ? ` Ascienden: ${up.join(', ')}.` : ''}`, clubs: [summary.champion], comp: c.league })
  }
  const forced = moves.filter((m) => m.reserveOf && st.clubs[m.club]?.country === c.country)
  if (forced.length) {
    const line = (m) => m.to ? `${st.clubs[m.club].name} baja a ${LEAGUE_BY_ID[m.to]?.name}` : `${st.clubs[m.club].name} se queda sin liga (no hay una categoría inferior en el juego)`
    pushNews(st, { kind: 'league', title: forced.length === 1 ? `Un filial baja por su primer equipo` : `${forced.length} filiales bajan por su primer equipo`, body: `Un filial no puede jugar en la misma categoría que su primer equipo. ${forced.map((m) => `${line(m)}: el ${st.clubs[m.reserveOf]?.name} jugará en ${LEAGUE_BY_ID[(moves.find((x) => x.club === m.reserveOf)?.to) || st.clubs[m.reserveOf]?.league]?.name}.`).join(' ')}`, clubs: forced.map((m) => m.club).slice(0, 6) })
  }
  if (myMove?.reserveOf) pushInbox(st, { from: 'Dirección deportiva', kind: 'board', subject: 'Bajamos por el primer equipo', body: `El ${st.clubs[myMove.reserveOf]?.name} jugará en nuestra categoría y un filial no puede coincidir con su primer equipo: la próxima temporada jugaremos en ${LEAGUE_BY_ID[myMove.to]?.name || 'una categoría inferior'}.`, link: { page: 'temporada' } })
  const relegated = myMove?.kind === 'down'
  const promoted = myMove?.kind === 'up'
  pushInbox(st, {
    from: 'Presidencia', kind: 'board', subject: met ? 'Objetivo cumplido' : 'Valoración de la temporada',
    body: (met ? `Enhorabuena. Terminamos ${row.pos}.º con ${row.pts} puntos y cumplimos el objetivo (${obj.label.toLowerCase()}). La directiva está muy satisfecha con tu trabajo.` : `Hemos terminado ${row.pos}.º con ${row.pts} puntos. El objetivo era ${obj.label.toLowerCase()}. ${effPos - obj.target > 4 ? 'La temporada ha sido decepcionante.' : 'Nos hemos quedado cerca; esperamos más la próxima temporada.'}`)
      + (promoted ? `\n\n¡Ascenso a ${LEAGUE_BY_ID[myMove.to].name}! La próxima temporada competiremos en la categoría superior.` : '')
      + (relegated ? `\n\nEl descenso a ${LEAGUE_BY_ID[myMove.to].name} es un golpe durísimo.` : '')
      + (titles.length ? `\n\nTítulos conquistados: ${titles.join(', ')}.` : ''),
  })
  if (relegated) pushInbox(st, { from: 'Presidencia', kind: 'board', subject: 'A por el ascenso', body: `Toca levantarse: el objetivo es volver a ${lc.name} cuanto antes.` })
}

// Versión de los nombres de Tercera Federación (futbolme). 2 = «Nombre Apellido» y el primer apellido en el campo;
// 3 = el primer apellido se reconoce con las frecuencias del INE (antes, en algunos salía el segundo).
export const NAMES_V = 3
// Partidas guardadas con nombres anteriores («Daniel Pedrosa Loureiro», apodos en el campo…): se toman los de la base.
// Solo jugadores que vienen de futbolme (los nombres no cambian durante la partida, así que es seguro).
export function refreshBaseNames(st) {
  if ((st.namesV || 0) >= NAMES_V || basePlayersReleased()) return 0 // sin la base cargada: se hará la próxima vez que se abra
  let n = 0
  for (const p of Object.values(st.players)) {
    const b = baseInfoOf(p.id)
    if (!b || CLUB_BASE[b.club]?.src !== 'futbolme') continue
    if (p.name !== b.name || p.short !== b.short) { p.name = b.name; p.short = b.short; n++ }
  }
  // también en los resúmenes de temporadas pasadas (pichichi, zamora, mejor jugador) y el palmarés
  const fix = (o) => { if (o?.pid != null && st.players[o.pid]) o.name = st.players[o.pid].name }
  for (const h of st.history || []) { fix(h.pichichi); fix(h.zamora); fix(h.mvp) }
  for (const list of Object.values(st.honours || {})) for (const h of list) fix(h.top)
  st.namesV = NAMES_V
  return n
}

// Partidas empezadas antes de que hubiera agentes libres: se añaden los reales (solo en la primera temporada, que es
// cuando estaban sin equipo; más adelante la bolsa se llena sola con los que acaban contrato y los descartes).
export function addFreeAgents(st) {
  if ((st.faV || 0) >= FREE_AGENTS_V) return 0
  let n = 0
  if ((st.seasonYear || 2026) <= 2026) {
    for (const p of baseFreeAgents()) {
      if (st.players[p.id]) continue
      addPlayer(st, makePlayer(p, st.date, 1))
      n++
    }
  }
  st.faV = FREE_AGENTS_V
  return n
}

// ───────────────────────── Ofertas de trabajo (fin de temporada) ─────────────────────────
// Ofertas de trabajo: te ofrecen banquillos de clubes de un nivel parecido al tuyo; si cumples el objetivo,
// asciendes o ganas títulos, de clubes mejores (y si desciendes, peores). Unas cinco ofertas variadas: de tu país, de
// otras ligas de tu continente y alguna de más lejos.
function makeJobOffers(st, summary) {
  const me = userClub(st)
  const myR = ratingValue(st, me.id)
  const contTitle = Object.values(st.comps).some((x) => x.kind === 'cont' && x.champion === me.id)
  let up = 1.5, down = 5
  if (summary.met) up += 1.5
  if (summary.move === 'up') up += 2
  if (summary.move === 'down') { up = -1; down = 7 }
  up += Math.min(5, (summary.titles?.length || 0) * 2) + (contTitle ? 3 : 0)
  const pool = Object.values(st.clubs)
    .filter((c) => c.league && !c.nt && !isReserveClub(c) && c.id !== me.id && (LEAGUE_BY_ID[c.league]?.tier || 9) <= 4)
    .map((c) => ({ c, r: ratingValue(st, c.id) }))
    .filter((x) => x.r >= myR - down && x.r <= myR + up)
  const pickFrom = (list, n, used) => {
    const out = []
    const arr = list.filter((x) => !used.has(x.c.id))
    for (let k = 0; k < n && arr.length; k++) {
      // más probable cuanto más cerca de lo mejor que te pueden ofrecer
      const x = weightedPick(arr, (y) => Math.max(0.2, 1 + (y.r - myR) * 0.25))
      arr.splice(arr.indexOf(x), 1)
      used.add(x.c.id); out.push(x.c.id)
    }
    return out
  }
  const used = new Set()
  const offers = [
    ...pickFrom(pool.filter((x) => x.c.country === me.country), 2, used),
    ...pickFrom(pool.filter((x) => x.c.country !== me.country && x.c.conf === me.conf), 2, used),
    ...pickFrom(pool.filter((x) => x.c.conf !== me.conf), 1, used),
  ]
  if (offers.length < 4) offers.push(...pickFrom(pool, 4 - offers.length, used))
  if (offers.length) pushInbox(st, { from: 'Tu agente', kind: 'board', subject: `${offers.length} ofertas para entrenar la próxima temporada`, body: `Varios clubes quieren contar contigo: ${offers.map((id) => st.clubs[id].name).join(', ')}. Puedes aceptar una o seguir en el ${me.name} desde la pantalla de la temporada antes de empezar la siguiente.`, link: { page: 'temporada' } })
  return offers
}
// Club para la próxima temporada: una de las ofertas o cualquier club del juego (el que quieras, de cualquier país y
// categoría, también un filial), menos los que se quedan sin liga
export function canCoach(st, clubId) {
  const c = st.clubs[clubId]
  if (!c || c.nt || c.guest || !c.league || c.id === st.clubId) return false
  const mv = (st.pendingMoves || []).find((m) => m.club === c.id)
  return !(mv && mv.to == null)
}
export function chooseNextClub(st, clubId) {
  if (clubId != null && !canCoach(st, clubId)) return false
  st.nextClub = clubId ?? null
  return true
}
// Cambio de club entre temporadas: el antiguo pasa a la IA y el nuevo es el tuyo (con su cantera, sus cuentas y su once)
function switchUserClub(st, newId) {
  const old = userClub(st)
  const nc = st.clubs[newId]
  if (!nc || nc.id === old.id) return
  old.lineup = null
  st.clubId = nc.id
  nc.ledger = []; nc.balance = 0; nc.fin = {}
  nc.lineup = autoLineup(st, nc.id, nc.formation)
  for (const p of squadOf(st, nc.id)) p.scouted = true
  st.shortlist = (st.shortlist || []).filter((pid) => st.players[pid] && st.players[pid].club !== nc.id)
  st.talks = {}
  st.offersIn = []
  st.careerClubs = st.careerClubs || [old.id]
  st.careerClubs.push(nc.id)
  pushInbox(st, { from: 'Presidencia', kind: 'board', subject: `Bienvenido al ${nc.name}`, body: `Es oficial: eres el nuevo entrenador del ${nc.name} (${LEAGUE_BY_ID[nc.league]?.name || ''}). El ${old.name} ya tiene sustituto. ¡Mucha suerte en esta nueva etapa!` })
  pushNews(st, { kind: 'board', title: `${st.manager?.name || 'El míster'} ficha por el ${nc.name}`, body: `Deja el ${old.name} tras ${st.history.filter((h) => (h.club ?? old.id) === old.id).length} temporada(s) y firma por el ${nc.name}.`, clubs: [old.id, nc.id] })
}

// ───────────────────────── Instalaciones y cantera ─────────────────────────
export function upgradeUserFacility(st, key) {
  return upgradeFacility(st, st.clubId, key, { ledger: (s2, concept, amount, kind) => ledger(s2, concept, amount, kind, { budget: true }) })
}
// Cantera del usuario: cada temporada llega una hornada nueva de canteranos (de 15 a 17
// años) y los que no subiste se marchan. Subir a uno al primer equipo cuesta dinero: más cuanto mejor es. La mayoría son
// del país del club, pero alguno viene de fuera. Partidas antiguas o cambio de club: la cantera se crea al momento.
export function ensureAcademy(st, reuse = null) {
  const c = userClub(st)
  if (!c) return null
  if (!st.academy || st.academy.club !== c.id) st.academy = { club: c.id, season: null, list: [] }
  if (st.academy.season === st.seasonYear) return st.academy
  // temporada nueva: se van los que no subiste y llegan los nuevos
  const gone = st.academy.season != null ? st.academy.list.map((p) => p.name) : []
  st.academy.list = []
  st.academy.season = st.seasonYear
  st.academy.q = ACADEMY_Q
  const pools = reuse?.pools || namePools(st)
  const ctx = reuse?.ctx || youthContext(st, pools)
  st.youthSeq = st.youthSeq || 0
  const n = academyIntake(facOf(st, c.id).youth)
  const counts = {}
  for (const p of squadOf(st, c.id)) counts[p.pos] = (counts[p.pos] || 0) + 1
  // muy de vez en cuando llega un «wonderkid», también a la cantera de un equipo flojo
  const wkAt = n && rand() < WK_ACADEMY(facOf(st, c.id).youth) ? randInt(0, n - 1) : -1
  let wk = null
  for (let i = 0; i < n; i++) {
    const need = POS_NEED.map(([pos, k]) => [pos, k - (counts[pos] || 0) + rand() * 2.5]).sort((a, b) => b[1] - a[1])[0][0]
    counts[need] = (counts[need] || 0) + 1
    st.youthSeq++
    const yp = makeYouth(st, c, need, pools, st.youthSeq, { academy: true, ctx, wonder: i === wkAt })
    yp.club = 0; yp.academy = true; yp.scouted = true
    if (i === wkAt) wk = yp
    st.academy.list.push(yp)
  }
  st.academy.list.sort((a, b) => b.pot[1] - a.pot[1] || b.ovr - a.ovr)
  if (st.academy.list.length > 14) st.academy.list.length = 14
  const abroad = st.academy.list.filter((p) => p.nat !== (COUNTRIES[c.country]?.name || p.nat)).length
  // solo se avisa si de verdad destaca (en las grandes canteras ya llegan chavales de ese nivel)
  if (wk && (wk.pot[1] < 85 || st.academy.list[0] !== wk)) wk = null
  if (n) {
    pushInbox(st, {
      from: 'Cantera', kind: 'scout', subject: `${n} canteranos nuevos${wk ? ' · ¡hay una joya!' : ''}`,
      body: `Llegan ${n} chavales a la cantera (cantera de ${facOf(st, c.id).youth} ${facOf(st, c.id).youth === 1 ? 'estrella' : 'estrellas'})${abroad ? `; ${abroad === 1 ? 'uno viene' : `${abroad} vienen`} de fuera` : ''}.${wk ? ` ¡Ojo a ${wk.name} (${wk.age} años, ${wk.pos})! Es una joya de las que salen muy pocas veces: potencial ${wk.pot[0]}-${wk.pot[1]}.` : ''} Puedes verlos y subirlos al primer equipo en «Instalaciones»: cuanto mejor es el canterano, más cuesta subirlo. Los que no subas esta temporada se marcharán cuando empiece la siguiente.${gone.length ? `\n\nSe marchan los que no subiste la temporada pasada: ${gone.join(', ')}.` : ''}`,
      link: { page: 'instalaciones' },
    })
  }
  return st.academy
}
// Partidas de antes: la hornada de este año se hizo con la fórmula vieja (en un club modesto, aunque tuviera 8 estrellas,
// llegaban chavales de 35 de media y 45-65 de potencial). Se vuelve a calcular la calidad de cada canterano con la de ahora
// y se queda con lo mejor de las dos (nadie empeora); el nombre, la edad y la demarcación no cambian. Una sola vez.
export function upgradeAcademy(st) {
  const ac = st?.academy
  const c = userClub(st)
  if (!ac || !c || ac.club !== c.id || ac.q === ACADEMY_Q) return 0
  const base = Math.round(ratingValue(st, c.id))
  const stars = facOf(st, c.id).youth
  let n = 0
  for (const p of ac.list || []) {
    const r = rollAcademy({ base, stars, age: p.age, rng: seeded((Number(String(p.id).replace(/\D/g, '')) || 7) * 31 + st.seasonYear) })
    const hi = Math.max(p.pot?.[1] ?? p.ovr, r.hi)
    const ovr = Math.min(hi, Math.max(p.ovr, r.ovr))
    if (hi === p.pot?.[1] && ovr === p.ovr) continue
    const d = ovr - p.ovr
    if (d && p.attrs) for (const k of Object.keys(p.attrs)) p.attrs[k] = clamp(Math.round(p.attrs[k] + d), 20, 95)
    p.ovr = ovr
    p.prevOvr = ovr
    p.pot = [Math.max(ovr, hi - 6), hi]
    p.value = marketValue(p)
    n++
  }
  ac.list.sort((a, b) => b.pot[1] - a.pot[1] || b.ovr - a.ovr)
  ac.q = ACADEMY_Q
  return n
}
export const ACADEMY_MAX_SQUAD = 32
// Precio por subir a un canterano: según su media y, sobre todo, su potencial (de unos miles de euros a varios
// millones para una joya). En los clubes modestos nunca pasa de la mitad de su presupuesto habitual (el de su
// categoría si ha subido), para que una joya de la cantera siempre se pueda pagar. Sale del presupuesto de fichajes.
export function academyFee(p, st = null, club = null) {
  const pm = ((p.pot?.[0] ?? p.ovr) + (p.pot?.[1] ?? p.ovr)) / 2
  const q = 0.35 * p.ovr + 0.65 * pm
  const abs = Math.exp((q - 68) * 0.2) * 3e5
  const c = club || (st ? userClub(st) : null)
  const cap = c ? 0.5 * Math.max(CLUB_BY_ID[c.id]?.budget || 0, c.league ? leagueScale(c.league) : 0, 2e4) : Infinity
  const v = Math.max(1e3, 1 / (1 / abs + 1 / cap))
  return v >= 1e5 ? roundMoney(v) : Math.round(v / 1e3) * 1e3
}
// Subir a un canterano al primer equipo (auto: cuando a la plantilla le faltan jugadores al empezar la temporada; sin coste)
export function promoteProspect(st, id, { auto = false } = {}) {
  const ac = st.academy
  const k = ac?.list.findIndex((p) => p.id === id) ?? -1
  if (k < 0) return { ok: false, text: 'Ese canterano ya no está en la cantera.' }
  const c = userClub(st)
  if (squadSize(st, c.id) >= ACADEMY_MAX_SQUAD) return { ok: false, text: `La plantilla ya tiene ${ACADEMY_MAX_SQUAD} jugadores.` }
  const fee = auto ? 0 : academyFee(ac.list[k], st)
  if (fee > (c.transferBudget || 0)) return { ok: false, text: `No hay presupuesto suficiente: subirlo cuesta ${money(fee)} y tienes ${money(Math.max(0, c.transferBudget || 0))}.` }
  const p = ac.list.splice(k, 1)[0]
  if (fee) {
    c.transferBudget -= fee
    ledger(st, `Cantera: sube ${p.name}`, -fee, 'youth', { budget: true })
  }
  delete p.academy
  p.club = c.id
  p.joined = st.date
  p.contract = st.seasonYear + 4
  p.clause = clauseFor(p, c.rep)
  const used = new Set(squadOf(st, c.id).map((x) => x.num))
  let n = p.pos === 'PO' ? 25 : 26
  while (used.has(n)) n++
  p.num = n
  addPlayer(st, p)
  pushInbox(st, { from: 'Cantera', kind: 'scout', subject: `${p.name} sube al primer equipo`, body: `${p.name} (${p.age} años, ${p.pos}) ${auto ? 'sube de la cantera para completar la plantilla' : `sube de la cantera al primer equipo por ${money(fee)}`}. Media ${p.ovr}, potencial ${p.pot[0]}-${p.pot[1]}. Lucirá el dorsal ${p.num}.`, link: { page: 'player', pid: p.id } })
  return { ok: true, pid: p.id, fee }
}
// Cambio de temporada: los canteranos cumplen años y progresan (con el entrenamiento). Si a la plantilla le faltan
// jugadores, suben los mejores; los demás se marchan cuando llega la hornada nueva (ensureAcademy).
function ageAcademy(st) {
  const ac = st.academy
  if (!ac || ac.club !== st.clubId) return
  for (const p of ac.list) {
    p.age = ageAt(p.birth, st.date)
    const g = Math.round(Math.max(0, p.pot[1] - p.ovr) * 0.22 * trainSeason(st, st.clubId) + rand() * 1.5)
    p.ovr = clamp(p.ovr + g, 35, p.pot[1])
    p.value = marketValue(p)
  }
}

// Pool de nombres por nacionalidad (para las nuevas promesas de cantera)
function namePools(st) {
  const pools = {}
  for (const p of Object.values(st.players)) {
    const parts = p.name.split(' ')
    if (parts.length !== 2) continue // solo «Nombre Apellido», para que las promesas tengan un único apellido
    const e = pools[p.nat] || (pools[p.nat] = { first: [], last: [], flag: p.flag })
    if (e.first.length < 300) e.first.push(parts[0])
    if (e.last.length < 300) e.last.push(parts.slice(1).join(' '))
  }
  return pools
}
const POS_NEED = [['PO', 3], ['CT', 4], ['LD', 2], ['LI', 2], ['MCD', 2], ['MC', 3], ['MP', 1], ['ED', 2], ['EI', 2], ['DC', 3]]

// Contexto para generar jugadores: talento de cada país (cuántos jugadores de 80 o más tiene), nacionalidades
// extranjeras habituales en cada liga y nombres ya usados (para no repetir nombre completo)
function youthContext(st, pools) {
  const n80 = new Map()
  const foreign = new Map()
  const tot = new Map(), ext = new Map()
  const used = new Set()
  for (const p of allPlayers(st)) {
    used.add(p.name)
    if (p.ovr >= 80) n80.set(p.nat, (n80.get(p.nat) || 0) + 1)
    const c = p.club && st.clubs[p.club]
    if (!c || !c.league) continue
    tot.set(c.league, (tot.get(c.league) || 0) + 1)
    if (!p.nat || p.nat === COUNTRIES[c.country]?.name) continue
    ext.set(c.league, (ext.get(c.league) || 0) + 1)
    if (pools[p.nat]?.first.length >= 12 && pools[p.nat]?.last.length >= 12) {
      let a = foreign.get(c.league)
      if (!a) foreign.set(c.league, (a = []))
      if (a.length < 400) a.push(p.nat)
    }
  }
  // probabilidad de que una promesa venga de fuera: más en las ligas con muchos extranjeros (Premier, Serie A…),
  // poca en las categorías modestas; la mayoría siempre son del país del club
  const abroad = (lid) => clamp(0.03 + 0.4 * (ext.get(lid) || 0) / Math.max(1, tot.get(lid) || 0), 0.05, 0.3)
  return { talent: (nat) => 0.5 + Math.min(1.7, (n80.get(nat) || 0) / 40), foreign, used, abroad }
}
const LEFTY = new Set(['LI', 'EI', 'MI'])
const HEIGHT = { PO: [183, 199], CT: [179, 196], DC: [175, 195] }
// Jugador inventado: canterano de la cantera del usuario (academy) o nuevo talento de cualquier club del mundo.
// Nombre al azar con nombres y apellidos reales de su nacionalidad (sin repetir nombre completo), calidad según el
// nivel del club y las estrellas de su cantera, y de vez en cuando una joya (más en los países con más talento)
// «Wonderkids» (muy pocas veces): un chaval de 15-17 años con media de unos 50 y potencial
// de figura (85-93). En el resto del mundo salen sobre todo en los equipos flojos (media del club por debajo de
// WK_CLUB_MAX; en los grandes ya salen promesas de ese nivel): unos pocos cada verano en todo el mundo. En tu cantera
// lo decide ensureAcademy (WK_ACADEMY), también en un club modesto.
export const WK_CLUB_MAX = 62
const WK_WORLD = 0.0016
const WK_ACADEMY = (stars) => 0.05 + 0.005 * stars
function makeYouth(st, club, pos, pools, seq, { academy = false, ctx = null, wonder = false } = {}) {
  ctx = ctx || youthContext(st, pools)
  const home = COUNTRIES[club.country]?.name || 'España'
  let nat = home
  const fl = ctx.foreign.get(club.league)
  // alguno llega de fuera (de las nacionalidades que más abundan en su liga); en el Athletic de la IA, todos españoles
  // (si lo llevas tú, es un club como los demás: fichas a quien quieras y tu cantera es como la de cualquiera)
  if (!(NATIONAL_ONLY[club.id] && club.id !== st.clubId) && fl?.length && rand() < (ctx.abroad ? ctx.abroad(club.league) : 0.12)) nat = pick(fl)
  const okPool = (x) => x && x.first.length >= 12 && x.last.length >= 12
  let pool = pools[nat]
  let flag = pool?.flag || COUNTRIES[club.country]?.flag
  if (!okPool(pool)) {
    // país con pocos jugadores en la base de datos: nombres de la nacionalidad extranjera más habitual en su liga
    const alt = fl?.length ? fl[0] : 'España'
    pool = okPool(pools[nat]) ? pools[nat] : okPool(pools[alt]) ? pools[alt] : pools['España']
    flag = COUNTRIES[club.country]?.flag || pool.flag
  }
  let name = ''
  for (let i = 0; i < 8; i++) { name = `${pick(pool.first)} ${pick(pool.last)}`; if (!ctx.used.has(name)) break }
  ctx.used.add(name)
  const last = name.slice(name.indexOf(' ') + 1)
  const base = Math.round(ratingValue(st, club.id))
  // cantera: con más estrellas, mejores y con más potencial (y alguna promesa de nivel mundial)
  const stars = facOf(st, club.id).youth
  const tal = ctx.talent(nat)
  let age, ovr, hi
  if (academy) {
    // tu cantera: mandan las estrellas (iguales para todos los clubes) y algo el nivel del club (academy.js)
    age = randInt(15, 17)
    ;({ ovr, hi } = rollAcademy({ base, stars, age, tal }))
  } else {
    // nuevos talentos del mundo: los más jóvenes llegan más verdes y con más margen; las grandes canteras sacan
    // mejores jugadores, pero las joyas (y alguna figura generacional) pueden salir en cualquier club
    age = randInt(16, 19)
    const young = 19 - age
    ovr = clamp(base - randInt(14, 26) + Math.round((stars - 5) * 0.8) - Math.round(young * 1.5), 35, 78)
    hi = clamp(ovr + randInt(5, 17) + Math.round((stars - 5) * 0.8) + Math.round(young * 1.5), ovr, 89)
    if (rand() < 0.0015 * stars * Math.sqrt(tal)) hi = clamp(hi + randInt(5, 10), ovr, 93)
    if (rand() < 0.0026 * tal) { hi = Math.max(hi, randInt(78, 88)); ovr = Math.min(Math.max(ovr, randInt(48, 58)), hi) }
    if (rand() < 0.0004 * tal) { hi = randInt(90, 95); ovr = Math.min(Math.max(ovr, randInt(56, 66)), hi) }
  }
  if (wonder || (!academy && base < WK_CLUB_MAX && rand() < WK_WORLD * Math.sqrt(tal))) {
    age = academy ? randInt(15, 16) : randInt(16, 17)
    ovr = Math.max(ovr, randInt(47, 55))
    hi = Math.max(hi, randInt(85, 93))
  }
  const Y = st.seasonYear
  const cm = Number(st.date.slice(5, 7)), cd = Number(st.date.slice(8, 10))
  const mo = randInt(1, 12), dd = randInt(1, 28)
  const birth = `${Number(st.date.slice(0, 4)) - age - (mo > cm || (mo === cm && dd > cd) ? 1 : 0)}-${String(mo).padStart(2, '0')}-${String(dd).padStart(2, '0')}`
  const id = 90000000 + seq
  // el sueldo se calcula como siempre; el valor de mercado, con value.js (edad y potencial), al final
  const wage = roundMoney(Math.max(2e4, Math.exp((ovr - 68) * 0.235) * 1e6 * 2.2 * 0.08))
  const g = POS_GROUP[pos]
  const attr = (b) => clamp(Math.round(ovr + b + randInt(-6, 6)), 20, 95)
  const [h0, h1] = HEIGHT[pos] || [166, 189]
  const out = {
    id, name, short: last, pos, nat, flag, birth, num: 0, height: randInt(h0, h1),
    foot: rand() < (LEFTY.has(pos) ? 0.6 : 0.22) ? 'Izquierdo' : 'Derecho', value: 0, wage, contract: Y + 3, ovr, pot: [Math.max(ovr, hi - 6), hi], club: club.id,
    attrs: { ATA: attr(g === 'FW' ? 6 : g === 'DF' ? -14 : 0), TEC: attr(g === 'MF' ? 4 : 0), TAC: attr(0), DEF: attr(g === 'DF' ? 8 : g === 'FW' ? -18 : -4), CRE: attr(g === 'MF' ? 6 : -2) },
    age: ageAt(birth, st.date), fitness: 100, morale: 75, injury: null, susp: 0, yAcc: 0, stats: blankStats(), clause: 0, scouted: club.id === st.clubId, joined: null, prevOvr: ovr, ...(academy ? { youth: true } : { gen: Y }),
  }
  out.value = marketValue(out)
  return out
}
// Contexto de nombres y talento reutilizado durante el mes para no recorrer 100.000 jugadores por cada joya.
const EVENT_YOUTH = new WeakMap()
function eventGem(st, c) {
  if (c.id !== st.clubId && squadSize(st, c.id) >= 30) return null
  const key = `${st.seasonYear}-${st.date.slice(0, 7)}`
  let cache = EVENT_YOUTH.get(st.players)
  if (!cache || cache.key !== key) {
    const pools = namePools(st)
    cache = { key, pools, ctx: youthContext(st, pools) }
    EVENT_YOUTH.set(st.players, cache)
  }
  if (c.id === st.clubId) ensureAcademy(st, cache)
  st.youthSeq = st.youthSeq || 0
  do { st.youthSeq++ } while (st.players[90000000 + st.youthSeq] || st.academy?.list?.some(p => p.id === 90000000 + st.youthSeq))
  const p = makeYouth(st, c, posNeed(squadOf(st, c.id), true), cache.pools, st.youthSeq, { academy: c.id === st.clubId, ctx: cache.ctx, wonder: true })
  const before = p.ovr
  p.ovr = Math.min(78, Math.max(p.ovr, 60, Math.min(72, Math.round(ratingValue(st, c.id)) - 4)))
  p.pot = [Math.max(p.ovr, p.pot[0]), Math.max(85, p.ovr, p.pot[1])]
  for (const k of Object.keys(p.attrs)) p.attrs[k] = clamp(p.attrs[k] + p.ovr - before, 20, 95)
  p.value = marketValue(p)
  if (c.id === st.clubId) { p.club = 0; p.academy = true; p.scouted = true; st.academy.list.push(p) }
  else { p.num = freeNumber(st, c.id, p.pos); p.joined = st.date; p.clause = clauseFor(p, c.rep); addPlayer(st, p); invalidateRating(st, c.id) }
  return p
}
export const RANDOM_EVENT_HOOKS = {
  squad: squadOf, markActive, scale: leagueScale, round: roundMoney, money,
  makeGem: eventGem,
  updatePlayer: (st, p, delta) => { for (const k of Object.keys(p.attrs || {})) p.attrs[k] = clamp(p.attrs[k] + delta, 20, 99); p.value = marketValue(p); invalidateRating(st, p.club) },
  finance: (st, c, amount, title) => { if (c.id === st.clubId) ledger(st, `Suceso · ${title}`, amount, 'other', { budget: true }) },
  notify: (st, c, e) => {
    const text = `${e.body}\n\nSuceso ficticio generado durante la partida.`
    if (c.id === st.clubId) {
      st.pendingClubEvents = [...(st.pendingClubEvents || []), { ...e, clubId: c.id }]
      pushInbox(st, { from: 'Actualidad del club', kind: 'board', subject: e.title, body: text, randomEvent: true, season: st.seasonYear, link: e.kind === 'gem' ? { page: 'instalaciones' } : e.pid ? { page: 'player', pid: e.pid } : { page: 'instalaciones' } })
    }
    else if (c.country === st.clubs[st.clubId]?.country && chance(0.12)) pushNews(st, { kind: 'board', title: `${c.name}: ${e.title}`, body: text, randomEvent: true, season: st.seasonYear, clubs: [c.id], ...(e.pid ? { pid: e.pid } : {}) })
  },
}

// Demarcación que más falta en una plantilla (con algo de azar para las promesas del año)
function posNeed(sq, random = false) {
  const counts = {}
  for (const p of sq) counts[p.pos] = (counts[p.pos] || 0) + 1
  return POS_NEED.map(([pos, n]) => [pos, n - (counts[pos] || 0) + (random ? rand() * 2.5 : 0)]).sort((a, b) => b[1] - a[1])[0][0]
}
// Dorsal libre para un jugador nuevo (los porteros, el 13 o el 25; los demás, a partir del 26)
function freeNumber(st, clubId, pos) {
  const used = new Set(squadOf(st, clubId).map((x) => x.num))
  const order = pos === 'PO' ? [13, 25, 31, 1, 30, 35, 40] : []
  for (let n = 26; n <= 50; n++) order.push(n)
  for (let n = 12; n <= 25; n++) order.push(n)
  for (let n = 2; n <= 11; n++) order.push(n)
  for (const n of order) if (!used.has(n)) return n
  return 99
}
// Retiradas: desde los 33 la probabilidad sube cada año (las figuras aguantan algo más); los que llevan tiempo sin
// equipo cuelgan antes las botas o dejan el fútbol profesional
const RETIRE_AT = { 33: 0.06, 34: 0.15, 35: 0.28, 36: 0.45, 37: 0.6, 38: 0.75 }
function retireChance(p, wasFree) {
  let r = p.age >= 39 ? 1 : RETIRE_AT[p.age] || 0
  if (p.ovr >= 82) r *= p.age >= 39 ? 0.6 : 0.55
  else if (p.ovr >= 76) r *= 0.8
  if (wasFree) r = Math.max(r, p.age >= 30 ? 0.7 : 0.45)
  return r
}
// Noticia con las promesas más destacadas del verano
function newTalentNews(st, born) {
  if (!born.length) return
  const top = born.filter((p) => p.club !== st.clubId).sort((a, b) => b.pot[1] - a.pot[1] || b.ovr - a.ovr).slice(0, 5)
  if (!top.length) return
  // los «wonderkids» de los equipos modestos (salen muy pocas veces): se nombran aparte si no están entre los cinco
  const named = new Set(top.map((p) => p.id))
  const gems = born.filter((p) => p.club && p.club !== st.clubId && !named.has(p.id) && p.pot[1] >= 85 && p.age <= 17 && ratingValue(st, p.club) < WK_CLUB_MAX).slice(0, 3)
  const who = (p) => `${p.name} (${p.age} años, ${st.clubs[p.club]?.name})`
  pushNews(st, {
    kind: 'youth', title: `${born.length.toLocaleString('es-ES')} nuevos talentos llegan al fútbol mundial`,
    body: `Las canteras de todo el mundo presentan a sus nuevas promesas. Los ojeadores destacan a ${top.map(who).join(', ')}.${gems.length ? ` Y en equipos modestos se habla de ${gems.length === 1 ? 'una joya' : 'algunas joyas'}: ${gems.map(who).join(', ')}.` : ''}`,
    clubs: top.slice(0, 2).map((p) => p.club), pid: top[0].id,
  })
}
// Descensos: las figuras del equipo que baja tienen muchas papeletas para irse este verano a un club de más
// categoría (cuanto mejor y más joven, más probable). Se decide al empezar la temporada y se ejecuta en el mercado
// de verano; los de tu club reciben muchas más ofertas
export function relegationExodus(st, moves) {
  const y = st.seasonYear + 1
  const list = []
  const avg = new Map()
  let byL = null
  const leagueAvg = (lid) => {
    if (avg.has(lid)) return avg.get(lid)
    if (!byL) { byL = new Map(); for (const c of Object.values(st.clubs)) if (c.league) { if (!byL.has(c.league)) byL.set(c.league, []); byL.get(c.league).push(c) } }
    const cs = byL.get(lid) || []
    const v = cs.reduce((a, c) => a + ratingValue(st, c.id), 0) / Math.max(1, cs.length)
    avg.set(lid, v)
    return v
  }
  const from = `${y}-07-01`
  for (const m of moves) {
    const A = LEAGUE_BY_ID[m.from], B = LEAGUE_BY_ID[m.to]
    if (!A || !B || B.tier <= A.tier) continue
    const c = st.clubs[m.club]
    if (!c || c.guest || isReserveClub(c) || rand() >= 0.65) continue
    const lvl = leagueAvg(m.to)
    let selected = 0
    // Como máximo cinco figuras elegidas por descenso; nunca más que las que permitan conservar 18 jugadores.
    const squad = squadOf(st, c.id).slice().sort((a, b) => b.ovr - a.ovr)
    const limit = Math.min(5, Math.max(0, squad.length - 18))
    squad.slice(0, 8).forEach((p, rank) => {
      if (selected >= limit) return
      const gap = p.ovr - lvl
      if (gap < 2) return
      const pr = Math.min(0.88, [0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.25, 0.2][rank] * (p.age >= 32 ? 0.45 : p.age >= 30 ? 0.75 : 1) * (gap >= 6 ? 1.1 : gap >= 3 ? 1 : 0.75))
      if (rand() >= pr) return
      selected++
      if (c.id === st.clubId) { list.push({ pid: p.id, from: c.id, user: 1, p: Math.round(pr * 100) / 100 }); return }
      // casi todos se marchan en las primeras semanas del verano
      list.push({ pid: p.id, from: c.id, at: addDays(from, Math.floor(Math.pow(rand(), 1.6) * 55)) })
    })
  }
  return { y, list, n: 0 }
}
// (los descendidos venden algo más barato: cláusulas de descenso y necesidad de hacer caja)
const exodusFee = (st, p) => Math.max(roundMoney(askingPrice(st, p.id) * 0.8), p.club !== st.clubId ? academyBusinessFloor(p, st.date) : 0)
// media de cada posible comprador: una vez por ventana (no se guarda; recalcularla cada día costaba miles de cálculos)
const EXO_RV = new WeakMap()
function exodusRating(st, c) {
  let m = EXO_RV.get(st.exodus)
  if (!m) { m = new Map(); EXO_RV.set(st.exodus, m) }
  let v = m.get(c.id)
  if (v === undefined) { v = ratingValue(st, c.id); m.set(c.id, v) }
  return v
}
function exodusBuyer(st, p, e, clubs) {
  const home = st.clubs[e.from]
  const tierNow = LEAGUE_BY_ID[home.league]?.tier || 9
  const fee = exodusFee(st, p)
  const conf = COUNTRIES[home.country]?.conf
  const cands = []
  for (const c of clubs) {
    if (c.id === e.from || c.transferBudget < fee) continue
    if (!allowedFor(c, p)) continue
    if ((LEAGUE_BY_ID[c.league]?.tier || 9) >= tierNow) continue // a un club de más categoría
    if (squadSize(st, c.id) >= 30) continue
    const rv = exodusRating(st, c)
    if (rv < p.ovr - 7 || rv > p.ovr + 5 || rv < exodusRating(st, home)) continue
    const geo = c.country === home.country ? 3 : COUNTRIES[c.country]?.conf === conf ? 1 : 0.25
    cands.push([c, geo * (1 + Math.max(0, 6 - Math.abs(rv - p.ovr))) * natWeight(c, p)])
  }
  if (!cands.length) return null
  return weightedPick(cands, (x) => x[1])[0]
}
// Cada día del mercado de verano: se marchan las figuras de los descendidos a las que les ha llegado el momento
function exodusDay(st) {
  const ex = st.exodus
  if (!ex || ex.y !== st.seasonYear || !ex.list.length) return
  const keep = []
  let clubs = null
  for (const e of ex.list) {
    const p = st.players[e.pid]
    if (!p || p.club !== e.from) continue
    if (!e.user && squadSize(st, e.from) <= 18) continue
    if (e.user || e.at > st.date) { keep.push(e); continue }
    clubs = clubs || Object.values(st.clubs).filter((c) => c.league && c.id !== st.clubId && !c.guest && !isReserveClub(c))
    const buyer = exodusBuyer(st, p, e, clubs)
    const fee = exodusFee(st, p)
    // sin comprador (o un traspaso carísimo que no se cierra): se vuelve a intentar al cabo de unos días, como mucho
    // tres veces; si no, se queda a intentar el ascenso
    if (!buyer || (fee > 3e7 && rand() > Math.exp(-(fee - 3e7) / 5e7))) { e.tries = (e.tries || 0) + 1; if (e.tries < 3) { e.at = addDays(st.date, randInt(5, 9)); keep.push(e) } continue }
    const scale = LEAGUE_BY_ID[buyer.league]?.wage?.[0] || 0.5
    const fromName = st.clubs[e.from]?.name
    doTransfer(st, p.id, buyer.id, fee, roundMoney(Math.max(p.wage * 1.15, 60_000 * scale)), randInt(2, 5))
    ex.n++
    const ul = userClub(st)?.league
    if (p.ovr >= 80 || buyer.league === ul || st.clubs[e.from]?.league === ul) pushNews(st, { kind: 'transfer', title: `${p.name} deja el ${fromName} tras el descenso`, body: `El ${buyer.name} se lleva a ${p.short} por ${money(fee)}: no seguirá en ${LEAGUE_BY_ID[st.clubs[e.from]?.league]?.name || 'la nueva categoría'}.`, clubs: [buyer.id, e.from], pid: p.id })
  }
  ex.list = keep
}

// Nueva temporada: ascensos y descensos, plazas continentales por coeficiente, desarrollo, contratos…
// Pasar a la temporada siguiente. TIENE que funcionar siempre (temporadas infinitas): cada paso va por separado y, si
// alguno falla con una partida concreta (datos antiguos, un caso raro…), se salta ese paso y se sigue con los demás.
export function startNextSeason(st) {
  // (solo con la temporada terminada: un doble toque en el botón no puede saltarse una temporada entera)
  if (!st?.seasonOver) return false
  const validMoves = (m) => Array.isArray(m) && m.every((x) => x && st.clubs[x.club])
  // Partidas antiguas ya cerradas pueden tener movimientos calculados con la regla anterior.
  let moves = safeStep('ascensos y descensos', () => (st.pendingMovesVersion === 2 && validMoves(st.pendingMoves) ? st.pendingMoves : computeMoves(st)), null)
  if (!validMoves(moves) && validMoves(st.pendingMoves)) moves = st.pendingMoves
  if (!validMoves(moves)) moves = safeStep('ascensos y descensos (otra vez)', () => computeMoves(st), [])
  if (!validMoves(moves)) moves = []
  // (coeficientes rotos: se arreglan antes de calcular los clasificados, que dependen de ellos)
  safeStep('revisar coeficientes', () => { if (repairCoefficients(st)) reportIssue('coeficientes', new Error('había coeficientes rotos: se han rehecho')) })
  const entrants = safeStep('clasificados para las competiciones continentales', () => computeEntrants(st), null)
  // antes de rehacer las competiciones: campeones de liga, copa y continentales y clasificaciones de selecciones
  const snapshotPrev = safeStep('campeones de la temporada', () => seasonSnapshot(st), null)
  safeStep('selecciones', () => saveNationalState(st))
  // coeficientes: se archiva la temporada que acaba
  safeStep('coeficientes', () => {
    st.coefHist = st.coefHist || {}
    for (const code of Object.keys(st.coefHist)) {
      if (!Array.isArray(st.coefHist[code])) st.coefHist[code] = []
      st.coefHist[code].push(coefCurrent(st, code))
      if (st.coefHist[code].length > 5) st.coefHist[code].shift()
    }
    st.clubCoefHist = st.clubCoefHist || {}
    for (const id of Object.keys(st.clubCoefHist)) st.clubCoefHist[id] *= 0.8
    for (const [id, v] of Object.entries(st.clubCoef || {})) st.clubCoefHist[id] = (st.clubCoefHist[id] || 0) + v
  })
  // economía de los clubes que cambian de categoría
  const avgWage = {}
  safeStep('sueldos medios', () => {
    for (const L of LEAGUES) {
      const ids = Object.values(st.clubs).filter((c) => c.league === L.id)
      avgWage[L.id] = ids.reduce((a, c) => a + (c.wageBill || 0), 0) / Math.max(1, ids.length)
    }
  })
  safeStep('aplicar ascensos y descensos', () => applyMoves(st, moves))
  st.exodus = safeStep('salidas de los descendidos', () => relegationExodus(st, moves), null)
  safeStep('instalaciones tras el descenso', () => { for (const h of relegationPenalty(st, moves)) {
    if (h.club === st.clubId) pushInbox(st, { from: 'Dirección deportiva', kind: 'board', subject: 'Las instalaciones pierden estrellas', body: `Con el descenso, las instalaciones pierden ${3} estrellas: ${FAC_LABEL.train.toLowerCase()} pasa de ${h.before.train} a ${h.after.train} y ${FAC_LABEL.youth.toLowerCase()} de ${h.before.youth} a ${h.after.youth}. Puedes volver a mejorarlas en «Instalaciones».`, link: { page: 'instalaciones' } })
  } })
  for (const m of moves) {
    safeStep('economía de un club que cambia de categoría', () => {
      const c = st.clubs[m.club]
      if (!c) return
      const f = Math.pow((avgWage[m.to] || 1) / Math.max(1, avgWage[m.from] || 1), 0.6)
      c.tv = roundMoney(tvIncome(st, c.id) * f)
      c.comm = roundMoney(commercialIncome(st, c.id) * Math.pow(f, 0.5))
      c.wageBudget = roundMoney((c.wageBudget || 0) * Math.pow(f, 0.5))
    })
  }
  st.pendingMoves = null
  delete st.pendingMovesVersion
  // cambio de club: el nuevo empieza con su presupuesto normal (lo que no gastaste se queda en el club que dejas). Si el
  // elegido se ha quedado sin liga, sigues en el tuyo
  if (st.nextClub && !st.clubs[st.nextClub]?.league) st.nextClub = null
  const newJob = st.nextClub && st.clubs[st.nextClub] && st.nextClub !== st.clubId ? st.nextClub : null
  if (newJob) {
    const old = st.clubId
    safeStep('cambio de club', () => switchUserClub(st, newJob), () => { st.clubId = old })
  }
  // tu club tiene que tener liga (nunca debería quedarse sin ella; si pasa, vuelve a la categoría de la que venía)
  safeStep('liga de tu club', () => {
    const uc = st.clubs[st.clubId]
    if (uc && !uc.league) {
      const back = uc.dormant || (moves.find((m) => m.club === uc.id) || {}).from
      if (back && LEAGUE_BY_ID[back]) { uc.league = back; uc.tier = LEAGUE_BY_ID[back].tier; delete uc.dormant }
    }
  })
  st.jobOffers = null; st.nextClub = null
  st.seasonYear += 1
  pruneSeasonEvents(st)
  const y = st.seasonYear
  st.date = `${y}-07-01`
  // desarrollo, edad, contratos y retiradas
  const removed = []
  const popBefore = Object.keys(st.players).length
  if (!st.popTarget) st.popTarget = popBefore
  // no se retira nadie con un traspaso ya cerrado pendiente de ejecutarse
  const busy = new Set((st.pending || []).map((t) => t.pid))
  let badPlayers = 0
  for (const p of Object.values(st.players)) {
    try {
    p.age = ageAt(p.birth, st.date)
    const wasFree = !p.club
    if (!p.stats) p.stats = blankStats()
    if (!Array.isArray(p.pot)) p.pot = [p.ovr, p.ovr]
    const mins = p.stats.mins || 0
    if (p.age <= 23) {
      const g = Math.round(Math.max(0, p.pot[1] - p.ovr) * (0.25 + Math.min(0.35, mins / 6000)) * (p.club ? trainSeason(st, p.club) : 0.85) + (rand() - 0.3) * 2)
      p.ovr = clamp(p.ovr + Math.max(0, g), 35, p.pot[1])
    } else if (p.age >= 31) {
      const drop = randInt(p.age >= 34 ? 2 : 0, p.age >= 33 ? 4 : 2)
      p.ovr = clamp(p.ovr - Math.max(0, drop - (p.club && chance(trainVeteranRelief(st, p.club)) ? 1 : 0)), 35, 99)
      p.pot = [p.ovr, p.ovr]
    } else if (p.age <= 27 && p.ovr < p.pot[1]) p.ovr = Math.min(p.pot[1], p.ovr + randInt(0, 2))
    p.pot = [Math.max(p.pot[0], p.ovr), Math.max(p.pot[1], p.ovr)]
    // valor de mercado según media, edad y potencial (value.js). Antes crecía igual por cada punto de media y los
    // jóvenes valían el doble: un chaval con 95 de media llegaba a 1.255 M
    p.value = marketValue(p)
    p.stats = blankStats()
    p.yAcc = 0; p.susp = 0; delete p.suspDetail; p.fitness = 100; p.prevOvr = p.ovr
    if (p.club && p.contract < y + 1) {
      // en tu club no hay contratos a la vista: el vínculo se amplía solo (el sueldo se ajusta por dentro)
      if (p.club === st.clubId) { p.contract = y + randInt(2, 3); p.wage = Math.max(p.wage, renewalDemand(st, p.id)) } else if (chance(p.ovr >= 84 ? 0.93 : p.ovr >= 78 ? 0.86 : 0.8) && p.age < 34) p.contract = y + randInt(1, 3)
      else setClub(st, p, 0)
    }
    if (!busy.has(p.id) && chance(retireChance(p, wasFree))) removed.push(p.id)
    } catch (e) { if (!badPlayers++) reportIssue(`jugador ${p?.id}`, e) }
  }
  // cada retirado de un club de la CPU deja su hueco a un juvenil de su misma demarcación
  const retiredPos = new Map()
  for (const id of removed) {
    const p = st.players[id]
    if (!p) continue
    try {
    if (p.club === st.clubId) pushInbox(st, { from: 'Secretaría técnica', kind: 'contract', subject: `${p.name} se retira`, body: `${p.name} cuelga las botas a los ${p.age} años.` })
    else if (p.club && st.clubs[p.club]?.league) { const a = retiredPos.get(p.club) || []; a.push(p.pos); retiredPos.set(p.club, a) }
    if (p.ovr >= 84 && p.club !== st.clubId) pushNews(st, { kind: 'board', title: `${p.name} se retira`, body: `${p.name} cuelga las botas a los ${p.age} años${p.club && st.clubs[p.club] ? ` en el ${st.clubs[p.club].name}` : ''}.`, clubs: p.club ? [p.club] : [] })
    } catch (e) { reportIssue('retirada', e) }
    safeStep('retirada', () => removePlayer(st, id))
  }
  // agentes libres a clubes con plantilla corta
  safeStep('agentes libres', () => {
  const free = Object.values(st.players).filter((p) => p.club === 0).sort((a, b) => b.ovr - a.ovr)
  const aiClubs = Object.values(st.clubs).filter((c) => c.id !== st.clubId && c.league)
  const rv = new Map(aiClubs.map((c) => [c.id, ratingValue(st, c.id)]))
  // clubes agrupados por su media (cada agente libre solo mira los de su nivel)
  const byR = new Map()
  for (const c of aiClubs) { const k = Math.round(rv.get(c.id)); if (!byR.has(k)) byR.set(k, []); byR.get(k).push(c) }
  for (const p of free) {
    // los buenos jugadores encuentran equipo de su nivel aunque tenga la plantilla más llena
    const cap = p.ovr >= 80 ? 28 : p.ovr >= 74 ? 26 : 23
    const d = p.ovr >= 80 ? 6 : 8
    if (!chance(p.ovr >= 80 ? 0.6 : p.ovr >= 74 ? 0.45 : 0.35)) continue
    const cands = []
    for (let k = Math.floor(p.ovr - d) - 1; k <= Math.ceil(p.ovr + d) + 1; k++) for (const c of byR.get(k) || []) if (Math.abs(rv.get(c.id) - p.ovr) <= d && squadSize(st, c.id) < cap && allowedFor(c, p) && !skipForeignLow(c, p, rand())) cands.push(c)
    if (!cands.length) continue
    const c = weightedPick(cands, (club) => natWeight(club, p))
    setClub(st, p, c.id); p.contract = y + randInt(1, 3); p.wage = roundMoney(p.wage * 0.9); p.joined = st.date
  }
  })
  // la bolsa de agentes libres no crece sin fin: los que sobran (los de menos nivel) dejan el fútbol profesional
  const FA_CAP = 2000
  const pool = safeStep('bolsa de agentes libres', () => {
    const list = Object.values(st.players).filter((p) => !p.club && !busy.has(p.id)).sort((a, b) => b.ovr - a.ovr || a.age - b.age)
    for (let i = FA_CAP; i < list.length; i++) removePlayer(st, list[i].id)
    list.length = Math.min(list.length, FA_CAP)
    return list
  }, [])
  // un club corto de plantilla prefiere a un agente libre de su nivel antes que subir a un juvenil
  const freeFor = (c) => {
    const r = ratingValue(st, c.id)
    const only = NATIONAL_ONLY[c.id], low = lowTier(c), home = only || flagOfClub(c)
    const fit = (p) => !p.club && p.age <= 32 && p.ovr <= r + 2 && p.ovr >= r - 12
    let k = -1
    // el Athletic, solo españoles; los modestos, primero uno de su país (y solo de vez en cuando uno de fuera)
    if (only || low) for (let i = 0; i < pool.length; i++) { const p = pool[i]; if (fit(p) && p.flag === home) { k = i; break } }
    if (k < 0 && !only && (!low || rand() < 1 - P_DOMESTIC_LOW)) for (let i = 0; i < pool.length; i++) { if (fit(pool[i])) { k = i; break } }
    if (k < 0) return null
    const p = pool[k]
    pool.splice(k, 1)
    return p
  }
  // Nuevos talentos: jugadores inventados, distintos en cada partida, que salen de las
  // canteras de todo el mundo cada verano. Primero el relevo de los retirados (misma demarcación), luego los clubes que
  // no llegan a 22 y, por último, las promesas del año hasta mantener estable la población mundial (con un mínimo
  // anual para que siempre haya juventud). De vez en cuando sale una joya, también en un club modesto.
  const pools = safeStep('nombres de los juveniles', () => namePools(st), null)
  const ctx = pools ? safeStep('juveniles', () => youthContext(st, pools), null) : null
  st.youthSeq = st.youthSeq || 0
  safeStep('cantera: edad', () => ageAcademy(st))
  const target = st.popTarget
  const intake = clamp(target - Object.keys(st.players).length, Math.round(target * 0.03), Math.round(target * 0.07))
  const born = []
  const canYouth = !!(pools && ctx)
  const newgen = (c, pos) => {
    st.youthSeq++
    const yp = makeYouth(st, c, pos, pools, st.youthSeq, { ctx })
    yp.clause = clauseFor(yp, c.rep)
    yp.num = freeNumber(st, c.id, yp.pos)
    addPlayer(st, yp)
    born.push(yp)
    return yp
  }
  if (canYouth) {
    for (const [cid, list] of retiredPos) {
      const c = st.clubs[cid]
      if (c) safeStep('relevo de los retirados', () => { for (const pos of list) if (squadSize(st, cid) < 28) newgen(c, pos) })
    }
  }
  for (const c of Object.values(st.clubs)) {
    if (!c.league && !c.guest) continue
    try {
    let sq = squadOf(st, c.id)
    let guard = 0
    const minSq = c.id === st.clubId ? MIN_SQUAD : 22
    while (sq.length < minSq && guard++ < 12) {
      if (c.id === st.clubId && st.academy?.list?.length) {
        // tu club: suben primero los mejores de tu cantera
        const best = st.academy.list.slice().sort((a, b) => b.ovr - a.ovr)[0]
        promoteProspect(st, best.id, { auto: true })
        sq = squadOf(st, c.id)
        continue
      }
      const fa = c.id !== st.clubId && c.league ? freeFor(c) : null
      if (fa) {
        setClub(st, fa, c.id); fa.contract = y + randInt(1, 2); fa.wage = roundMoney(fa.wage * 0.85); fa.joined = st.date; fa.num = freeNumber(st, c.id, fa.pos)
        sq = squadOf(st, c.id)
        continue
      }
      if (!canYouth) break
      const yp = newgen(c, posNeed(sq))
      sq = squadOf(st, c.id)
      if (c.id === st.clubId) pushInbox(st, { from: 'Cantera', kind: 'scout', subject: `${yp.name} sube al primer equipo`, body: `${yp.name} (${yp.age} años, ${yp.pos}) se incorpora a la primera plantilla. Media ${yp.ovr}, potencial ${yp.pot[0]}-${yp.pot[1]}.`, link: { page: 'player', pid: yp.id } })
    }
    } catch (e) { reportIssue(`plantilla ${c.id}`, e) }
  }
  // finanzas: la directiva aporta dinero nuevo cada temporada (según el nivel del club, sus ingresos de televisión y, en
  // el tuyo, si cumpliste el objetivo). Lo que no gastas se queda en tu presupuesto. Los clubes de la CPU empiezan de
  // cero cada verano con lo que les da su directiva más los premios que ganaron la temporada pasada.
  const last = (st.history || [])[(st.history || []).length - 1]
  let board = 0
  for (const c of Object.values(st.clubs)) {
    if (!c.league && !c.guest) { if (c.prize) delete c.prize; continue }
    try {
    const base = CLUB_BY_ID[c.id]?.budget || c.budget || 1e6
    const tv0 = TV_INCOME[c.id] ?? roundMoney((CLUB_BY_ID[c.id]?.wageBill || 1e6) * 1.1)
    const tvF = clamp(tvIncome(st, c.id) / Math.max(1, tv0), 0.35, 2.5)
    if (c.id === st.clubId && !newJob) {
      const profit = Math.max(0, c.balance || 0)
      const perf = last?.met ? 1.1 : 0.8
      board = roundMoney(profit * 0.2 + base * perf * tvF)
      c.transferBudget = roundMoney(Math.max(c.transferBudget || 0, 0) + board)
      c.balance = 0; c.fin = {}; c.ledger = []
    } else if (c.id === st.clubId) {
      c.transferBudget = roundMoney(base * tvF + (c.prize || 0))
      c.balance = 0; c.fin = {}; c.ledger = []
    } else {
      c.transferBudget = roundMoney(base * (0.7 + rand() * 0.4) * tvF + (c.prize || 0))
    }
    if (c.prize != null) delete c.prize
    const wb = wageBill(st, c.id)
    c.wageBudget = roundMoney(Math.max(c.wageBudget || 0, wb + Math.max(3e5, wb * 0.15)))
    } catch (e) { reportIssue(`presupuesto ${c.id}`, e) }
  }
  // Cada club de la IA valora varias promesas y asciende la mejor para su plantilla. Se cobra exactamente
  // la misma fórmula que al usuario, ya con el presupuesto de la nueva temporada calculado.
  // No dejar de ascender talento porque se haya cubierto el cupo mundial con los relevos de retirados.
  const aiClubCount = Object.values(st.clubs).filter(c => c.league && c.id !== st.clubId).length
  const want = Math.max(intake - born.length, Math.round(aiClubCount * 0.25))
  if (want > 0 && canYouth) safeStep('promesas del año', () => {
    const elig = Object.values(st.clubs).filter(c => c.league && c.id !== st.clubId && squadSize(st, c.id) < 27)
    const per = new Map(), cum = []
    let tot = 0
    for (const c of elig) { tot += (1 + 0.12 * facOf(st, c.id).youth) * ((LEAGUE_BY_ID[c.league]?.tier || 9) <= 2 ? 1.25 : 1); cum.push(tot) }
    for (let k = 0, guard = 0; k < want && elig.length && guard < want * 4; guard++) {
      const r = rand() * tot
      let lo = 0, hi = cum.length - 1
      while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid] < r) lo = mid + 1; else hi = mid }
      const c = elig[lo], sq = squadOf(st, c.id), n = per.get(c.id) || 0
      if (n >= 3 || sq.length >= 28) continue
      const candidates = []
      for (let i = 0; i < 3; i++) {
        st.youthSeq++
        candidates.push(makeYouth(st, c, posNeed(sq, true), pools, st.youthSeq, { academy: true, ctx }))
      }
      const investment = sq.length >= 23 && rand() < 0.3
      const profitable = investment ? candidates.filter(p => p.value > academyFee(p, st, c) + p.wage * 1.2) : []
      const yp = profitable.length ? profitable.sort((a, b) => (b.value - academyFee(b, st, c)) - (a.value - academyFee(a, st, c)))[0] : bestAcademyCandidate(candidates, sq)
      const fee = academyFee(yp, st, c)
      if (fee > Math.max(0, c.transferBudget || 0)) { per.set(c.id, 3); continue }
      c.transferBudget -= fee
      // Una minoría se sube como inversión, aun cuando no necesita el puesto de inmediato.
      if (profitable.length) yp.academyBusiness = { club: c.id, fee, date: st.date, wage: yp.wage }
      yp.gen = y; yp.joined = st.date; yp.scouted = false
      yp.clause = Math.max(clauseFor(yp, c.rep), academyBusinessFloor(yp, st.date))
      yp.num = freeNumber(st, c.id, yp.pos)
      addPlayer(st, yp); c.wageBudget = Math.max(c.wageBudget || 0, wageBill(st, c.id)); born.push(yp); per.set(c.id, n + 1); k++
    }
  })
  safeStep('noticias de talentos', () => newTalentNews(st, born))
  safeStep('instalaciones de la CPU', () => aiInvestFacilities(st))
  safeStep('cantera', () => ensureAcademy(st, pools && ctx ? { pools, ctx } : null))
  // la temporada que acaba ya no hace falta: se suelta antes de montar la nueva. La pantalla aún apunta a ella hasta que
  // termina el cambio y, en los móviles con poca memoria, tener las dos temporadas a la vez podía cerrar la página a mitad
  safeStep('soltar la temporada vieja', () => releaseOldSeason(st))
  // temporada nueva
  st.pstats = {}
  st.seasonOver = false
  st.record = { w: 0, d: 0, l: 0 }
  // los acuerdos cerrados con el mercado cerrado (fichajes y ventas) siguen en pie: se ejecutan el día que abre la ventana
  st.offersIn = []; st.talks = {}
  // (buildSeason monta cada competición por separado: una que falle no deja a nadie sin temporada)
  buildSeason(st, y, { entrants, start: st.date, prev: snapshotPrev })
  if (windowAt(st.date) && st.pending?.length) safeStep('traspasos pendientes', () => executePending(st))
  safeStep('objetivos', () => assignObjectives(st))
  const uc = userClub(st)
  safeStep('alineación', () => { uc.lineup = autoLineup(st, uc.id, uc.lineup?.formation || uc.formation) })
  safeStep('mensajes de la temporada nueva', () => {
  const obj = objectiveInfo(st, uc.id)
  const conts = Object.values(st.comps).filter((x) => x.kind === 'cont' && compHasClub(st, x, uc.id)).map((x) => x.name)
  preseasonMessage(st)
  pushInbox(st, { from: 'Presidencia', kind: 'board', subject: `Temporada ${seasonLabel(y)}`, body: `Arranca una nueva temporada en ${LEAGUE_BY_ID[uc.league].name}. Objetivo: ${obj.label.toLowerCase()}. Presupuesto de fichajes: ${money(uc.transferBudget)}${board > 0 ? ` (la directiva aporta ${money(board)} nuevos; lo que no gastaste la temporada pasada sigue en el presupuesto)` : ''}.${conts.length ? `\n\nAdemás disputaremos: ${conts.join(', ')}.` : ''}` })
  })
}

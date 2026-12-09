// Motor de simulación de partidos minuto a minuto (goles por xG, tarjetas,
// lesiones, cambios, cansancio, tácticas y notas de los jugadores).
import { FORMATIONS, MENTALITIES, STYLES, PRESSING, DEFLINES, POS_GROUP, compatOf, slotOvr, slotPenalty, INJURIES } from './constants'
import { rand, chance, weightedPick, clamp, randInt, pick } from './utils'
import { say, matchSummary } from './commentary'

// Parámetros calibrados para LaLiga (≈2,6 goles por partido, ≈25% de empates)
export const ENGINE = { BASE: 1.0, SCALE: 24, HOME: 1.14, AWAY: 0.9, FIN: 0.97, SHOOT_EXP: 1.15, OVR_EXP: 1.1 }
// VAR: proporción de goles revisados y de revisiones que acaban en gol anulado; penaltis revisados y retirados
const VAR = { GOAL_CHECK: 0.26, GOAL_ANNUL: 0.38, PEN_CHECK: 0.25, PEN_CANCEL: 0.3 }
const VAR_REASON = { offside: 'fuera de juego', hand: 'mano', foul: 'falta en el inicio de la jugada' }
const MAX_SUBS = 5
const MAX_WINDOWS = 3

const other = (k) => (k === 'home' ? 'away' : 'home')

function blankStats() {
  return { shots: 0, onTarget: 0, xg: 0, corners: 0, fouls: 0, yellows: 0, reds: 0, offsides: 0, saves: 0, possSum: 0, possN: 0, passes: 0 }
}

function baseRating(p) {
  return 6.1 + (p.ovr - 75) / 45
}

function initSide(cfg, players) {
  const f = FORMATIONS[cfg.formation] || FORMATIONS['4-3-3']
  const onPitch = []
  cfg.slots.forEach((pid, i) => {
    if (pid && players[pid]) onPitch.push({ pid, role: f.slots[i].role, x: f.slots[i].x, y: f.slots[i].y })
  })
  const fitness = {}, ratings = {}, entered = {}
  for (const pid of [...cfg.slots, ...(cfg.bench || [])]) {
    if (!pid || !players[pid]) continue
    fitness[pid] = players[pid].fitness ?? 100
    ratings[pid] = baseRating(players[pid])
  }
  onPitch.forEach((s) => { entered[s.pid] = 0 })
  return {
    clubId: cfg.clubId, name: cfg.name, short: cfg.short, formation: cfg.formation,
    tactics: { ...cfg.tactics }, bench: (cfg.bench || []).filter((pid) => pid && players[pid]),
    auto: cfg.auto !== false, onPitch, fitness, ratings, entered, left: {},
    subsUsed: 0, windowsUsed: 0, lastWindowMinute: -99, yellows: {}, sentOff: [], injuries: [],
    goals: [], subs: [], aiChanged: {},
  }
}

export function createMatch({ home, away, players, venue = '', attendance = 0, md = 0, userSide = null }) {
  return {
    md, venue, attendance, userSide,
    minute: 0, phase: 'pre_match', stoppage1: randInt(0, 3), stoppage2: randInt(2, 6),
    score: { home: 0, away: 0 },
    events: [], stats: { home: blankStats(), away: blankStats() },
    sides: { home: initSide(home, players), away: initSide(away, players) },
    players, pendingInjury: null, finished: false, eventSeq: 0, summary: '',
  }
}

// ───────────────────────── Fuerza de equipo ─────────────────────────
export function effRating(m, key, slot) {
  const s = m.sides[key]
  const p = m.players[slot.pid]
  const c = compatOf(p, slot.role)
  const fit = s.fitness[slot.pid] ?? 100
  const injuredPenalty = s.injuries.some((i) => i.pid === slot.pid && !i.subbed) ? 0.55 : 1
  return slotPenalty(p.ovr, c) * (0.8 + 0.2 * fit / 100) * (0.96 + 0.08 * (p.morale ?? 70) / 100) * injuredPenalty
}

export function strength(m, key) {
  const s = m.sides[key]
  const g = { GK: [], DF: [], MF: [], FW: [] }
  for (const slot of s.onPitch) g[POS_GROUP[slot.role]].push(effRating(m, key, slot))
  const avg = (a, d) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : d)
  const gk = avg(g.GK, 30), df = avg(g.DF, 50), mf = avg(g.MF, 50), fw = avg(g.FW, 50)
  const miss = 11 - s.onPitch.length
  const att = 0.12 * df + 0.4 * mf + 0.48 * fw - miss * 4.6
  const def = 0.28 * gk + 0.5 * df + 0.22 * mf - miss * 5.0
  return { att, def, mid: mf - miss * 3.5, gk }
}

function tacticMods(m, key) {
  const s = m.sides[key], t = s.tactics
  const F = FORMATIONS[s.formation] || FORMATIONS['4-3-3']
  let att = F.att * MENTALITIES[t.mentality].att * STYLES[t.style].att * DEFLINES[t.defLine].att
  let def = F.def * MENTALITIES[t.mentality].def * STYLES[t.style].def * DEFLINES[t.defLine].def
  if (t.pressing === 'high_press' && m.minute > 65) def *= 1.04
  else { att *= PRESSING[t.pressing].att; def *= PRESSING[t.pressing].def }
  return { att, def }
}

export function expectedGoals(m) {
  const H = strength(m, 'home'), A = strength(m, 'away')
  const th = tacticMods(m, 'home'), ta = tacticMods(m, 'away')
  let lh = ENGINE.BASE * Math.exp((H.att - A.def) / ENGINE.SCALE) * ENGINE.HOME * th.att * ta.def
  let la = ENGINE.BASE * Math.exp((A.att - H.def) / ENGINE.SCALE) * ENGINE.AWAY * ta.att * th.def
  const th_ = m.sides.home.tactics, ta_ = m.sides.away.tactics
  // El contraataque castiga a equipos volcados o con línea alta
  if (th_.style === 'counter_attack' && (ta_.defLine === 'high_line' || ta_.mentality === 'attacking')) lh *= 1.14
  if (ta_.style === 'counter_attack' && (th_.defLine === 'high_line' || th_.mentality === 'attacking')) la *= 1.14
  if (th_.style === 'direct' && ta_.defLine === 'high_line') lh *= 1.05
  if (ta_.style === 'direct' && th_.defLine === 'high_line') la *= 1.05
  return { home: clamp(lh, 0.12, 5.5), away: clamp(la, 0.12, 5.5), H, A }
}

function possessionShare(m, H, A) {
  const hs = m.sides.home.tactics, as = m.sides.away.tactics
  let p = 50 + (H.mid - A.mid) * 0.9 + STYLES[hs.style].poss - STYLES[as.style].poss + 2
  p += (hs.mentality === 'attacking' ? 2 : hs.mentality === 'defensive' ? -3 : 0)
  p -= (as.mentality === 'attacking' ? 2 : as.mentality === 'defensive' ? -3 : 0)
  if (hs.pressing === 'high_press') p += 2
  if (as.pressing === 'high_press') p -= 2
  return clamp(p + (rand() - 0.5) * 6, 24, 76)
}

// ───────────────────────── Eventos ─────────────────────────
function addEvent(m, ev) {
  const e = { id: ++m.eventSeq, minute: m.minute, phase: m.phase, score: [m.score.home, m.score.away], ...ev }
  m.events.push(e)
  return e
}
const nm = (m, pid) => (pid && m.players[pid] ? m.players[pid].name : '') // nombre completo, como en los menús
const ctxBase = (m) => ({ venue: m.venue, home: m.sides.home.name, away: m.sides.away.name })

function adjustRating(m, key, pid, d) {
  const s = m.sides[key]
  if (pid in s.ratings) s.ratings[pid] = clamp(s.ratings[pid] + d, 3, 10)
}

function keeperOf(m, key) {
  const slot = m.sides[key].onPitch.find((s) => s.role === 'PO')
  return slot ? slot.pid : null
}

const SHOOT_W = { DC: 4.3, SD: 3.8, EI: 3.1, ED: 3.1, MP: 2.8, MI: 1.9, MD: 1.9, MC: 1.45, MCD: 0.7, LI: 0.6, LD: 0.6, CT: 0.6, PO: 0.004 }
const ASSIST_W = { MP: 3.2, EI: 3, ED: 3, MI: 2.4, MD: 2.4, MC: 2.2, SD: 2, DC: 1.4, LI: 1.6, LD: 1.6, MCD: 1.1, CT: 0.35, PO: 0.05 }
const FOUL_W = { CT: 2.2, MCD: 2.4, LI: 1.6, LD: 1.6, MC: 1.6, MI: 1.2, MD: 1.2, MP: 1, EI: 0.9, ED: 0.9, DC: 1.1, SD: 1, PO: 0.1 }

function pickShooter(m, key) {
  const s = m.sides[key]
  return weightedPick(s.onPitch, (sl) => {
    const p = m.players[sl.pid]
    return (SHOOT_W[sl.role] ?? 1) * Math.pow((p.attrs?.ATA ?? 60) / 70, ENGINE.SHOOT_EXP) * Math.pow(p.ovr / 75, ENGINE.OVR_EXP) * ((s.fitness[sl.pid] ?? 100) / 100 + 0.3)
  }).pid
}
function pickAssister(m, key, exclude) {
  const s = m.sides[key]
  const cands = s.onPitch.filter((sl) => sl.pid !== exclude)
  if (!cands.length) return null
  return weightedPick(cands, (sl) => {
    const p = m.players[sl.pid]
    return (ASSIST_W[sl.role] ?? 1) * Math.pow((p.attrs?.CRE ?? 60) / 70, 2) * Math.pow(p.ovr / 75, 1.5)
  }).pid
}

// Ajustes de nota por un gol (sign = -1 los deshace si el VAR lo anula)
function goalRatings(m, key, scorer, assist, type, sign = 1) {
  adjustRating(m, key, scorer, sign * (type === 'penalty' ? 0.85 : 1.1))
  if (assist) adjustRating(m, key, assist, sign * 0.7)
  const opp = other(key)
  for (const sl of m.sides[opp].onPitch) {
    const g = POS_GROUP[sl.role]
    adjustRating(m, opp, sl.pid, sign * (g === 'GK' ? -0.38 : g === 'DF' ? -0.2 : g === 'MF' ? -0.07 : 0))
  }
}

function scoreGoal(m, key, scorer, assist, type, xg = null) {
  if (m.pendingVar) resolveVar(m)
  m.score[key]++
  const s = m.sides[key]
  const goal = { pid: scorer, assist, minute: m.minute, type, phase: m.phase }
  s.goals.push(goal)
  goalRatings(m, key, scorer, assist, type)
  const ctx = { ...ctxBase(m), team: s.name, player: nm(m, scorer), assist: nm(m, assist) }
  const text = type === 'penalty' ? say('penaltyGoal', ctx) : assist ? say('goal', ctx) : say('goalSolo', ctx)
  const ev = addEvent(m, { type: 'goal', side: key, pid: scorer, pid2: assist, penalty: type === 'penalty', important: true, text, xg: xg ?? (type === 'penalty' ? 0.76 : 0.3), outcome: 'goal' })
  // revisión del VAR (se resuelve al minuto siguiente, como en la tele)
  if (type !== 'penalty' && chance(VAR.GOAL_CHECK)) {
    const reason = pick(['offside', 'offside', 'hand', 'foul'])
    m.pendingVar = { side: key, goal, ev, annul: chance(VAR.GOAL_ANNUL), reason }
    ev.varCheck = true
    addEvent(m, { type: 'var_check', side: key, pid: scorer, reason, text: say('varGoal', { ...ctx, reason: VAR_REASON[reason] }) })
  }
}

// La retransmisión pide la decisión del VAR sin esperar al minuto siguiente
export function resolveVarNow(m) {
  if (m.pendingVar) resolveVar(m)
}
// Decisión del VAR sobre el último gol revisado
function resolveVar(m) {
  const v = m.pendingVar
  m.pendingVar = null
  if (!v) return
  const s = m.sides[v.side]
  const ctx = { ...ctxBase(m), team: s.name, player: nm(m, v.goal.pid), reason: VAR_REASON[v.reason] }
  if (!v.annul) {
    addEvent(m, { type: 'var', side: v.side, pid: v.goal.pid, decision: 'confirmed', reason: v.reason, text: say('varGoalOk', ctx) })
    return
  }
  m.score[v.side]--
  const i = s.goals.indexOf(v.goal)
  if (i >= 0) s.goals.splice(i, 1)
  goalRatings(m, v.side, v.goal.pid, v.goal.assist, v.goal.type, -1)
  m.stats[v.side].onTarget = Math.max(0, m.stats[v.side].onTarget - 1)
  v.ev.annulled = true
  v.ev.important = false
  addEvent(m, { type: 'var', side: v.side, pid: v.goal.pid, decision: 'annulled', reason: v.reason, important: true, text: say('varGoalNo', ctx) })
}

function shot(m, key, xgMean) {
  const s = m.sides[key], opp = other(key)
  const shooter = pickShooter(m, key)
  const p = m.players[shooter]
  const xg = clamp(-Math.log(1 - rand()) * xgMean, 0.015, 0.78)
  const finMod = clamp(1 + ((p.attrs?.ATA ?? 65) - 70) / 120 + (p.ovr - 75) / 150, 0.78, 1.25)
  const gkPid = keeperOf(m, opp)
  const gkEff = gkPid ? effRating(m, opp, m.sides[opp].onPitch.find((x) => x.pid === gkPid)) : 30
  const gkMod = clamp(1 - (gkEff - 76) / 100, 0.8, 1.6)
  m.stats[key].shots++
  m.stats[key].xg += xg
  const ctx = { ...ctxBase(m), team: s.name, player: nm(m, shooter), keeper: nm(m, gkPid) }
  if (chance(clamp(xg * finMod * gkMod * ENGINE.FIN, 0.004, 0.92))) {
    m.stats[key].onTarget++
    const assist = chance(0.78) ? pickAssister(m, key, shooter) : null
    scoreGoal(m, key, shooter, assist, 'open', xg)
    return
  }
  const r = rand()
  const x = Math.round(xg * 100) / 100
  if (r < 0.37) {
    m.stats[key].onTarget++
    m.stats[opp].saves++
    adjustRating(m, key, shooter, 0.1)
    if (gkPid) adjustRating(m, opp, gkPid, xg > 0.25 ? 0.4 : 0.18)
    addEvent(m, { type: 'save', side: key, pid: shooter, pid2: gkPid, text: say('saved', ctx), xg: x, outcome: 'save' })
  } else if (r < 0.58) {
    addEvent(m, { type: 'blocked', side: key, pid: shooter, text: say('blocked', ctx), xg: x, outcome: 'blocked' })
  } else if (xg > 0.3) {
    adjustRating(m, key, shooter, -0.25)
    const post = chance(0.32)
    addEvent(m, { type: 'chance', side: key, pid: shooter, text: say(post ? 'bigChancePost' : 'bigChance', ctx), xg: x, outcome: post ? 'post' : 'wide' })
  } else {
    addEvent(m, { type: 'off', side: key, pid: shooter, text: say('off', ctx), xg: x, outcome: 'wide' })
  }
}

function penalty(m, key) {
  const s = m.sides[key], opp = other(key)
  const fouled = pickShooter(m, key)
  // a veces el árbitro lo revisa en el monitor y rectifica
  if (chance(VAR.PEN_CHECK)) {
    const cancel = chance(VAR.PEN_CANCEL)
    const ctx = { ...ctxBase(m), team: s.name, player: nm(m, fouled) }
    addEvent(m, { type: 'var_check', side: key, pid: fouled, reason: 'penalty', text: say('varPen', ctx) })
    if (cancel) {
      addEvent(m, { type: 'var', side: key, pid: fouled, decision: 'annulled', reason: 'penalty', text: say('varPenNo', ctx) })
      return
    }
    addEvent(m, { type: 'var', side: key, pid: fouled, decision: 'confirmed', reason: 'penalty', text: '¡Penalti confirmado tras la revisión del VAR!' })
  }
  addEvent(m, { type: 'penalty_awarded', side: key, pid: fouled, text: say('penaltyAwarded', { ...ctxBase(m), team: s.name, player: nm(m, fouled) }) })
  // lanzador: el de mayor ATA*OVR sobre el campo
  const taker = [...s.onPitch].sort((a, b) => {
    const pa = m.players[a.pid], pb = m.players[b.pid]
    return (pb.ovr + (pb.attrs?.ATA ?? 50) * 0.5 + (pb.pos === 'DC' ? 6 : 0)) - (pa.ovr + (pa.attrs?.ATA ?? 50) * 0.5 + (pa.pos === 'DC' ? 6 : 0))
  })[0].pid
  m.stats[key].shots++
  m.stats[key].xg += 0.76
  const gkPid = keeperOf(m, opp)
  if (chance(0.77)) {
    m.stats[key].onTarget++
    scoreGoal(m, key, taker, null, 'penalty')
  } else {
    adjustRating(m, key, taker, -0.6)
    const outcome = pick(['save', 'save', 'save', 'post', 'over'])
    if (gkPid && outcome === 'save') adjustRating(m, opp, gkPid, 0.8)
    const tpl = outcome === 'save' ? 'penaltyMissed' : outcome === 'post' ? 'penaltyPost' : 'penaltyOver'
    addEvent(m, { type: 'penalty_missed', side: key, pid: taker, pid2: gkPid, important: true, outcome, xg: 0.76, text: say(tpl, { ...ctxBase(m), team: s.name, player: nm(m, taker), keeper: nm(m, gkPid) }) })
  }
}

function foul(m, key) {
  const s = m.sides[key], opp = other(key)
  if (!s.onPitch.length || !m.sides[opp].onPitch.length) return
  const fouler = weightedPick(s.onPitch, (sl) => FOUL_W[sl.role] ?? 1).pid
  const victim = weightedPick(m.sides[opp].onPitch, (sl) => (sl.role === 'PO' ? 0.05 : SHOOT_W[sl.role] ?? 1)).pid
  m.stats[key].fouls++
  adjustRating(m, key, fouler, -0.04)
  const ctx = { ...ctxBase(m), team: s.name, player: nm(m, fouler), victim: nm(m, victim) }
  const already = s.yellows[fouler] || 0
  if (chance(0.003)) return sendOff(m, key, fouler, 'red', ctx)
  if (chance(already ? 0.055 : 0.165)) {
    s.yellows[fouler] = already + 1
    m.stats[key].yellows++
    adjustRating(m, key, fouler, -0.35)
    if (already) return sendOff(m, key, fouler, 'second_yellow', ctx)
    addEvent(m, { type: 'yellow', side: key, pid: fouler, important: true, text: say('yellow', ctx) })
    return
  }
  if (chance(0.3)) addEvent(m, { type: 'foul', side: key, pid: fouler, pid2: victim, text: say('foul', ctx) })
}

function sendOff(m, key, pid, kind, ctx) {
  const s = m.sides[key]
  const slot = s.onPitch.find((x) => x.pid === pid)
  if (!slot) return
  m.stats[key].reds++
  adjustRating(m, key, pid, -1.6)
  s.sentOff.push(pid)
  s.left[pid] = m.minute
  s.onPitch = s.onPitch.filter((x) => x.pid !== pid)
  addEvent(m, { type: kind === 'red' ? 'red' : 'second_yellow', side: key, pid, important: true, text: say(kind === 'red' ? 'red' : 'secondYellow', ctx) })
  // Portero expulsado: entra el suplente o un defensa pasa a la portería
  if (slot.role === 'PO') {
    const benchGk = s.bench.find((b) => m.players[b].pos === 'PO' && !s.subs.some((x) => x.in === b))
    if (benchGk && s.subsUsed < MAX_SUBS) {
      const victim = [...s.onPitch].filter((x) => POS_GROUP[x.role] === 'FW' || POS_GROUP[x.role] === 'MF').sort((a, b) => m.players[a.pid].ovr - m.players[b.pid].ovr)[0]
      if (victim) {
        const vrole = victim.role
        doSub(m, key, victim.pid, benchGk, true)
        const ns = s.onPitch.find((x) => x.pid === benchGk)
        if (ns) { ns.role = 'PO'; ns.x = 50; ns.y = 92 }
        void vrole
      }
    } else if (s.onPitch.length) {
      const d = s.onPitch.find((x) => POS_GROUP[x.role] === 'DF') || s.onPitch[0]
      d.role = 'PO'; d.x = 50; d.y = 92
    }
  }
}

function corner(m, key) {
  m.stats[key].corners++
  if (chance(0.35)) addEvent(m, { type: 'corner', side: key, text: say('corner', { ...ctxBase(m), team: m.sides[key].name }) })
}
function offside(m, key) {
  const s = m.sides[key]
  const att = s.onPitch.filter((x) => POS_GROUP[x.role] === 'FW')
  if (!att.length) return
  const pid = att[randInt(0, att.length - 1)].pid
  m.stats[key].offsides++
  if (chance(0.5)) addEvent(m, { type: 'offside', side: key, pid, text: say('offside', { ...ctxBase(m), player: nm(m, pid) }) })
}

function injury(m, key, pid) {
  const s = m.sides[key]
  const inj = weightedPick(INJURIES, (i) => i.w)
  const days = randInt(inj.min, inj.max)
  s.injuries.push({ pid, name: inj.name, days, minute: m.minute, subbed: false })
  addEvent(m, { type: 'injury', side: key, pid, important: true, injury: inj.name, days, text: say('injury', { ...ctxBase(m), team: s.name, player: nm(m, pid), injury: inj.name.toLowerCase() }) })
  if (s.auto || s.autoSubs) {
    const best = bestBenchFor(m, key, s.onPitch.find((x) => x.pid === pid)?.role)
    if (best && canSub(m, key)) doSub(m, key, pid, best)
  } else {
    m.pendingInjury = { side: key, pid, name: inj.name, days }
  }
}

// ───────────────────────── Cambios ─────────────────────────
export function canSub(m, key, atHalfTime = false) {
  const s = m.sides[key]
  if (s.subsUsed >= MAX_SUBS) return false
  if (!atHalfTime && s.windowsUsed >= MAX_WINDOWS && s.lastWindowMinute !== m.minute) return false
  return true
}
export function subsInfo(m, key) {
  const s = m.sides[key]
  return { used: s.subsUsed, max: MAX_SUBS, windows: s.windowsUsed, maxWindows: MAX_WINDOWS }
}
function bestBenchFor(m, key, role) {
  const s = m.sides[key]
  const avail = s.bench.filter((b) => !s.subs.some((x) => x.in === b))
  if (!avail.length || !role) return null
  return avail.map((b) => ({ b, v: slotOvr(m.players[b], role) * (0.8 + 0.2 * (s.fitness[b] ?? 100) / 100) }))
    .sort((a, b) => b.v - a.v)[0].b
}

export function doSub(m, key, outPid, inPid, force = false) {
  const s = m.sides[key]
  const slot = s.onPitch.find((x) => x.pid === outPid)
  if (!slot || !s.bench.includes(inPid) || s.subs.some((x) => x.in === inPid)) return false
  const atHT = m.phase === 'half_time' || m.phase === 'pre_match'
  if (!force && !canSub(m, key, atHT)) return false
  if (s.subsUsed >= MAX_SUBS) return false
  if (!atHT && s.lastWindowMinute !== m.minute) { s.windowsUsed++; s.lastWindowMinute = m.minute }
  s.subsUsed++
  slot.pid = inPid
  s.entered[inPid] = m.minute
  s.left[outPid] = m.minute
  s.bench = s.bench.filter((b) => b !== inPid)
  s.subs.push({ out: outPid, in: inPid, minute: m.minute })
  const inj = s.injuries.find((i) => i.pid === outPid)
  if (inj) inj.subbed = true
  if (m.pendingInjury && m.pendingInjury.pid === outPid) m.pendingInjury = null
  addEvent(m, { type: 'sub', side: key, pid: inPid, pid2: outPid, important: true, text: say('sub', { ...ctxBase(m), team: s.name, in: nm(m, inPid), out: nm(m, outPid) }) })
  return true
}

export function setTactics(m, key, changes) {
  const s = m.sides[key]
  const before = { ...s.tactics, formation: s.formation }
  if (changes.formation && FORMATIONS[changes.formation] && changes.formation !== s.formation) {
    reassignFormation(m, key, changes.formation)
  }
  for (const k of ['mentality', 'style', 'pressing', 'defLine']) if (changes[k]) s.tactics[k] = changes[k]
  const diff = []
  if (before.formation !== s.formation) diff.push(s.formation)
  if (before.mentality !== s.tactics.mentality) diff.push('mentalidad ' + MENTALITIES[s.tactics.mentality].label.toLowerCase())
  if (before.style !== s.tactics.style) diff.push(STYLES[s.tactics.style].label.toLowerCase())
  if (before.pressing !== s.tactics.pressing) diff.push(PRESSING[s.tactics.pressing].label.toLowerCase())
  if (before.defLine !== s.tactics.defLine) diff.push(DEFLINES[s.tactics.defLine].label.toLowerCase())
  if (diff.length) addEvent(m, { type: 'tactic', side: key, text: say('tactic', { team: s.name, what: diff.join(', ') }) })
}

// Reasigna los jugadores en el campo a los huecos de la nueva formación (greedy por compatibilidad)
export function reassignFormation(m, key, formation) {
  const s = m.sides[key]
  const f = FORMATIONS[formation]
  const pids = s.onPitch.map((x) => x.pid)
  const slots = f.slots.map((sl) => ({ ...sl, pid: null }))
  // portero primero
  const order = [...slots.keys()].sort((a, b) => (slots[a].role === 'PO' ? -1 : 0) - (slots[b].role === 'PO' ? -1 : 0))
  const used = new Set()
  for (const i of order) {
    let best = null, bv = -1
    for (const pid of pids) {
      if (used.has(pid)) continue
      const v = compatOf(m.players[pid], slots[i].role) * 100 + m.players[pid].ovr / 10
      if (v > bv) { bv = v; best = pid }
    }
    if (best) { slots[i].pid = best; used.add(best) }
  }
  s.formation = formation
  s.onPitch = slots.filter((x) => x.pid).map(({ role, x, y, pid }) => ({ role, x, y, pid }))
}

// ───────────────────────── IA durante el partido ─────────────────────────
function aiManage(m, key) {
  const s = m.sides[key]
  if (!s.auto && !s.autoSubs) return
  const opp = other(key)
  const diff = m.score[key] - m.score[opp]
  const min = m.minute
  // Ajustes tácticos (solo la IA: con «cambios automáticos» el usuario sigue mandando en la táctica)
  if (s.auto && min >= 65 && !s.aiChanged.losing && diff < 0 && diff >= -2) {
    s.aiChanged.losing = true
    setTactics(m, key, { mentality: 'attacking' })
  }
  if (s.auto && min >= 78 && !s.aiChanged.winning && diff === 1) {
    s.aiChanged.winning = true
    setTactics(m, key, { mentality: 'defensive' })
  }
  // Ventanas de cambios
  const windows = [58 + (s.clubId % 5), 69 + (s.clubId % 4), 79 + (s.clubId % 3)]
  if (!windows.includes(min) || s.subsUsed >= MAX_SUBS || s.windowsUsed >= MAX_WINDOWS) return
  const n = min < 65 ? randInt(1, 2) : min < 75 ? randInt(1, 2) : Math.min(2, MAX_SUBS - s.subsUsed)
  for (let i = 0; i < n; i++) {
    if (s.subsUsed >= MAX_SUBS) break
    const cands = s.onPitch.filter((x) => x.role !== 'PO' && !s.subs.some((y) => y.in === x.pid))
    if (!cands.length) break
    let out
    if (diff < 0 && min >= 68) {
      out = cands.filter((x) => POS_GROUP[x.role] === 'DF' || x.role === 'MCD').sort((a, b) => s.fitness[a.pid] - s.fitness[b.pid])[0] || cands[0]
    } else {
      out = cands.sort((a, b) => (s.fitness[a.pid] + (s.yellows[a.pid] ? -8 : 0) + s.ratings[a.pid] * 3) - (s.fitness[b.pid] + (s.yellows[b.pid] ? -8 : 0) + s.ratings[b.pid] * 3))[0]
    }
    const role = diff < 0 && min >= 68 && (POS_GROUP[out.role] === 'DF' || out.role === 'MCD') ? 'DC' : out.role
    const best = bestBenchFor(m, key, role)
    if (!best) break
    if (role !== out.role) { out.role = role === 'DC' ? (out.role === 'MCD' ? 'MP' : out.role) : out.role }
    doSub(m, key, out.pid, best)
  }
}

// ───────────────────────── Avance del partido ─────────────────────────
function simMinute(m) {
  const xg = expectedGoals(m)
  const poss = possessionShare(m, xg.H, xg.A)
  m.stats.home.possSum += poss; m.stats.home.possN++
  m.stats.away.possSum += 100 - poss; m.stats.away.possN++
  // Gestión del marcador: quien gana por la mínima se repliega, quien pierde arriesga;
  // con empate en el tramo final ambos equipos asumen menos riesgos.
  const diff = m.score.home - m.score.away
  if (m.minute >= 70 && Math.abs(diff) === 1) {
    const lead = diff > 0 ? 'home' : 'away'
    xg[lead] *= 0.86
    xg[other(lead)] *= 1.12
  } else if (m.minute >= 78 && diff === 0) {
    xg.home *= 0.88
    xg.away *= 0.88
  }
  for (const key of ['home', 'away']) {
    const lam = xg[key]
    const s = m.sides[key]
    const shotsExp = clamp(5 + 7.5 * Math.pow(lam / 1.3, 0.7), 3, 24)
    if (chance(shotsExp / 90)) shot(m, key, lam / shotsExp)
    if (chance(0.0024 * clamp(lam / 1.3, 0.5, 1.8))) penalty(m, key)
    if (chance((2.2 + 3.2 * lam / 1.3) / 90)) corner(m, key)
    const foulRate = 11.5 + (s.tactics.pressing === 'high_press' ? 3 : 0) + (s.tactics.pressing === 'low_block' ? -1 : 0)
    if (chance(foulRate / 90)) foul(m, key)
    if (chance(2.1 / 90)) offside(m, key)
    // cansancio
    const t = s.tactics
    const fat = 0.3 + PRESSING[t.pressing].fatigue + STYLES[t.style].fatigue + (t.mentality === 'attacking' ? 0.03 : 0)
    for (const sl of s.onPitch) {
      const p = m.players[sl.pid]
      const age = p.age || 26
      const f = fat + (age >= 32 ? 0.05 : 0) + (sl.role === 'PO' ? -0.2 : 0) + (rand() - 0.5) * 0.08
      s.fitness[sl.pid] = clamp((s.fitness[sl.pid] ?? 100) - f, 20, 100)
      if (!s.injuries.some((i) => i.pid === sl.pid) && chance(0.000105 * (1 + (100 - s.fitness[sl.pid]) / 55))) injury(m, key, sl.pid)
    }
  }
  // Comentario ambiental (el comentarista no se calla: una frase cada pocos minutos según el dominio)
  if (m.minute % 4 === 0 && chance(0.6) && !m.events.some((e) => e.minute >= m.minute - 1 && e.text && e.type !== 'flow')) {
    const ph = poss
    const late = m.minute >= 82
    const losing = m.score.home < m.score.away ? m.sides.home.name : m.score.away < m.score.home ? m.sides.away.name : null
    const ctx = { ...ctxBase(m), team: late && losing ? losing : ph > 50 ? m.sides.home.name : m.sides.away.name }
    addEvent(m, { type: 'flow', side: Math.abs(ph - 50) > 5 ? (ph > 50 ? 'home' : 'away') : undefined, text: late && chance(0.6) ? say('flowLate', ctx) : Math.abs(ph - 50) > 5 ? say('flowHome', ctx) : say('flowEven', ctx) })
  }
  aiManage(m, 'home')
  aiManage(m, 'away')
}

export function displayMinute(m) {
  if (m.phase === 'first_half' && m.minute > 45) return `45+${m.minute - 45}`
  if (m.phase === 'penalties') return 'PEN'
  if ((m.phase === 'second_half' || (m.phase === 'full_time' && !m.extraPlayed)) && m.minute > 90) return `90+${m.minute - 90}`
  return String(m.minute)
}
export function eventMinuteLabel(e) {
  if (e.phase === 'penalties') return 'PEN'
  if (e.phase === 'first_half' && e.minute > 45) return `45+${e.minute - 45}'`
  if ((e.phase === 'second_half' || e.phase === 'full_time') && e.minute > 90) return `90+${e.minute - 90}'`
  return `${e.minute}'`
}
export function timelineProgress(m) {
  if (m.phase === 'pre_match') return 0
  if (m.phase === 'first_half') return (Math.min(m.minute, 45) / 90) * 100
  if (m.phase === 'half_time') return 50
  if (m.phase === 'second_half') return (Math.min(m.minute, 90) / 90) * 100
  return 100
}

// Avanza un minuto. Devuelve el nuevo estado de fase.
export function tick(m) {
  if (m.finished) return m.phase
  if (m.phase === 'pre_match') {
    m.phase = 'first_half'
    addEvent(m, { type: 'kickoff', important: false, text: say('kickoff', ctxBase(m)) })
    return m.phase
  }
  if (m.phase === 'half_time') return m.phase
  if (m.phase === 'penalties') { shootoutKick(m); return m.phase }
  m.minute++
  if (m.pendingVar) resolveVar(m)
  simMinute(m)
  if (m.phase === 'first_half') {
    if (m.minute === 45 && m.stoppage1 > 0) addEvent(m, { type: 'stoppage', text: say('stoppage', { n: m.stoppage1 }) })
    if (m.minute >= 45 + m.stoppage1) {
      if (m.pendingVar) resolveVar(m)
      m.phase = 'half_time'
      addEvent(m, { type: 'half_time', text: say('halfTime', { ...ctxBase(m), hs: m.score.home, as: m.score.away }) })
      // descanso: recuperan algo de energía
      for (const k of ['home', 'away']) for (const sl of m.sides[k].onPitch) m.sides[k].fitness[sl.pid] = clamp(m.sides[k].fitness[sl.pid] + 4, 0, 100)
    }
  } else if (m.phase === 'second_half') {
    if (m.minute === 90 && m.stoppage2 > 0) addEvent(m, { type: 'stoppage', text: say('stoppage', { n: m.stoppage2 }) })
    if (m.minute >= 90 + m.stoppage2) {
      if (m.pendingVar) resolveVar(m)
      if (m.koResolved && aggregateTied(m)) {
        m.score90 = [m.score.home, m.score.away]
        if (m.ko === 'pk') startShootout(m)
        else { m.extraPlayed = true; m.minute = 90; m.phase = 'extra_first'; addEvent(m, { type: 'extra_start', text: '¡Comienza la prórroga!' }) }
      } else finish(m)
    }
  } else if (m.phase === 'extra_first' && m.minute >= 105) {
    if (m.pendingVar) resolveVar(m)
    m.phase = 'extra_second'
    addEvent(m, { type: 'extra_half', text: 'Descanso de la prórroga. Comienza la segunda parte.' })
  } else if (m.phase === 'extra_second' && m.minute >= 120) {
    if (m.pendingVar) resolveVar(m)
    if (m.ko === 'pens' && aggregateTied(m)) startShootout(m)
    else finish(m)
  }
  return m.phase
}

function aggregateTied(m) {
  const a = m.aggregate || [0, 0]
  return m.score.home + a[0] === m.score.away + a[1]
}

function startShootout(m) {
  m.phase = 'penalties'
  m.shootout = { score: [0, 0], kicks: [] }
  addEvent(m, { type: 'shootout_start', text: '¡La eliminatoria se decide en los penaltis!' })
}

function shootoutKick(m) {
  const sh = m.shootout
  const side = sh.kicks.length % 2, key = side ? 'away' : 'home'
  const slots = m.sides[key].onPitch
  const ownKicks = sh.kicks.filter((k) => k.side === side).length
  const ordered = [...slots].sort((a, b) => (m.players[b.pid].attrs?.ATA ?? 50) - (m.players[a.pid].attrs?.ATA ?? 50))
  const pid = ordered.length ? ordered[ownKicks % ordered.length].pid : null
  const player = m.players[pid]
  const converted = chance(clamp(0.74 + ((player?.ovr ?? 70) - 70) * 0.004, 0.6, 0.86))
  if (converted) sh.score[side]++
  sh.kicks.push({ side, pid, converted })
  addEvent(m, { type: 'shootout_kick', side: key, pid, converted, shootoutScore: [...sh.score], important: true, text: `${nm(m, pid) || m.sides[key].name}: ${converted ? '¡gol!' : '¡fallado!'} · Penaltis ${sh.score[0]}-${sh.score[1]}` })
  const nh = sh.kicks.filter((k) => k.side === 0).length, na = sh.kicks.length - nh
  const [h, a] = sh.score
  if ((nh <= 5 && na <= 5 && (h > a + (5 - na) || a > h + (5 - nh))) || (nh >= 5 && na >= 5 && nh === na && h !== a)) finish(m)
}

export function startSecondHalf(m) {
  if (m.phase !== 'half_time') return
  m.phase = 'second_half'
  m.minute = 45
  addEvent(m, { type: 'second_half', text: say('secondHalf', ctxBase(m)) })
  // Cambios de la IA en el descanso si va perdiendo
  for (const key of ['home', 'away']) {
    const s = m.sides[key]
    if (!s.auto) continue
    if (m.score[key] < m.score[other(key)] && chance(0.5)) {
      const out = [...s.onPitch].filter((x) => x.role !== 'PO').sort((a, b) => s.ratings[a.pid] - s.ratings[b.pid])[0]
      const best = out && bestBenchFor(m, key, out.role)
      if (best) { m.phase = 'half_time'; doSub(m, key, out.pid, best); m.phase = 'second_half' }
    }
  }
}

function finish(m) {
  m.phase = 'full_time'
  m.finished = true
  const hs = m.score.home, as = m.score.away
  // Ajuste final de notas
  for (const key of ['home', 'away']) {
    const s = m.sides[key]
    const opp = other(key)
    const won = m.score[key] > m.score[opp], lost = m.score[key] < m.score[opp]
    const cleanSheet = m.score[opp] === 0
    const end = m.minute
    for (const pid of Object.keys(s.ratings)) {
      if (!(pid in s.entered)) continue
      const mins = (s.left[pid] ?? end) - s.entered[pid]
      let r = s.ratings[pid] + (won ? 0.35 : lost ? -0.25 : 0.05) + (rand() - 0.5) * 0.5
      const p = m.players[pid]
      const g = POS_GROUP[p.pos]
      if (cleanSheet && mins >= 60 && (g === 'GK' || g === 'DF')) r += g === 'GK' ? 0.6 : 0.4
      if (mins < 25) r = 6 + (r - 6) * 0.5
      s.ratings[pid] = Math.round(clamp(r, 3, 10) * 10) / 10
    }
    const st = m.stats[key]
    const possN = st.possN || 1
    st.possession = Math.round(st.possSum / possN)
    st.passes = Math.round(st.possession * 9.3 * (0.92 + rand() * 0.16) * (s.tactics.style === 'possession' ? 1.12 : s.tactics.style === 'direct' ? 0.86 : 1))
  }
  m.stats.away.possession = 100 - m.stats.home.possession
  addEvent(m, { type: 'full_time', text: say('fullTime', { ...ctxBase(m), hs, as }) })
  m.summary = matchSummary({ home: m.sides.home.name, away: m.sides.away.name, hs, as, venue: m.venue })
  if (m.shootout) { const [h, a] = m.shootout.score; m.summary += ` ${h > a ? m.sides.home.name : m.sides.away.name} gana la tanda de penaltis por ${h}-${a}.` }
}

export function liveStats(m) {
  const out = {}
  for (const k of ['home', 'away']) {
    const st = m.stats[k]
    out[k] = { ...st, possession: st.possession ?? (st.possN ? Math.round(st.possSum / st.possN) : 50) }
  }
  if (!m.finished && m.stats.home.possN) out.away.possession = 100 - out.home.possession
  return out
}

// El ayudante cambia al lesionado que esperaba sustitución (con «cambios automáticos»)
export function autoInjurySub(m, key) {
  const pi = m.pendingInjury
  if (!pi || pi.side !== key) return false
  const s = m.sides[key]
  const slot = s.onPitch.find((x) => x.pid === pi.pid)
  const best = slot && bestBenchFor(m, key, slot.role)
  const ok = !!(best && doSub(m, key, pi.pid, best, true))
  m.pendingInjury = null
  return ok
}

export function skipToHalfTime(m) {
  while (!m.finished && m.phase !== 'half_time' && !(m.pendingInjury && !m.sides[m.pendingInjury.side].auto && !m.sides[m.pendingInjury.side].autoSubs)) tick(m)
}
export function simulateToEnd(m, { autoUser = true } = {}) {
  let guard = 0
  while (!m.finished && guard++ < 400) {
    if (m.pendingInjury) {
      const k = m.pendingInjury.side
      if (autoUser || m.sides[k].auto) {
        const s = m.sides[k]
        const slot = s.onPitch.find((x) => x.pid === m.pendingInjury.pid)
        const best = slot && bestBenchFor(m, k, slot.role)
        if (best && canSub(m, k)) doSub(m, k, m.pendingInjury.pid, best, true)
        m.pendingInjury = null
      } else break
    }
    if (m.phase === 'half_time') startSecondHalf(m)
    else tick(m)
  }
}

// Simulación completa (partidos de la IA / modo rápido)
export function simulateMatch(opts) {
  const m = createMatch(opts)
  m.sides.home.auto = true
  m.sides.away.auto = true
  simulateToEnd(m)
  return m
}

export function mvpOf(m) {
  let best = null
  for (const k of ['home', 'away']) {
    const s = m.sides[k]
    for (const pid of Object.keys(s.ratings)) {
      if (!(pid in s.entered)) continue
      if (!best || s.ratings[pid] > best.r) best = { pid: Number(pid), r: s.ratings[pid], side: k }
    }
  }
  return best
}

// Resumen compacto para guardar en el calendario y procesar estadísticas
export function matchResult(m) {
  const res = { hs: m.score.home, as: m.score.away, sides: {}, events: [], mvp: mvpOf(m), summary: m.summary, koResolved: !!m.koResolved }
  if (m.extraPlayed) { res.et = 1; res.hs90 = m.score90[0]; res.as90 = m.score90[1] }
  if (m.shootout) { res.pens = [...m.shootout.score]; res.shootout = m.shootout.kicks.map((k) => ({ ...k })) }
  for (const k of ['home', 'away']) {
    const s = m.sides[k]
    const end = m.minute
    const minutes = {}
    for (const pid of Object.keys(s.entered)) minutes[pid] = Math.max(1, (s.left[pid] ?? end) - s.entered[pid])
    const ratings = {}
    for (const pid of Object.keys(minutes)) ratings[pid] = s.ratings[pid]
    const st = liveStats(m)[k]
    res.sides[k] = {
      clubId: s.clubId, formation: s.formation, tactics: s.tactics, minutes, ratings,
      starters: Object.keys(s.entered).filter((p) => s.entered[p] === 0).map(Number),
      goals: s.goals, yellows: Object.entries(s.yellows).map(([pid, n]) => ({ pid: Number(pid), n })),
      reds: s.sentOff.map((pid) => ({ pid, second: (s.yellows[pid] || 0) >= 2 })),
      injuries: s.injuries.map((i) => ({ pid: i.pid, name: i.name, days: i.days })),
      fitness: Object.fromEntries(Object.keys(minutes).map((pid) => [pid, Math.round(s.fitness[pid])])),
      stats: { possession: st.possession, shots: st.shots, onTarget: st.onTarget, xg: Math.round(st.xg * 100) / 100, corners: st.corners, fouls: st.fouls, yellows: st.yellows, reds: st.reds, offsides: st.offsides, saves: st.saves, passes: st.passes },
      subs: s.subs,
    }
  }
  res.events = m.events.filter((e) => e.important).map((e) => ({ minute: e.minute, phase: e.phase, type: e.type, side: e.side, pid: e.pid, pid2: e.pid2, penalty: e.penalty || undefined, injury: e.injury, converted: e.converted, shootoutScore: e.shootoutScore, days: e.type === 'injury' ? e.days : undefined, decision: e.decision, reason: e.reason }))
  return res
}

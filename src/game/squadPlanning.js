import { POS_GROUP } from './constants'

// Tamaño de plantilla y disponibilidad importan más que fichar una posición al azar.
export const GROUP_TARGET = { GK: 2, DF: 7, MF: 6, FW: 4 }
export const GROUP_MIN = { GK: 2, DF: 5, MF: 4, FW: 3 }
const GROUPS = ['GK', 'DF', 'MF', 'FW']
export function squadNeeds(squad) {
  const out = {}
  const all = squad.filter(p => !p.sold && POS_GROUP[p.pos])
  const ratings = all.filter(p => POS_GROUP[p.pos] !== 'GK').map(p => p.ovr || 0).sort((a,b) => b-a)
  const level = ratings.slice(0, 10).reduce((a,b) => a+b, 0) / Math.max(1, Math.min(10, ratings.length))
  for (const g of GROUPS) {
    const players = all.filter(p => POS_GROUP[p.pos] === g)
    const available = players.filter(p => !p.injury && !(p.susp > 0))
    const sorted = players.map(p => p.ovr || 0).sort((a,b)=>b-a)
    const benchmark = sorted[Math.min(g === 'GK' ? 0 : 2, sorted.length - 1)] ?? level - 8
    const missing = Math.max(0, GROUP_TARGET[g] - players.length)
    const urgent = Math.max(0, GROUP_MIN[g] - players.length)
    const availableGap = Math.max(0, (g === 'GK' ? 1 : g === 'DF' ? 4 : 3) - available.length)
    out[g] = { count: players.length, missing, urgent, score: 1 + missing * 3 + urgent * 8 + availableGap * 2 + Math.max(0, level - benchmark - 2) * 0.35 }
  }
  return out
}
export function chooseNeededGroup(squad, rng = Math.random) {
  const n = squadNeeds(squad)
  const urgent = GROUPS.filter(g => n[g].urgent > 0)
  const eligible = urgent.length ? urgent : GROUPS
  const total = eligible.reduce((sum,g)=>sum+n[g].score,0)
  let r = rng() * total
  for (const g of eligible) { r -= n[g].score; if (r < 0) return g }
  return eligible[eligible.length-1]
}
export function canSparePlayer(squad, player) {
  const group = POS_GROUP[player.pos]
  return !!group && squad.filter(p => !p.sold && POS_GROUP[p.pos] === group).length > GROUP_MIN[group]
}
// Sueldo estimado prorrateado desde el ascenso: evita operaciones de negocio por debajo del coste registrado.
export function academyBusinessFloor(player, date) {
  const a = player?.academyBusiness
  if (!a || a.club !== player.club) return 0
  const start = Date.parse(`${a.date}T00:00:00Z`), end = Date.parse(`${date}T00:00:00Z`)
  const days = Number.isFinite(start) && Number.isFinite(end) ? Math.max(0, (end-start)/86400000) : 0
  const expense = a.fee + Math.max(a.wage || 0, player.wage || 0) * days / 365
  return Math.ceil((expense + Math.max(1000, expense * 0.05)) / 1000) * 1000
}
export function bestAcademyCandidate(candidates, squad) {
  const needs = squadNeeds(squad)
  return candidates.slice().sort((a,b) => {
    const score = p => (p.pot?.[1] ?? p.ovr) * 0.65 + p.ovr * 0.35 + Math.min(12, (needs[POS_GROUP[p.pos]]?.score || 0) * 0.4)
    return score(b)-score(a) || b.ovr-a.ovr
  })[0] || null
}
const ROLE_TARGET = { PO:2, CT:4, LI:2, LD:2, MCD:2, MC:3, MI:1, MD:1, MP:1, EI:1, ED:1, DC:2, SD:1 }
export function roleNeedWeight(squad, player) {
  const target = ROLE_TARGET[player.pos] || 1
  const count = squad.filter(p => !p.sold && (p.pos === player.pos || p.sec?.includes(player.pos))).length
  return count < target ? 1 + Math.min(2, (target - count) * 0.75) : 1
}

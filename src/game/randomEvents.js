// Sucesos ficticios de la partida: un intento por club y mes, con probabilidad moderada e independiente.
// Las historias son mecánicas del juego, nunca informaciones reales sobre los jugadores o clubes.
const INJURIES = [
  ['Esguince de tobillo', 'una mala caída en un entrenamiento', 9, 25],
  ['Sobrecarga muscular', 'una sobrecarga durante una sesión física', 5, 14],
  ['Contusión en la rodilla', 'un choque fortuito en un entrenamiento', 6, 18],
  ['Esguince de muñeca', 'una caída accidental fuera del campo', 7, 21],
  ['Molestias en la espalda', 'un mal gesto durante el calentamiento', 5, 16],
  ['Distensión muscular', 'una carrera en el entrenamiento', 10, 28],
  ['Golpe en el pie', 'un pequeño accidente doméstico', 4, 12],
  ['Dolencia estomacal', 'una indisposición repentina', 3, 8],
]
const DISCIPLINE = [
  ['protestas e insultos al árbitro', 2, 3],
  ['un golpe a la pantalla del VAR', 2, 3],
  ['conducta antideportiva en el túnel de vestuarios', 1, 2],
  ['una discusión con el cuerpo arbitral', 1, 2],
  ['un incidente disciplinario en un partido anterior', 1, 3],
]
const PROGRESS = ['una gran semana de entrenamientos', 'un trabajo individual de técnica', 'su excelente adaptación táctica', 'un plan físico personalizado', 'la confianza recuperada en los entrenamientos', 'el trabajo con un especialista']
const POSITIVE_FIN = ['un nuevo patrocinio', 'una aportación extraordinaria de los propietarios', 'un acuerdo comercial inesperado', 'una campaña de socios especialmente exitosa', 'un contrato de patrocinio regional']
const NEGATIVE_FIN = ['una reparación urgente del estadio', 'un gasto inesperado de mantenimiento', 'la cancelación de un patrocinio', 'una multa administrativa', 'una obra imprevista en las instalaciones']
const FAC_UP = ['una inversión externa', 'una reforma de las instalaciones', 'una colaboración con especialistas', 'una donación para modernizar el club']
const FAC_DOWN = ['problemas de mantenimiento', 'daños en las instalaciones', 'una reforma pendiente', 'la salida de personal especializado']
const MORALE = ['una actividad de grupo', 'una charla con el cuerpo técnico', 'un encuentro con la afición', 'un buen ambiente en el vestuario']
const pick = (a, rng) => a[Math.min(a.length - 1, Math.floor(rng() * a.length))]
const integer = (a, b, rng) => a + Math.floor(rng() * (b - a + 1))
const chance = (rng, n) => rng() < n
const WEIGHTS = [ ['injury', 23], ['suspension', 11], ['progress', 18], ['facility', 13], ['finance', 23], ['morale', 9], ['gem', 3] ]
export function randomEventKind(rng = Math.random) {
  let n = rng() * WEIGHTS.reduce((x, e) => x + e[1], 0)
  for (const [kind, w] of WEIGHTS) { n -= w; if (n < 0) return kind }
  return 'morale'
}
// Las dependencias se inyectan para probar cada efecto sin acoplar el módulo al motor de carrera.
export function applyRandomEvent(st, c, kind, h, rng = Math.random) {
  const squad = () => h.squad(st, c.id)
  let title, body, pid = null
  if (kind === 'injury') {
    const pool = squad().filter(p => !p.injury && !(p.susp > 0) && !p.sold)
    if (!pool.length) return null
    const p = pick(pool, rng), [name, cause, lo, hi] = pick(INJURIES, rng), days = integer(lo, hi, rng)
    p.injury = { name, cause, days, total: days }; h.markActive(st, p); pid = p.id
    title = `${p.name}, baja inesperada`; body = `${p.name} sufre ${name.toLowerCase()} por ${cause}. Estará de baja aproximadamente ${days} días.`
  } else if (kind === 'suspension') {
    const pool = squad().filter(p => !p.injury && !(p.susp > 0) && !p.sold)
    if (!pool.length) return null
    const p = pick(pool, rng), [cause, lo, hi] = pick(DISCIPLINE, rng), games = integer(lo, hi, rng)
    p.susp = (p.susp || 0) + games; p.suspDetail = cause; pid = p.id
    title = `${p.name}, sancionado`; body = `${p.name} recibe ${games} ${games === 1 ? 'partido de sanción' : 'partidos de sanción'} por ${cause}.`
  } else if (kind === 'progress') {
    const pool = squad().filter(p => !p.sold && p.ovr < Math.min(95, p.pot?.[1] ?? 95))
    if (!pool.length) return null
    const p = pick(pool, rng), before = p.ovr, delta = Math.min(integer(1, 2, rng), (p.pot?.[1] ?? 95) - before, 95 - before)
    p.ovr += delta; h.updatePlayer(st, p, delta); pid = p.id
    title = `${p.name} mejora`; body = `${p.name} progresa gracias a ${pick(PROGRESS, rng)}: su media pasa de ${before} a ${p.ovr}.`
  } else if (kind === 'facility') {
    if (!c.fac) return null
    const up = chance(rng, 0.55), keys = ['train', 'youth'].filter(k => up ? c.fac[k] < 10 : c.fac[k] > 1)
    if (!keys.length) return null
    const key = pick(keys, rng), before = c.fac[key]; c.fac[key] += up ? 1 : -1
    const label = key === 'train' ? 'Entrenamiento' : 'Cantera'
    title = `${label} ${up ? 'mejora' : 'retrocede'}`; body = `${label} pasa de ${before} a ${c.fac[key]} estrellas por ${pick(up ? FAC_UP : FAC_DOWN, rng)}.`
  } else if (kind === 'finance') {
    const up = chance(rng, 0.58), scale = h.scale(c.league)
    const amount = h.round(scale * (up ? 1.2 + rng() * 2.8 : 0.3 + rng() * 0.9))
    const delta = up ? amount : -Math.min(Math.max(0, c.transferBudget || 0), amount)
    if (!delta) return null
    c.transferBudget = (c.transferBudget || 0) + delta
    const reason = pick(up ? POSITIVE_FIN : NEGATIVE_FIN, rng)
    title = up ? 'Ingreso extraordinario' : 'Gasto imprevisto'
    body = `${up ? 'El club recibe' : 'El club paga'} ${h.money(Math.abs(delta))} por ${reason}. El presupuesto de fichajes ${up ? 'aumenta' : 'disminuye'}.`
    h.finance(st, c, delta, title)
  } else if (kind === 'gem') {
    const p = h.makeGem(st, c, rng)
    if (!p) return null
    pid = p.id; title = 'Una joya aparece en la cantera'
    body = `${p.name}, ${p.age} años, destaca en la cantera: media ${p.ovr} y potencial ${p.pot[0]}-${p.pot[1]}.${c.id === st.clubId ? ' Ya puedes verlo y decidir si lo subes en Instalaciones.' : ' El club lo incorpora a su plantilla.'}`
  } else if (kind === 'morale') {
    const pool = squad().filter(p => !p.sold && (p.morale ?? 70) < 96)
    if (!pool.length) return null
    const p = pick(pool, rng); p.morale = Math.min(100, (p.morale ?? 70) + integer(4, 10, rng)); pid = p.id
    title = `${p.name} recupera la confianza`; body = `La moral de ${p.name} mejora tras ${pick(MORALE, rng)}.`
  } else return null
  const event = { date: st.date, season: st.seasonYear, kind, title, body, ...(pid != null ? { pid } : {}) }
  c.randomEvents = [event, ...(c.randomEvents || []).filter(e => eventInSeason(e, st.seasonYear))]
  h.notify(st, c, event)
  return event
}
// Cada club tiene un día estable distinto cada mes; las oportunidades y efectos son aleatorios.
export function randomEventsDay(st, hooks, rng = Math.random) {
  if (!st?.date || st.randomEventsLastDate === st.date || st.seasonOver) return 0
  st.randomEventsLastDate = st.date
  const month = Number(st.date.slice(5, 7)), day = Number(st.date.slice(8, 10)), year = Number(st.date.slice(0, 4))
  if (day > 28) return 0
  let count = 0
  for (const c of Object.values(st.clubs)) {
    if (!c.league || c.nt || c.guest || !Number.isFinite(Number(c.id))) continue
    const slot = (((Number(c.id) * 2654435761 + (year * 12 + month) * 2246822519) >>> 0) % 28) + 1
    if (slot !== day || !chance(rng, 0.2)) continue
    if (applyRandomEvent(st, c, randomEventKind(rng), hooks, rng)) count++
  }
  return count
}

// También acepta sucesos de partidas antiguas, anteriores a la etiqueta de temporada.
export function eventInSeason(event, year) {
  if (!event || !Number.isFinite(Number(year))) return false
  if (event.season != null) return Number(event.season) === Number(year)
  return typeof event.date === 'string' && event.date >= `${year}-07-01` && event.date < `${Number(year) + 1}-07-01`
}
export function pruneSeasonEvents(st) {
  if (!st?.clubs || !Number.isFinite(Number(st.seasonYear))) return
  for (const c of Object.values(st.clubs)) if (Array.isArray(c.randomEvents)) c.randomEvents = c.randomEvents.filter(e => eventInSeason(e, st.seasonYear))
  if (Array.isArray(st.pendingClubEvents)) st.pendingClubEvents = st.pendingClubEvents.filter(e => eventInSeason(e, st.seasonYear) && e.clubId === st.clubId)
  const isRandom = e => e?.randomEvent || e?.body?.includes('Suceso ficticio generado durante la partida.')
  for (const key of ['news', 'inbox']) if (Array.isArray(st[key])) st[key] = st[key].filter(e => !isRandom(e) || eventInSeason(e, st.seasonYear))
}

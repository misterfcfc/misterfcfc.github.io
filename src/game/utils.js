import { currentLocale } from '../lib/interfaceTranslations'
import { MONTHS, MONTHS_SHORT, WEEKDAYS, WEEKDAYS_SHORT } from './constants'

// ───────────── Aleatoriedad ─────────────
export const rand = Math.random
export const randInt = (a, b) => Math.floor(rand() * (b - a + 1)) + a
export const chance = (p) => rand() < p
export const pick = (arr) => arr[Math.floor(rand() * arr.length)]
export function weightedPick(items, weightFn) {
  let total = 0
  const ws = items.map((it) => { const w = Math.max(0, weightFn(it)); total += w; return w })
  if (total <= 0) return items[Math.floor(rand() * items.length)]
  let r = rand() * total
  for (let i = 0; i < items.length; i++) { r -= ws[i]; if (r <= 0) return items[i] }
  return items[items.length - 1]
}
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
export function poisson(lambda) {
  const L = Math.exp(-lambda); let k = 0; let p = 1
  do { k++; p *= rand() } while (p > L)
  return k - 1
}
// Aleatorio con semilla (mulberry32): decisiones repetibles, como la rotación de la CPU para un partido concreto
// (la previa enseña el mismo once que luego sale al campo)
export function hashStr(str) {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) }
  return h >>> 0
}
export function seeded(seed) {
  let a = (typeof seed === 'string' ? hashStr(seed) : seed) >>> 0
  return () => {
    a = (a + 0x6D2B79F5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
export function uid(prefix = 'id') {
  return prefix + '-' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4)
}

// ───────────── Dinero ─────────────
export function money(v, opts = {}) {
  const sign = v < 0 ? '-' : (opts.plus && v > 0 ? '+' : '')
  const a = Math.abs(v || 0)
  let s
  if (a >= 1e9) s = (a / 1e9).toFixed(2).replace('.', ',') + ' mil M'
  else if (a >= 1e8) s = Math.round(a / 1e6) + 'M'
  else if (a >= 1e6) s = trimZero((a / 1e6).toFixed(a >= 1e7 ? 1 : 2)) + 'M'
  else if (a >= 1e3) s = Math.round(a / 1e3) + 'K'
  else s = String(Math.round(a))
  return sign + '€' + s
}
function trimZero(s) { return s.replace(/\.?0+$/, '').replace('.', ',') }
export const fmtInt = (n) => Math.round(n || 0).toLocaleString(currentLocale())

// ───────────── Fechas (ISO yyyy-mm-dd) ─────────────
export function parseISO(s) { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)) }
export function toISO(dt) { return dt.toISOString().slice(0, 10) }
export function addDays(s, n) { const d = parseISO(s); d.setUTCDate(d.getUTCDate() + n); return toISO(d) }
export function daysBetween(a, b) { return Math.round((parseISO(b) - parseISO(a)) / 86400000) }
export function fmtDateLong(s) { const d = parseISO(s); return currentLocale() === 'es-ES' ? `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}` : new Intl.DateTimeFormat(currentLocale(), { day:'numeric', month:'long', year:'numeric', timeZone:'UTC' }).format(d) }
export function fmtDateHeader(s) { return fmtDateLong(s).toUpperCase() }
export function fmtDateShort(s) { const d = parseISO(s); return currentLocale() === 'es-ES' ? `${d.getUTCDate()} ${MONTHS_SHORT[d.getUTCMonth()]}` : new Intl.DateTimeFormat(currentLocale(), { day:'numeric', month:'short', timeZone:'UTC' }).format(d) }
export function fmtWeekday(s, short = true) { const d = parseISO(s); return currentLocale() === 'es-ES' ? (short ? WEEKDAYS_SHORT : WEEKDAYS)[d.getUTCDay()] : new Intl.DateTimeFormat(currentLocale(), { weekday:short ? 'short' : 'long', timeZone:'UTC' }).format(d) }
export function fmtDateWeek(s) { return `${capitalize(fmtWeekday(s))} ${fmtDateShort(s)}` }
export const capitalize = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s)
// ───────────── Lesiones: qué tiene y cuánto le queda ─────────────
// «5 días», «2 semanas», «3 meses»
export function spanText(days) {
  const d = Math.max(1, Math.round(days || 0))
  if (d === 1) return '1 día'
  if (d < 12) return `${d} días`
  if (d < 56) { const w = Math.round(d / 7); return `${w} semana${w > 1 ? 's' : ''}` }
  const m = Math.round(d / 30.4)
  return `${m} mes${m > 1 ? 'es' : ''}`
}
// «Vuelve mañana» / «Vuelve en 2 semanas»
export function injuryLeft(inj) {
  if (!inj) return ''
  const d = Math.max(1, Math.round(inj.days || 0))
  return d === 1 ? 'Vuelve mañana' : `Vuelve en ${spanText(d)}`
}
// fecha prevista del alta («12 dic»)
export function injuryReturn(inj, today) {
  if (!inj || !today) return ''
  return fmtDateShort(addDays(today, Math.max(1, Math.round(inj.days || 0))))
}
// parte médico en una línea: «Rotura fibrilar · vuelve en 2 semanas»
export function injuryLine(inj) {
  if (!inj) return ''
  return `${inj.name}${inj.cause ? ` por ${inj.cause}` : ''} · ${injuryLeft(inj).toLowerCase()}`
}
// progreso de la recuperación (0-1), si se conoce la duración total
export function injuryProgress(inj) {
  if (!inj || !inj.total) return null
  return clamp(1 - inj.days / inj.total, 0, 1)
}
export function ageAt(birth, dateISO) {
  const b = parseISO(birth), d = parseISO(dateISO)
  let a = d.getUTCFullYear() - b.getUTCFullYear()
  const m = d.getUTCMonth() - b.getUTCMonth()
  if (m < 0 || (m === 0 && d.getUTCDate() < b.getUTCDate())) a--
  return a
}
export function seasonOf(dateISO) {
  const d = parseISO(dateISO); const y = d.getUTCFullYear(); const m = d.getUTCMonth() + 1
  const start = m >= 7 ? y : y - 1
  return `${start}/${String((start + 1) % 100).padStart(2, '0')}`
}
// Ventanas de fichajes genéricas para cualquier año (verano 1 jul – 1 sep, invierno 2 ene – 1 feb)
export function windowsOfYear(y) {
  return [
    { from: `${y}-01-02`, to: `${y}-02-01`, label: 'Mercado de invierno', kind: 'winter', year: y },
    { from: `${y}-07-01`, to: `${y}-09-01`, label: 'Mercado de verano', kind: 'summer', year: y },
  ]
}
export function windowsForSeason(seasonYear) {
  return [windowsOfYear(seasonYear)[1], windowsOfYear(seasonYear + 1)[0], windowsOfYear(seasonYear + 1)[1]]
}
export function windowAt(dateISO) {
  const y = Number(String(dateISO).slice(0, 4))
  return windowsOfYear(y).find((w) => dateISO >= w.from && dateISO <= w.to) || null
}
export function nextWindow(dateISO) {
  const y = Number(String(dateISO).slice(0, 4))
  return [...windowsOfYear(y), ...windowsOfYear(y + 1)].find((w) => w.from > dateISO) || null
}

// ───────────── Valoraciones ─────────────
export function ratingClass(v) {
  if (v >= 80) return 'rt-elite'
  if (v >= 70) return 'rt-good'
  if (v >= 60) return 'rt-avg'
  if (v >= 50) return 'rt-below'
  return 'rt-poor'
}
export function matchRatingClass(r) {
  if (r >= 8) return 'rt rt-elite'
  if (r >= 7) return 'rt rt-good'
  if (r >= 6) return 'rt rt-avg'
  if (r >= 5) return 'rt rt-below'
  return 'rt rt-poor'
}
export function barColor(v) {
  if (v >= 80) return '#2fcf74'
  if (v >= 65) return '#b5e83a'
  if (v >= 50) return '#f5b83d'
  if (v >= 35) return '#fb8c3c'
  return '#f2554a'
}
export function moraleInfo(m) {
  if (m >= 85) return { label: 'Excelente', color: '#22c55e' }
  if (m >= 70) return { label: 'Buena', color: '#84cc16' }
  if (m >= 50) return { label: 'Normal', color: '#f59e0b' }
  if (m >= 35) return { label: 'Baja', color: '#f97316' }
  return { label: 'Muy baja', color: '#ef4444' }
}
export function devStatus(p, age) {
  if (age <= 23 && p.pot[1] > p.ovr) return 'growing'
  if (age >= 31) return 'declining'
  return 'peak'
}
export const DEV_LABEL = { growing: 'Creciendo', peak: 'En su pico', declining: 'Declinando' }

export function lastName(name) { const parts = name.split(' '); return parts.length > 1 ? parts.slice(1).join(' ') : name }

// Minuto de un gol compacto [lado, pid, asistente, minuto, penalti, añadidoPrimeraParte]
export function goalMinute(g) {
  const min = g[3]
  if (g[5] === 2) return `${min}'` // prórroga (del 91' al 120')
  if (g[5] && min > 45) return `45+${min - 45}'`
  if (min > 90) return `90+${min - 90}'`
  return `${min}'`
}

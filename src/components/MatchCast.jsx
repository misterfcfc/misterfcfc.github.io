import { playerKit } from '../game/world/goalkeeperKit'
// Partido en directo al estilo de OSM (Online Soccer Manager): estadio de fondo, marcador con cronómetro, línea de
// tiempo vertical con los eventos a cada lado (local a la izquierda, visitante a la derecha), el balón volando hacia la
// red en las ocasiones claras (sin jugadores), «¡GOL!» y «¡NOOO!» flotando por la pantalla, VAR y comentarios.
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Crest, cx, isLightColor } from './ui'
import { spanText } from '../game/utils'

// ───────────── utilidades ─────────────
const clamp01 = (x) => Math.max(0, Math.min(1, x))
const lerp = (a, b, t) => a + (b - a) * t
const easeOut = (t) => 1 - Math.pow(1 - t, 2.2)
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
function hexToRgb(hex) {
  let h = String(hex || '').replace('#', '')
  if (h.length === 3) h = h.split('').map((c) => c + c).join('')
  const n = parseInt(h, 16)
  return isNaN(n) ? [120, 120, 120] : [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
const colorDist = (a, b) => { const x = hexToRgb(a), y = hexToRgb(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) }
// colores de los dos equipos (si se parecen, el visitante usa su segundo color)
export function teamColors(homeKit, awayKit) {
  const h = homeKit?.primary || '#c8f23a'
  let a = awayKit?.primary || '#38bdf8'
  if (colorDist(h, a) < 90) a = awayKit?.secondary && colorDist(h, awayKit.secondary) >= 90 ? awayKit.secondary : '#e2e8f0'
  if (colorDist(h, a) < 90) a = isLightColor(h) ? '#1e293b' : '#f8fafc'
  return { home: h, away: a }
}
// color de la estela del balón: que se vea sobre el fondo oscuro
function trailColor(kit) {
  const c = kit?.primary || '#ffffff'
  const [r, g, b] = hexToRgb(c)
  return r * 0.299 + g * 0.587 + b * 0.114 < 70 ? (kit?.secondary && colorDist(kit.secondary, '#0b1310') > 120 ? kit.secondary : '#ffffff') : c
}

// ───────────── jugadas que se ven con el balón (ocasiones claras) ─────────────
// unas 9 por partido: los goles, los penaltis fallados y las ocasiones paradas o falladas (solo 1 de cada 3 acaba en gol)
export const isBigChance = (e) => e.type === 'goal' || e.type === 'penalty_missed' || e.type === 'chance' || (e.type === 'save' && (e.xg || 0) >= 0.07) || (e.type === 'off' && (e.xg || 0) >= 0.11)
const BUILD = {
  open: ['¡Ojo! {p} se planta en el área…', '¡Contragolpe de {t}! {p} encara al portero…', '¡Centro al área y remate de {p}!', '¡Ocasión clara para {t}! {p} prepara el disparo…', '¡{p} se va de su marcador y dispara!'],
  pen: ['{p} coloca el balón en el punto de penalti…', 'Silencio en el estadio: {p} se dispone a lanzar el penalti…'],
}
export function buildUpLine(ev, m) {
  const rnd = mulberry32((ev.id || 1) * 97)
  const list = ev.penalty || ev.type === 'penalty_missed' ? BUILD.pen : BUILD.open
  return list[Math.floor(rnd() * list.length)].replace('{p}', m.players[ev.pid]?.name || '').replace('{t}', m.sides[ev.side]?.name || '')
}

// ───────────── cronómetro bajo el marcador ─────────────
export function Stopwatch({ label, live }) {
  const small = String(label).length > 4
  return (
    <div className="relative flex flex-col items-center" aria-label={`Minuto ${label}`}>
      <span className="block w-2.5 h-1.5 rounded-t-[3px] bg-accent" />
      <span className={cx('osm-watch w-11 h-11 sm:w-[52px] sm:h-[52px] rounded-full flex items-center justify-center font-osm font-bold leading-none tabular-nums', live && 'is-live', small ? 'text-[13px] sm:text-[15px]' : 'text-[17px] sm:text-[20px]')}>{label}</span>
    </div>
  )
}

// ───────────── camiseta con el dorsal (en lugar de la foto del jugador) ─────────────
const SHIRT = 'M14 5.5 L7.5 8.5 L2.5 15.5 L7.6 19.6 L11 16.4 L11 35 L29 35 L29 16.4 L32.4 19.6 L37.5 15.5 L32.5 8.5 L26 5.5 Q20 10 14 5.5 Z'
export function Jersey({ kit, num, className, uid }) {
  const p = kit?.primary || '#64748b'
  const s = kit?.pattern === 'solid' && kit?.secondary === p ? p : kit?.secondary && kit.secondary !== p ? kit.secondary : isLightColor(p) ? '#1e293b' : '#e2e8f0'
  const n = kit?.number || (isLightColor(p) ? '#0b1310' : '#ffffff')
  const id = `sh-${uid}`
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <defs><clipPath id={id}><path d={SHIRT} /></clipPath></defs>
      <path d={SHIRT} fill={p} />
      <g clipPath={`url(#${id})`}>
        {kit?.pattern === 'stripes' && [13, 19, 25].map((x) => <rect key={x} x={x} y="4" width="3" height="32" fill={s} />)}
        {kit?.pattern === 'hoops' && [14, 22, 30].map((y) => <rect key={y} x="0" y={y} width="40" height="4" fill={s} />)}
        {kit?.pattern === 'sash' && <path d="M8 6 L14 6 L34 36 L28 36 Z" fill={s} />}
        {kit?.pattern === 'sashdual' && <g><path d="M8 6 L11 6 L31 36 L28 36 Z" fill={s} /><path d="M11 6 L14 6 L34 36 L31 36 Z" fill="#1648ab" /></g>}
        {kit?.pattern === 'halves' && <rect x="20" y="0" width="20" height="40" fill={s} />}
        {kit?.pattern === 'checks' && <g fill={s}><rect x="0" y="0" width="20" height="20" /><rect x="20" y="20" width="20" height="20" /></g>}
        {kit?.pattern === 'center' && <rect x="17" y="0" width="6" height="40" fill={s} />}
        {kit?.pattern === 'band' && <rect x="0" y="18" width="40" height="6" fill={s} />}
        <path d="M2 15.5 L7.6 19.6 L9 18.3 L3.6 13.6 Z M38 15.5 L32.4 19.6 L31 18.3 L36.4 13.6 Z" fill={s} />
        <path d="M14 5.5 Q20 10 26 5.5" fill="none" stroke={s} strokeWidth="2.2" />
      </g>
      <path d={SHIRT} fill="none" stroke="rgba(0,0,0,0.35)" strokeWidth="0.9" />
      <text x="20" y="30.2" textAnchor="middle" fontSize="15" fontWeight="800" fontFamily="'Barlow Condensed', sans-serif" fill={n}
        stroke={isLightColor(n) ? 'rgba(0,0,0,0.62)' : 'rgba(255,255,255,0.85)'} strokeWidth="1.8" strokeLinejoin="round" style={{ paintOrder: 'stroke' }}>{num ?? ''}</text>
    </svg>
  )
}

// ───────────── línea de tiempo vertical con los eventos ─────────────
const KEY_TYPES = new Set(['goal', 'penalty_missed', 'yellow', 'red', 'second_yellow', 'sub', 'injury', 'var', 'penalty_awarded', 'shootout_kick'])
const LABELS = { kickoff: () => '¡Comienza el partido!', half_time: (e) => `Descanso · ${e.score[0]}-${e.score[1]}`, second_half: () => 'Comienza la 2ª parte', extra_start: () => 'Comienza la prórroga', extra_half: () => 'Segunda parte de la prórroga', shootout_start: () => 'Tanda de penaltis', full_time: (e) => `Final · ${e.score[0]}-${e.score[1]}` }
export function timelineRows(events) {
  const rows = []
  for (const e of events) {
    if (LABELS[e.type]) rows.push({ id: e.id, kind: 'label', ev: e })
    else if (e.side && (KEY_TYPES.has(e.type) || isBigChance(e))) rows.push({ id: e.id, kind: 'event', ev: e })
  }
  return rows.reverse()
}
const VAR_WHY = { offside: 'Fuera de juego', hand: 'Mano', foul: 'Falta previa', penalty: 'No era penalti' }
function pillText(e, m) {
  const sh = (pid) => m.players[pid]?.name || ''
  switch (e.type) {
    case 'shootout_kick': return { title: sh(e.pid), sub: `${e.converted ? 'Penalti marcado' : 'Penalti fallado'} · ${e.shootoutScore?.join('-')}` }
    case 'goal': return { title: sh(e.pid), sub: e.penalty ? 'De penalti' : e.pid2 ? `Asist.: ${sh(e.pid2)}` : 'Gol' }
    case 'save': return { title: sh(e.pid), sub: `Parada de ${sh(e.pid2) || 'el portero'}` }
    case 'chance': return { title: sh(e.pid), sub: e.outcome === 'post' ? '¡Al palo!' : 'Ocasión fallada' }
    case 'off': return { title: sh(e.pid), sub: 'Ocasión fallada' }
    case 'penalty_missed': return { title: sh(e.pid), sub: e.outcome === 'save' ? `Penalti parado por ${sh(e.pid2)}` : e.outcome === 'post' ? 'Penalti al palo' : 'Penalti fallado' }
    case 'penalty_awarded': return { title: sh(e.pid), sub: '¡Penalti a favor!' }
    case 'yellow': return { title: sh(e.pid), sub: 'Tarjeta amarilla' }
    case 'red': return { title: sh(e.pid), sub: 'Tarjeta roja' }
    case 'second_yellow': return { title: sh(e.pid), sub: 'Segunda amarilla' }
    case 'sub': return { title: sh(e.pid), sub: `Sale: ${sh(e.pid2)}` }
    case 'injury': return { title: sh(e.pid), sub: `Lesión: ${String(e.injury || '').toLowerCase()}${e.days ? ` · ${spanText(e.days)} de baja` : ''}` }
    case 'var': {
      const pen = e.reason === 'penalty', ok = e.decision !== 'annulled'
      return { title: pen ? (ok ? 'VAR: ¡Penalti!' : 'VAR: Sin penalti') : ok ? 'VAR: ¡Gol!' : 'VAR: Gol anulado', sub: ok ? `Sin infracción · ${sh(e.pid)}` : `${VAR_WHY[e.reason] || 'Revisión'} · ${sh(e.pid)}` }
    }
    default: return { title: sh(e.pid), sub: '' }
  }
}
function XMark({ color, className, style }) {
  return <svg viewBox="0 0 24 24" className={className} style={style} aria-hidden="true"><path d="M5 5l14 14M19 5L5 19" style={{ stroke: color }} strokeWidth="5.2" strokeLinecap="round" /></svg>
}
// como en OSM: la ✖ es de un color en las ocasiones falladas de tu equipo (aquí, el acento del menú) y roja en las del rival
const missColor = (e, m) => (e.side === m.userSide ? 'var(--accent)' : 'var(--color-accent-red)')
function Badge({ e, m, pos }) {
  const wrap = cx('absolute -top-1.5 w-[19px] h-[19px] rounded-full flex items-center justify-center ring-2 ring-surface-800', pos)
  if (isBigChance(e) && e.type !== 'goal') return <span className={cx(wrap, 'bg-surface-800')}><XMark color={missColor(e, m)} className="w-3 h-3" /></span>
  if (e.type === 'yellow') return <span className={cx(wrap, 'bg-surface-800')}><span className="block w-[9px] h-3 rounded-[2px] bg-[#facc15]" /></span>
  if (e.type === 'red' || e.type === 'second_yellow') return <span className={cx(wrap, 'bg-surface-800')}><span className="block w-[9px] h-3 rounded-[2px] bg-[#ef4444]" /></span>
  if (e.type === 'sub') return <span className={cx(wrap, 'bg-surface-800')}><svg viewBox="0 0 12 12" className="w-3 h-3"><path d="M3.5 10V3M1.5 5L3.5 3l2 2" stroke="#22c55e" strokeWidth="1.7" fill="none" strokeLinecap="round" strokeLinejoin="round" /><path d="M8.5 2v7M6.5 7l2 2 2-2" stroke="#ef4444" strokeWidth="1.7" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg></span>
  if (e.type === 'injury') return <span className={cx(wrap, 'bg-white')}><svg viewBox="0 0 12 12" className="w-2.5 h-2.5"><path d="M6 1.5v9M1.5 6h9" stroke="#ef4444" strokeWidth="3" /></svg></span>
  if (e.type === 'var') return <span className={cx(wrap, '!w-7 !rounded-md', e.decision === 'annulled' ? 'bg-accent-red text-white' : 'bg-accent text-on-accent')}><span className="text-[8px] font-black leading-none">VAR</span></span>
  if (e.type === 'penalty_awarded') return <span className={cx(wrap, 'bg-accent-gold')}><span className="font-osm text-[11px] font-extrabold leading-none text-[#2b1b00]">P</span></span>
  return null
}
// tamaño del nombre según su longitud: los nombres largos bajan un poco de cuerpo y, si no caben, pasan a dos líneas
function nameSize(t, goal) {
  const n = (t || '').length
  if (goal) return n <= 14 ? 'text-[13px] sm:text-[15px]' : n <= 20 ? 'text-[12px] sm:text-[14px]' : 'text-[11px] sm:text-[13px]'
  return n <= 16 ? 'text-[15px] sm:text-[18px]' : n <= 22 ? 'text-[13.5px] sm:text-[16px]' : 'text-[12.5px] sm:text-[15px]'
}
function EventPill({ e, m, kit, side }) {
  const right = side === 'away'
  const { title, sub } = pillText(e, m)
  const goal = e.type === 'goal'
  const num = m.players[e.pid]?.num
  const avatar = (
    <span className="relative shrink-0">
      <span className="block w-10 h-10 sm:w-12 sm:h-12 rounded-full p-[2px] osm-ava shadow-[0_4px_10px_-4px_rgba(0,0,0,0.8)]">
        <span className="flex w-full h-full rounded-full osm-ava-in items-center justify-center overflow-hidden">
          <Jersey kit={playerKit(kit, m.players[e.pid])} num={num} uid={e.id} className="w-[96%] h-[96%] translate-y-[4%]" />
        </span>
      </span>
      {!goal && <Badge e={e} m={m} pos={right ? '-right-1.5' : '-left-1.5'} />}
    </span>
  )
  return (
    <div className={cx('osm-pill relative flex items-center gap-2 sm:gap-3 w-full max-w-[350px] rounded-full min-w-0', right ? 'osm-pill-r osm-in-r flex-row pl-1 pr-4 sm:pr-5' : 'osm-in-l flex-row-reverse pr-1 pl-4 sm:pl-5', goal ? 'osm-pill-goal min-h-[60px] sm:min-h-[70px] py-1' : 'min-h-[50px] sm:min-h-[60px] py-1', e.annulled && 'opacity-70')}>
      {avatar}
      {goal ? (
        <div className={cx('min-w-0 flex-1 flex flex-col', right ? 'items-start text-left' : 'items-end text-right')}>
          <span className={cx('osm-gol text-[30px] sm:text-[40px]', e.annulled && 'line-through decoration-accent-red decoration-[3px]')}>¡GOL!</span>
          <span className={cx('max-w-full min-w-0 flex items-center gap-1.5', !right && 'flex-row-reverse')}>
            <span data-goal-score className={cx('shrink-0 rounded-md px-1 font-osm text-[12px] font-extrabold leading-[16px] tabular-nums shadow', e.annulled ? 'bg-accent-red text-white uppercase' : 'bg-accent text-on-accent')}>{e.annulled ? 'Anulado' : `${e.score[0]}-${e.score[1]}`}</span>
            <span data-pill-name className={cx('min-w-0 font-osm font-bold uppercase leading-[1.08] text-text-primary [overflow-wrap:anywhere]', nameSize(title, true))}>{title}{!e.annulled && <span className="hidden sm:inline font-semibold normal-case text-text-secondary"> · {sub}</span>}</span>
          </span>
        </div>
      ) : (
        <div className={cx('min-w-0 flex-1 leading-tight', right ? 'text-left' : 'text-right')}>
          <div data-pill-name className={cx('font-osm font-bold leading-[1.08] text-text-primary [overflow-wrap:anywhere]', nameSize(title))}>{title}</div>
          <div className="text-[11px] sm:text-[12px] font-semibold leading-tight text-text-secondary [overflow-wrap:anywhere]">{sub}</div>
        </div>
      )}
    </div>
  )
}
// cada fila solo se vuelve a dibujar si cambia su evento (antes, cada segundo de partido redibujaba todas las píldoras)
const TimelineRow = memo(function TimelineRow({ r, m, kits }) {
  return r.kind === 'label' ? (
    <li className="osm-row flex justify-center">
      <span className="osm-panel rounded-full px-3.5 py-1 font-osm text-[12px] sm:text-[13px] font-bold uppercase tracking-[0.08em] text-text-secondary">{LABELS[r.ev.type](r.ev)}</span>
    </li>
  ) : (
    <li className="osm-row grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1.5 sm:gap-3">
      <div className="flex justify-end min-w-0">{r.ev.side === 'home' && <EventPill e={r.ev} m={m} kit={kits.home} side="home" />}</div>
      <span className="osm-node w-[34px] h-[34px] sm:w-10 sm:h-10 rounded-full flex items-center justify-center font-osm font-bold text-[12px] sm:text-[14px] tabular-nums text-text-primary">{minuteOf(r.ev)}</span>
      <div className="flex justify-start min-w-0">{r.ev.side === 'away' && <EventPill e={r.ev} m={m} kit={kits.away} side="away" />}</div>
    </li>
  )
}, (a, b) => a.r.id === b.r.id && a.r.ev === b.r.ev && a.annulled === b.annulled && a.kits === b.kits && a.m === b.m)

export function EventTimeline({ rows, m, kits }) {
  return (
    <div className="relative h-full">
      <div className="osm-line absolute top-0 bottom-0 left-1/2 w-[3px] -translate-x-1/2 rounded-full" aria-hidden="true" />
      {/* hueco final: lo que ocupa el bocadillo de comentarios o, al terminar, el panel del resultado (Datos/Continuar), para
          que la última píldora se pueda ver entera por encima */}
      {/* contain: lo que cambia dentro de la lista no obliga a recolocar el resto de la pantalla */}
      <ol className={cx('relative h-full overflow-y-auto scrollbar-hide px-2 sm:px-4 pt-3 space-y-2.5 sm:space-y-3', m.finished ? 'pb-[calc(260px+env(safe-area-inset-bottom))]' : 'pb-44')} style={{ contain: 'strict' }} aria-label="Eventos del partido">
        {rows.map((r) => <TimelineRow key={r.id} r={r} annulled={!!r.ev?.annulled} m={m} kits={kits} />)}
      </ol>
    </div>
  )
}
function minuteOf(e) {
  if (e.phase === 'penalties') return 'PEN'
  if (e.phase === 'first_half' && e.minute > 45) return `45+${e.minute - 45}'`
  if ((e.phase === 'second_half' || e.phase === 'full_time') && e.minute > 90) return `90+${e.minute - 90}'`
  return `${e.minute}'`
}

// ───────────── la ocasión: el balón vuela hacia la red ─────────────
// La portería se dibuja de frente y se gira en 3D con CSS (perspective + rotateY); las posiciones de la pantalla se
// calculan con la misma proyección para que el balón llegue exactamente a la red, al palo o por fuera.
const PERSP = 900, TURN = 40 * Math.PI / 180
const GW = 200, GH = 140, POST_L = 9, POST_R = 191, BAR = 9, GROUND = 138
function netLayout(W, H, dir) {
  const nw = Math.max(150, Math.min(330, W * (W < 640 ? 0.48 : 0.32)))
  const nh = nw * (GH / GW)
  const edge = Math.max(10, W * 0.035)
  const cy = H * 0.46
  const box = dir > 0 ? { left: W - edge - nw, top: cy - nh / 2, w: nw, h: nh } : { left: edge, top: cy - nh / 2, w: nw, h: nh }
  // (u, v) en unidades de la portería (0..200, 0..140; u desde el poste más cercano al balón) → punto en pantalla
  const proj = (u, v) => {
    const k = nw / GW
    const x = (GW - u) * k // distancia al borde exterior (el eje del giro)
    const z = x * Math.sin(TURN)
    const s = PERSP / (PERSP - z)
    const dy = (v - GH / 2) * k
    const X = dir > 0 ? box.left + nw - x * Math.cos(TURN) * s : box.left + x * Math.cos(TURN) * s
    return { x: X, y: cy + dy * s, s }
  }
  return { box, proj, cy, nw, nh }
}
function makeShot(ev, W, H) {
  const rnd = mulberry32((ev.id || 1) * 2654435761)
  const dir = ev.side === 'home' ? 1 : -1
  const pen = !!ev.penalty || ev.type === 'penalty_missed'
  const outcome = ev.type === 'goal' ? 'goal' : ev.type === 'save' || ev.outcome === 'save' ? 'save' : ev.outcome === 'post' ? 'post' : ev.outcome === 'over' ? 'over' : rnd() < 0.3 ? 'over' : 'wide'
  const L = netLayout(W, H, dir)
  const { proj } = L
  const S = { x: dir > 0 ? (pen ? W * 0.32 : W * 0.07) : (pen ? W * 0.68 : W * 0.93), y: H * (pen ? 0.66 : 0.6 + rnd() * 0.12) }
  let T, after
  if (outcome === 'goal') {
    const u = 40 + rnd() * 120, v = 30 + rnd() * 90
    T = proj(u, v)
    const back = proj(lerp(u, 100, 0.25), Math.min(GROUND - 14, v + 16))
    after = { x: lerp(T.x, back.x, 0.6) + dir * L.nw * 0.05, y: back.y, s: T.s * 0.82 }
  } else if (outcome === 'save') {
    T = proj(48 + rnd() * 104, 34 + rnd() * 80)
    after = { x: T.x - dir * W * (0.12 + rnd() * 0.08), y: T.y - H * (0.07 + rnd() * 0.07), s: T.s * 1.1 } // el portero la despeja hacia arriba (lejos del texto)
  } else if (outcome === 'post') {
    const near = rnd() < 0.6
    T = near ? proj(POST_L + 2, 30 + rnd() * 70) : proj(60 + rnd() * 80, BAR + 1)
    after = near ? { x: T.x - dir * W * 0.12, y: T.y - H * 0.16, s: T.s * 1.1 } : { x: T.x - dir * W * 0.05, y: T.y - H * 0.24, s: T.s }
  } else if (outcome === 'over') {
    T = proj(60 + rnd() * 90, -28 - rnd() * 22)
    after = { x: T.x + dir * W * 0.08, y: -60, s: T.s * 0.9 }
  } else {
    T = proj(GW + 14 + rnd() * 18, 50 + rnd() * 70)
    after = { x: dir > 0 ? W + 80 : -80, y: T.y + H * 0.04, s: T.s * 0.9 }
  }
  const C = { x: (S.x + T.x) / 2, y: Math.min(S.y, T.y) - H * (0.12 + rnd() * 0.12) }
  const tHit = ev.type === 'goal' ? 0.46 : 0.54
  return { dir, pen, outcome, S, T, C, after, L, tStart: 0.1, tHit, center: proj(GW / 2, GH / 2) }
}
function ballPos(p, t) {
  if (t <= p.tStart) return { x: p.S.x, y: p.S.y, s: 0.8, o: 0 }
  if (t <= p.tHit) {
    const u = Math.pow((t - p.tStart) / (p.tHit - p.tStart), 0.85)
    const x = (1 - u) * (1 - u) * p.S.x + 2 * (1 - u) * u * p.C.x + u * u * p.T.x
    const y = (1 - u) * (1 - u) * p.S.y + 2 * (1 - u) * u * p.C.y + u * u * p.T.y
    return { x, y, s: lerp(0.8, p.T.s, u), o: clamp01((t - p.tStart) / 0.04) }
  }
  const w = easeOut(clamp01((t - p.tHit) / (p.outcome === 'goal' ? 0.14 : 0.3)))
  const fade = p.outcome === 'goal' ? 1 : 1 - clamp01((t - p.tHit - 0.18) / 0.14)
  return { x: lerp(p.T.x, p.after.x, w), y: lerp(p.T.y, p.after.y, w) - (p.outcome === 'save' || p.outcome === 'post' ? Math.sin(w * Math.PI) * 30 : 0), s: lerp(p.T.s, p.after.s, w), o: fade }
}
const GoalNet = memo(function GoalNet({ tint, hit, outcome, uid }) {
  const mesh = tint || 'color-mix(in oklab, var(--text-primary) 82%, transparent)'
  return (
    <svg viewBox={`0 0 ${GW} ${GH}`} className={cx('w-full h-full overflow-visible', hit && outcome === 'goal' && 'osm-bulge', hit && outcome === 'post' && 'osm-shake')} aria-hidden="true">
      <defs>
        <pattern id={`mesh-${uid}`} width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <path d="M0 0H9M0 0V9" style={{ stroke: mesh }} strokeWidth="1.15" fill="none" />
        </pattern>
        <linearGradient id={`depth-${uid}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#050b08" stopOpacity="0.15" /><stop offset="1" stopColor="#050b08" stopOpacity="0.55" /></linearGradient>
      </defs>
      {/* fondo de la red (profundidad) */}
      <path d={`M${POST_L} ${BAR} L${POST_L + 22} ${BAR + 18} L${POST_R - 22} ${BAR + 18} L${POST_R} ${BAR} Z`} fill={`url(#mesh-${uid})`} opacity="0.75" />
      <rect x={POST_L + 22} y={BAR + 18} width={POST_R - POST_L - 44} height={GROUND - BAR - 26} fill={`url(#depth-${uid})`} />
      <rect x={POST_L + 22} y={BAR + 18} width={POST_R - POST_L - 44} height={GROUND - BAR - 26} fill={`url(#mesh-${uid})`} />
      <path d={`M${POST_L} ${BAR} L${POST_L + 22} ${BAR + 18} L${POST_L + 22} ${GROUND - 8} L${POST_L} ${GROUND} Z`} fill={`url(#mesh-${uid})`} opacity="0.85" />
      <path d={`M${POST_R} ${BAR} L${POST_R - 22} ${BAR + 18} L${POST_R - 22} ${GROUND - 8} L${POST_R} ${GROUND} Z`} fill={`url(#mesh-${uid})`} opacity="0.85" />
      <path d={`M${POST_L + 22} ${GROUND - 8} L${POST_R - 22} ${GROUND - 8}`} stroke="rgba(255,255,255,0.35)" strokeWidth="1.2" />
      {/* marco */}
      <path d={`M${POST_L} ${GROUND + 1} L${POST_L} ${BAR} L${POST_R} ${BAR} L${POST_R} ${GROUND + 1}`} fill="none" stroke="#000" strokeOpacity="0.35" strokeWidth="9" strokeLinejoin="round" transform="translate(1.5 2)" />
      <path d={`M${POST_L} ${GROUND + 1} L${POST_L} ${BAR} L${POST_R} ${BAR} L${POST_R} ${GROUND + 1}`} fill="none" stroke="#f8fbff" strokeWidth="7" strokeLinejoin="round" />
      <ellipse cx={GW / 2} cy={GROUND + 3} rx={GW * 0.55} ry="5" fill="#000" opacity="0.25" />
    </svg>
  )
})
// balón (la sombra va aparte, sin girar; nada de filtros: en el móvil, un filtro en algo que se mueve se redibuja en cada
// fotograma y la jugada iba a tirones)
function Ball({ size }) {
  return (
    <svg viewBox="-10 -10 20 20" width={size} height={size} className="block" aria-hidden="true">
      <defs><radialGradient id="ball-shade" cx="35%" cy="30%" r="75%"><stop offset="0" stopColor="#ffffff" /><stop offset="0.7" stopColor="#e9eef5" /><stop offset="1" stopColor="#aab5c4" /></radialGradient></defs>
      <circle r="9.4" fill="url(#ball-shade)" stroke="#0b1220" strokeWidth="0.7" />
      <path d="M0 -4 L3.8 -1.2 L2.4 3.3 L-2.4 3.3 L-3.8 -1.2 Z" fill="#0b1220" />
      <path d="M0 -4V-9.2 M3.8 -1.2L8.8 -2.9 M2.4 3.3L5.4 7.6 M-2.4 3.3L-5.4 7.6 M-3.8 -1.2L-8.8 -2.9" stroke="#0b1220" strokeWidth="0.9" />
      <path d="M-6.6 -6.6 L-5 -8.6 M6.6 -6.6 L5 -8.6 M9 3 L7.2 5.6 M-9 3 L-7.2 5.6 M0 9.3 L0 7.4" stroke="#0b1220" strokeWidth="0.8" />
    </svg>
  )
}
const MISS_LABEL = { save: '¡PARADA!', post: '¡AL PALO!', wide: '¡FUERA!', over: '¡POR ENCIMA!' }
const TRAIL = 10
// La jugada, fluida en cualquier móvil: el balón, su estela y el fundido final se mueven con transform y opacity en
// cada fotograma (requestAnimationFrame, por tiempo: si el móvil se salta un fotograma, la jugada no se retrasa), fuera
// de React. React solo se entera de 3 momentos (el impacto y los dos rótulos), así que no se redibuja nada en cada
// fotograma. La estela son círculos con degradado (antes, un SVG con desenfoque que se redibujaba entero cada vez).
export function ShotCast({ ev, m, kit, speed = 1, onOutcome, onNet, onDone }) {
  const box = useRef(null)
  const wrap = useRef(null)
  const ballEl = useRef(null)
  const spinEl = useRef(null)
  const trailEls = useRef([])
  const [size, setSize] = useState(null)
  useLayoutEffect(() => {
    const r = box.current?.getBoundingClientRect()
    setSize({ w: r?.width || 800, h: r?.height || 520 })
  }, [])
  const plan = useMemo(() => (size ? makeShot(ev, size.w, size.h) : null), [ev, size])
  // 0 vuelo · 1 impacto · 2 primer rótulo (¡GOL! o la cruz) · 3 segundo rótulo (¡PARADA!, ¡FUERA!…)
  const [phase, setPhase] = useState(0)
  const cb = useRef({ onOutcome, onNet, onDone })
  cb.current = { onOutcome, onNet, onDone }
  // la duración se fija al empezar (cambiar la velocidad no reinicia la jugada) y cada aviso se da una sola vez
  const run = useRef({ dur: (ev.type === 'goal' ? 3100 : 2500) / Math.sqrt(Math.max(1, speed)), t0: null, out: false, net: false, done: false, phase: 0 })
  const ballSize = plan ? Math.max(30, Math.min(52, plan.L.nw * 0.15)) : 40
  useEffect(() => {
    if (!plan) return
    const R = run.current
    let raf
    const put = (el, x, y, sc, o) => {
      if (!el) return
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%) scale(${sc.toFixed(3)})`
      el.style.opacity = o.toFixed(3)
    }
    const step = (now) => {
      if (R.t0 == null) R.t0 = now
      const t = clamp01((now - R.t0) / R.dur)
      const b = ballPos(plan, t)
      put(ballEl.current, b.x, b.y, b.s, b.o)
      if (spinEl.current) spinEl.current.style.transform = `rotate(${(t * 1500) % 360}deg)`
      for (let k = 0; k < TRAIL; k++) {
        const el = trailEls.current[k]
        if (!el) continue
        const tk = t - (k + 1) * 0.012
        if (tk <= plan.tStart) { el.style.opacity = '0'; continue }
        const q = ballPos(plan, tk)
        put(el, q.x, q.y, Math.max(0.2, q.s * (1 - (k + 1) * 0.07)), 0.55 * (1 - (k + 1) / (TRAIL + 1)) * b.o)
      }
      if (wrap.current) wrap.current.style.opacity = (1 - clamp01((t - 0.9) / 0.1)).toFixed(3)
      const ph = t >= plan.tHit + 0.1 ? 3 : t >= plan.tHit + 0.05 ? 2 : t >= plan.tHit ? 1 : 0
      if (ph !== R.phase) { R.phase = ph; setPhase(ph) }
      if (!R.out && t >= plan.tHit) { R.out = true; cb.current.onOutcome?.() }
      if (!R.net && t >= plan.tHit && plan.outcome === 'goal') { R.net = true; cb.current.onNet?.() }
      if (t < 1) raf = requestAnimationFrame(step)
      else if (!R.done) { R.done = true; cb.current.onDone?.() }
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [plan])
  const color = trailColor(kit)
  const [cr, cg, cbl] = hexToRgb(color)
  const trailBg = `radial-gradient(circle, rgba(${cr},${cg},${cbl},1) 0%, rgba(${cr},${cg},${cbl},0.7) 32%, rgba(${cr},${cg},${cbl},0) 70%)`
  const hit = phase >= 1
  const shooter = m.players[ev.pid]
  const nb = plan?.L.box
  return (
    <div ref={(el) => { box.current = el; wrap.current = el }} data-cast="shot" data-outcome={plan?.outcome} className="absolute inset-0 overflow-hidden" style={{ contain: 'strict' }}>
      <div className="fixed inset-0 bg-surface-900/60 animate-fade-in" />
      {plan && (
        <>
          {/* la red */}
          <div className={cx('absolute', plan.dir > 0 ? 'osm-net-r' : 'osm-net-l')} style={{ left: nb.left, top: nb.top, width: nb.w, height: nb.h, transformOrigin: plan.dir > 0 ? '100% 50%' : '0% 50%', transform: `perspective(${PERSP}px) rotateY(${plan.dir > 0 ? 40 : -40}deg)` }}>
            <GoalNet uid={ev.id} hit={hit} outcome={plan.outcome} tint={hit && plan.outcome === 'goal' ? color : null} />
          </div>
          {hit && plan.outcome === 'goal' && <div className="absolute rounded-full pointer-events-none animate-fade-in" style={{ left: plan.T.x - 90, top: plan.T.y - 90, width: 180, height: 180, background: `radial-gradient(circle, ${color}88 0%, ${color}22 45%, transparent 70%)` }} />}
          {/* estela y balón (posición, tamaño y opacidad: en cada fotograma, fuera de React) */}
          {Array.from({ length: TRAIL }, (_, k) => (
            <div key={k} ref={(el) => { trailEls.current[k] = el }} className="absolute left-0 top-0 rounded-full pointer-events-none"
              style={{ width: ballSize, height: ballSize, opacity: 0, willChange: 'transform, opacity', background: trailBg }} />
          ))}
          <div ref={ballEl} className="absolute left-0 top-0 pointer-events-none" style={{ width: ballSize, height: ballSize, opacity: 0, willChange: 'transform, opacity' }}>
            <span className="absolute left-1/2 rounded-full" style={{ width: ballSize * 0.95, height: ballSize * 0.3, top: ballSize * 0.86, transform: 'translateX(-50%)', background: 'radial-gradient(closest-side, rgba(0,0,0,0.42), rgba(0,0,0,0))' }} />
            <div ref={spinEl} className="relative" style={{ willChange: 'transform' }}><Ball size={ballSize} /></div>
          </div>
          {/* desenlace */}
          {phase >= 2 && plan.outcome !== 'goal' && (
            <div className="absolute flex flex-col items-center pointer-events-none" style={{ left: plan.center.x, top: plan.center.y, transform: 'translate(-50%, -50%)' }}>
              <XMark color={missColor(ev, m)} className="osm-stamp drop-shadow-[0_6px_14px_rgba(0,0,0,0.55)]" style={{ width: plan.L.nh * 0.78, height: plan.L.nh * 0.78 }} />
            </div>
          )}
          {phase >= 3 && plan.outcome !== 'goal' && (
            <div className="absolute inset-x-0 flex justify-center pointer-events-none" style={{ top: Math.max(8, Math.min(nb.top + nb.h + 22, size.h - 150)) }}>
              <div className="osm-pop text-center">
                <div className="font-osm text-[34px] sm:text-[48px] font-extrabold italic leading-none text-text-primary drop-shadow-[0_4px_12px_rgba(0,0,0,0.6)]">{plan.pen ? 'PENALTI FALLADO' : MISS_LABEL[plan.outcome]}</div>
                <div className="mt-1 px-4 font-osm text-[15px] sm:text-[18px] font-bold uppercase tracking-wide leading-tight text-text-secondary">{plan.outcome === 'save' ? `${m.players[ev.pid2]?.name || 'El portero'} lo evita` : shooter?.name}</div>
              </div>
            </div>
          )}
          {phase >= 2 && plan.outcome === 'goal' && (
            <div className="absolute inset-x-0 flex flex-col items-center pointer-events-none" style={{ top: Math.max(6, nb.top - 150) }}>
              <span className="osm-gol osm-pop text-[86px] sm:text-[150px]">¡GOL!</span>
              <span className="osm-pop mt-1 mx-3 flex items-center gap-2 rounded-full osm-panel pl-1.5 pr-4 py-1 max-w-[calc(100%-24px)]" style={{ animationDelay: '0.12s' }}>
                <Crest id={m.sides[ev.side].clubId} className="w-7 h-7" />
                <span className="min-w-0 font-osm text-[18px] sm:text-[22px] font-bold uppercase leading-tight text-text-primary [overflow-wrap:anywhere]">{shooter?.name}</span>
              </span>
            </div>
          )}
        </>
      )}
    </div>
  )
}

// ───────────── «¡GOL!» / «¡NOOO!» por toda la pantalla ─────────────
export function Reactions({ kind, seed }) {
  const items = useMemo(() => {
    const rnd = mulberry32((seed || 1) * 7919)
    return Array.from({ length: 18 }, (_, i) => ({
      x: 5 + rnd() * 90, y: 10 + rnd() * 78, s: 15 + Math.pow(rnd(), 1.6) * 34, d: rnd() * 0.75, dur: 1.4 + rnd() * 0.9, r: (rnd() - 0.5) * 16, o: 0.5 + rnd() * 0.5,
      emoji: kind === 'no' && i % 4 === 1 ? ['😫', '😡', '😭'][i % 3] : null,
    }))
  }, [kind, seed])
  const word = kind === 'goal' ? '¡GOL!' : kind === 'yes' ? '¡SÍÍÍ!' : '¡NOOO!'
  return (
    // contain: strict → los textos que aparecen se colocan sin recolocar el resto de la pantalla (antes, cada «¡GOL!»
    // obligaba a recalcular toda la página justo en el momento del gol)
    <div className="absolute inset-0 overflow-hidden pointer-events-none z-30" style={{ contain: 'strict' }} aria-hidden="true">
      {items.map((it, i) => (
        <span key={i} className={cx('osm-float absolute font-osm font-extrabold italic', kind === 'no' ? 'text-accent-red' : 'text-accent')} style={{ left: it.x + '%', top: it.y + '%', fontSize: it.s, animationDelay: it.d + 's', animationDuration: it.dur + 's', '--r': it.r + 'deg', '--o': it.o }}>{it.emoji || word}</span>
      ))}
    </div>
  )
}

// ───────────── revisión del VAR ─────────────
const VAR_REASON = { offside: 'posible fuera de juego', hand: 'posible mano', foul: 'posible falta previa', penalty: 'posible penalti' }
export function VarCheck({ check, decision, m, speed = 1, onDecide, onDone }) {
  const [phase, setPhase] = useState('review')
  const cb = useRef({ onDecide, onDone })
  cb.current = { onDecide, onDone }
  const k0 = useRef(1 / Math.sqrt(Math.max(1, speed)))
  useEffect(() => {
    const k = k0.current
    const a = setTimeout(() => { setPhase('decision'); cb.current.onDecide?.() }, 2000 * k)
    const b = setTimeout(() => cb.current.onDone?.(), 3500 * k)
    return () => { clearTimeout(a); clearTimeout(b) }
  }, [])
  const pen = check.reason === 'penalty'
  const ok = decision?.decision !== 'annulled'
  const stamp = pen ? (ok ? 'PENALTI' : 'NO HAY PENALTI') : ok ? 'GOL VÁLIDO' : 'GOL ANULADO'
  return (
    <div data-cast="var" className="absolute inset-0 flex items-center justify-center px-4">
      <div className="fixed inset-0 bg-surface-900/60 animate-fade-in" />
      <div className="relative osm-panel osm-pop w-full max-w-[420px] rounded-[24px] px-5 py-5 text-center overflow-hidden">
        <div className="absolute inset-0 var-scan opacity-30" />
        <div className="relative mx-auto inline-flex items-center gap-2 rounded-xl bg-text-primary px-3.5 py-1.5">
          <svg viewBox="0 0 24 24" className="w-5 h-5 text-surface-900" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><rect x="2.5" y="4" width="19" height="13" rx="2" /><path d="M8 21h8M12 17v4" /></svg>
          <span className="font-osm text-[24px] font-extrabold leading-none tracking-[0.12em] text-surface-900">VAR</span>
        </div>
        <div className="relative mt-3 flex items-center justify-center gap-2 text-[15px] text-text-primary">
          <Crest id={m.sides[check.side].clubId} className="w-6 h-6" />
          <span className="font-osm text-[18px] font-bold uppercase truncate">{phase === 'review' ? `Revisando: ${VAR_REASON[check.reason] || 'jugada'}` : 'Decisión final'}</span>
        </div>
        <div className="relative text-[12px] text-text-secondary mt-0.5 leading-snug [overflow-wrap:anywhere]">{pen ? `Jugada sobre ${m.players[check.pid]?.name || ''}` : `Gol de ${m.players[check.pid]?.name || ''}`}</div>
        {phase === 'review' ? (
          <div className="relative mt-3.5 flex justify-center gap-1.5">{[0, 1, 2].map((i) => <span key={i} className="w-2.5 h-2.5 rounded-full bg-accent animate-bounce" style={{ animationDelay: `${i * 0.15}s` }} />)}</div>
        ) : (
          <div className={cx('relative mt-3 inline-block rounded-xl px-4 py-1.5 font-osm text-[26px] font-extrabold italic osm-stamp', ok ? 'bg-accent-green text-[#04230f]' : 'bg-accent-red text-white')}>{stamp} {ok ? '✓' : '✕'}</div>
        )}
      </div>
    </div>
  )
}

// ───────────── comentarios: bocadillo con el texto (sin personaje) ─────────────
function useTypewriter(text, instant = false) {
  const [n, setN] = useState(0)
  useEffect(() => {
    setN(instant ? (text || '').length : 0)
    if (!text || instant) return
    const steps = 28
    const per = Math.max(1, Math.ceil(text.length / steps))
    let i = 0
    const id = setInterval(() => { i += per; setN(Math.min(text.length, i)); if (i >= text.length) clearInterval(id) }, 18)
    return () => clearInterval(id)
  }, [text, instant])
  return text ? (instant ? text : text.slice(0, n)) : ''
}
const TONE = { goal: 'text-accent-green font-extrabold', bad: 'text-accent-red font-extrabold', chance: 'text-accent-gold font-bold', var: 'text-accent font-bold', normal: 'text-text-primary font-semibold' }
export function CommentaryBubble({ line, quiet = false }) {
  // mientras vuela el balón, la frase sale entera de golpe (letra a letra eran 28 redibujados que competían con la jugada)
  const shown = useTypewriter(line?.text || '', quiet)
  return (
    <div className="flex items-end gap-2.5 min-w-0">
      <span className="shrink-0 w-10 h-10 sm:w-11 sm:h-11 rounded-full osm-btn ring-2 ring-surface-800 flex items-center justify-center" aria-hidden="true">
        <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="2.5" width="6" height="12" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3.5M8.5 21.5h7" /></svg>
      </span>
      <div key={line?.key} className="osm-bubble-in relative min-w-0 rounded-[18px] rounded-bl-[5px] bg-surface-800 border border-border-strong px-3.5 sm:px-4 py-2 sm:py-2.5 shadow-[0_16px_32px_-14px_rgba(0,0,0,0.85)]">
        <div className="flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.1em] text-accent">Comentarios{line?.minute ? <span className="font-osm text-[12px] font-bold normal-case tracking-normal text-text-muted">{line.minute}</span> : null}</div>
        <p className={cx('text-[13.5px] sm:text-[15px] leading-snug', TONE[line?.tone] || TONE.normal)} aria-live={quiet ? 'off' : 'polite'}>{shown}</p>
      </div>
    </div>
  )
}

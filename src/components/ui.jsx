import { useAssetRevision } from '../lib/assetLoading'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useBackLayer } from '../lib/backstack'
import { POS_GROUP, GROUP_BY_ID } from '../game/constants'
import { ratingClass, barColor, injuryLine, injuryLeft, injuryReturn, injuryProgress } from '../game/utils'
import { CRESTS, FLAGS } from '../data/assets'
import WORLD_CRESTS from '../data/world/crests.json'
import CREST_TONE from '../data/world/crest_tone.json'
import NATIONS_DATA from '../data/world/nations.json'
// selecciones nacionales: su «escudo» es la bandera
const NT_FLAG = Object.fromEntries(NATIONS_DATA.nations.map((n) => [n.id, n.flag]))
import { CLUB_BASE } from '../game/world/data'

export const cx = (...a) => a.filter(Boolean).join(' ')

// Color de una nota (media 0-99) para textos sobre fondo oscuro
export function ratingColor(v) {
  if (v >= 80) return '#4ade80'
  if (v >= 70) return '#b5e83a'
  if (v >= 60) return '#f7c04a'
  if (v >= 50) return '#fb923c'
  return '#f87171'
}
// Color de una nota de partido (1-10)
export function matchRatingColor(r) {
  if (r >= 8) return '#4ade80'
  if (r >= 7) return '#b5e83a'
  if (r >= 6) return '#f7c04a'
  if (r >= 5) return '#fb923c'
  return '#f87171'
}

// ───────────── Marca ─────────────
export function BrandMark({ className = 'w-8 h-8 rounded-xl', textClass = 'text-[17px]' }) {
  return (
    <span className={cx('inline-flex items-center justify-center bg-accent text-on-accent font-brand font-bold leading-none shrink-0 shadow-[0_6px_18px_-6px_var(--accent)]', className, textClass)} aria-hidden="true">
      <svg viewBox="0 0 24 24" className="w-[62%] h-[62%]" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M5 18V7l7 7 7-7v11" /></svg>
    </span>
  )
}
export function Wordmark({ size = 'md', onClick }) {
  const s = size === 'lg' ? ['w-11 h-11 rounded-2xl', 'text-[28px]'] : size === 'sm' ? ['w-8 h-8 rounded-xl', 'text-lg'] : ['w-9 h-9 rounded-xl', 'text-xl']
  return (
    <button type="button" onClick={onClick} className="inline-flex items-center gap-2.5 select-none" aria-label="Míster FC">
      <BrandMark className={s[0]} />
      <span className={cx('font-brand font-bold tracking-tight text-text-primary leading-none whitespace-nowrap', s[1])}>Míster <span className="text-accent">FC</span></span>
    </button>
  )
}

// ───────────── Escudos y banderas ─────────────
// Imágenes incrustadas (data URI) para que el juego funcione como archivo único y sin conexión
// Escudo genérico (clubes sin escudo disponible): escudo con los colores de la equipación y sus iniciales
const MONO_CACHE = new Map()
function monogramCrest(id) {
  if (MONO_CACHE.has(id)) return MONO_CACHE.get(id)
  const c = CLUB_BASE[id]
  let a = c?.kit?.primary || '#334155', b = c?.kit?.secondary || '#ffffff'
  if (!c?.kit || (a.toLowerCase() === '#000000' && b.toLowerCase() === '#ffffff')) {
    // colores por defecto de la fuente: generar un tono estable a partir del id
    const h = (id * 47) % 360
    a = `hsl(${h} 55% 34%)`; b = `hsl(${h} 70% 88%)`
  }
  const words = (c?.short || c?.name || '?').replace(/\b(FC|CF|CD|SC|AC|FK|SK|NK|CA|AFC|United|City|Club|de|del|la|el)\b/gi, ' ').trim().split(/\s+/).filter(Boolean)
  const ini = (c?.abbr && c.abbr.length <= 3 ? c.abbr : (words.length > 1 ? words[0][0] + words[1][0] : (words[0] || '?').slice(0, 3))).toUpperCase()
  const fs = ini.length >= 3 ? 19 : 23
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path d="M32 3 L56 10 V30 C56 45 46 55 32 61 C18 55 8 45 8 30 V10 Z" fill="${a}" stroke="${b}" stroke-width="3.5" stroke-linejoin="round"/><path d="M32 8.5 L51 14 V30 C51 42 43 50.5 32 55.5 Z" fill="${b}" opacity="0.13"/><text x="32" y="${ini.length >= 3 ? 38.5 : 40}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="${fs}" fill="${b}" letter-spacing="-0.5">${ini.replace(/[<&>]/g, '')}</text></svg>`
  const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
  MONO_CACHE.set(id, url)
  return url
}
// «=<id>» en crests.json: el mismo escudo que ese club (los filiales llevan el del primer equipo)
export function crestSrc(id) {
  let src = CRESTS[id] || WORLD_CRESTS[id]
  if (src && src[0] === '=') src = CRESTS[src.slice(1)] || WORLD_CRESTS[src.slice(1)]
  return src || (id != null ? monogramCrest(id) : null)
}
// Trazo fino solo para los escudos elegidos: Liverpool, Tottenham y Nottingham Forest (index.css).
const TONE_DARK = new Set(CREST_TONE.d || [])
const TONE_LIGHT = new Set(CREST_TONE.l || [])
function crestTone(id) {
  const v = WORLD_CRESTS[id]
  const k = String(v && v[0] === '=' ? v.slice(1) : id)
  return cx(TONE_DARK.has(k) && 'crest-dk', TONE_LIGHT.has(k) && 'crest-lt') || null
}
export function Crest({ id, className = 'w-8 h-8', title }) {
  useAssetRevision()
  const ntf = NT_FLAG[id]
  if (ntf && FLAGS[ntf]) return (
    <span className={cx('inline-flex items-center justify-center shrink-0', className)} title={title}>
      <img src={FLAGS[ntf]} alt={title || ''} className="w-full h-auto max-h-full rounded-[4px] object-cover shadow-[0_0_0_1px_rgba(0,0,0,0.25)]" draggable={false} />
    </span>
  )
  const src = crestSrc(id)
  if (!src) return <span className={cx('inline-block rounded-full bg-surface-600 shrink-0', className)} title={title} />
  return <img src={src} alt={title || ''} title={title} className={cx('object-contain shrink-0', crestTone(id), className)} draggable={false} loading="lazy" decoding="async" />
}
export function Flag({ code, className = 'w-4 h-3', title }) {
  if (!code) return null
  const src = FLAGS[code]
  if (!src) return null
  return <img src={src} alt={title || code} title={title} className={cx('rounded-[3px] object-cover shrink-0 shadow-[0_0_0_1px_rgba(0,0,0,0.15)]', className)} draggable={false} />
}

// ───────────── Insignias ─────────────
export function RatingBadge({ value, size = 'md', className }) {
  const s = size === 'sm' ? 'w-7 h-7 text-xs' : size === 'lg' ? 'w-12 h-12 text-lg' : size === 'xs' ? 'w-6 h-6 text-[11px]' : 'w-9 h-9 text-sm'
  return <span className={cx('rt inline-flex items-center justify-center rounded-full font-heading font-bold tabular-nums shrink-0', s, ratingClass(value), className)}>{value}</span>
}
const POS_CLS = { GK: 'pos-gk', DF: 'pos-df', MF: 'pos-mf', FW: 'pos-fw' }
export function PosBadge({ pos, size = 'md', className }) {
  const g = POS_GROUP[pos] || 'MF'
  const s = size === 'sm' ? 'min-w-[28px] h-5 text-[10px] px-1' : 'min-w-[32px] h-6 text-[11px] px-1.5'
  return <span className={cx('inline-flex items-center justify-center rounded-md font-heading font-bold shrink-0', POS_CLS[g], s, className)}>{pos}</span>
}
export function GroupDot({ group }) {
  return <span className={cx('inline-block w-2 h-2 rounded-full', GROUP_BY_ID[group]?.color)} />
}
export function FormChips({ form = [], size = 'md' }) {
  const s = size === 'sm' ? 'w-4 h-4 text-[9px]' : 'w-[22px] h-[22px] text-[10px]'
  const pad = [...Array(Math.max(0, 5 - form.length)).fill(null), ...form]
  return (
    <div className="flex items-center gap-1">
      {pad.map((r, i) => (
        <span key={i} className={cx('inline-flex items-center justify-center rounded-full font-bold font-heading', s,
          r === 'V' ? 'bg-accent-green text-[#04230f]' : r === 'E' ? 'bg-surface-600 text-text-body' : r === 'D' ? 'bg-accent-red text-white' : 'border border-dashed border-border-strong text-text-faint')}>
          {r || ''}
        </span>
      ))}
    </div>
  )
}
// Baja de un jugador en una línea: qué lesión tiene y cuánto le queda, o la sanción
export function AbsenceNote({ p, className, wrap = false }) {
  if (!p) return null
  const cls = cx('block text-[11px] leading-tight font-medium text-accent-red', wrap ? 'whitespace-normal' : 'truncate', className)
  if (p.injury || p.susp > 0) return <span className={cls}>{p.injury && injuryLine(p.injury)}{p.injury && p.susp > 0 && ' · '}{p.susp > 0 && `Sancionado${p.suspDetail ? ` por ${p.suspDetail}` : ''} · ${p.susp === 1 ? '1 partido' : `${p.susp} partidos`}`}</span>
  return null
}
// Parte médico completo (ficha del jugador y enfermería): lesión, tiempo de baja, alta prevista y recuperación
export function InjuryCard({ p, today, compact = false, onClick }) {
  if (!p?.injury) return null
  const prog = injuryProgress(p.injury)
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag type={onClick ? 'button' : undefined} onClick={onClick} className={cx('w-full text-left rounded-2xl border border-accent-red/30 bg-accent-red/10', compact ? 'px-3 py-2' : 'px-4 py-3')}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[10px] font-bold uppercase tracking-wide text-accent-red">{compact ? p.name : 'Parte médico'}</div>
          <div className="text-sm font-semibold text-text-primary truncate">{p.injury.name}</div>{p.injury.cause && <div className="text-[11px] text-text-muted">Por {p.injury.cause}</div>}
        </div>
        <div className="text-right shrink-0">
          <div className="text-sm font-bold text-accent-red">{injuryLeft(p.injury)}</div>
          <div className="text-[11px] text-text-muted">Alta prevista: {injuryReturn(p.injury, today)}</div>
        </div>
      </div>
      {prog != null && (
        <div className="mt-2 flex items-center gap-2">
          <div className="flex-1 h-1.5 rounded-full bg-surface-600 overflow-hidden"><div className="h-full rounded-full bg-accent-red" style={{ width: `${Math.round(prog * 100)}%` }} /></div>
          <span className="text-[10px] text-text-muted tabular-nums">{Math.round(prog * 100)}%</span>
        </div>
      )}
    </Tag>
  )
}

export function Chip({ children, color = 'blue', className }) {
  const c = {
    blue: 'bg-accent/12 text-accent', accent: 'bg-accent/12 text-accent', green: 'bg-accent-green/12 text-accent-green', red: 'bg-accent-red/12 text-accent-red',
    gold: 'bg-accent-gold/14 text-accent-gold', orange: 'bg-accent-orange/14 text-accent-orange', sky: 'bg-accent-sky/14 text-accent-sky', gray: 'bg-surface-700 text-text-secondary',
  }[color] || 'bg-surface-700 text-text-secondary'
  return <span className={cx('inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap', c, className)}>{children}</span>
}

// ───────────── Botones ─────────────
export function Button({ children, variant = 'primary', size = 'md', className, ...props }) {
  const v = {
    primary: 'bg-accent hover:bg-accent-strong text-on-accent border border-transparent shadow-[0_6px_20px_-10px_var(--accent)]',
    secondary: 'bg-surface-700 hover:bg-surface-600 text-text-primary border border-border-strong',
    amber: 'bg-accent-gold hover:brightness-105 text-[#2b1b00] border border-transparent',
    green: 'bg-accent-green hover:brightness-105 text-[#04230f] border border-transparent',
    danger: 'bg-accent-red hover:brightness-105 text-white border border-transparent',
    ghost: 'text-text-secondary hover:text-text-primary hover:bg-surface-700 border border-transparent',
    outline: 'border border-accent/45 text-accent hover:bg-accent/10',
  }[variant]
  const s = size === 'sm' ? 'px-3.5 h-8 text-xs' : size === 'lg' ? 'px-6 h-12 text-[15px]' : 'px-4 h-10 text-[13px]'
  return (
    <button type="button" className={cx('inline-flex items-center justify-center gap-1.5 rounded-full font-bold whitespace-nowrap transition disabled:opacity-45 disabled:pointer-events-none', v, s, className)} {...props}>
      {children}
    </button>
  )
}
export function IconButton({ children, className, ...props }) {
  return <button type="button" className={cx('inline-flex items-center justify-center w-9 h-9 rounded-full text-text-secondary hover:text-text-primary hover:bg-surface-700 transition-colors', className)} {...props}>{children}</button>
}

// ───────────── Tarjetas ─────────────
export function Card({ title, action, children, className, bodyClass, flush }) {
  return (
    <section className={cx('rounded-3xl border border-border-default bg-surface-800 overflow-hidden', className)}>
      {(title || action) && (
        <div className={cx('px-5 pt-4 flex items-center justify-between gap-3', flush ? 'pb-3 border-b border-border-default' : 'pb-1')}>
          {typeof title === 'string' ? <h3 className="font-heading text-[15px] font-semibold text-text-primary">{title}</h3> : title}
          {action}
        </div>
      )}
      <div className={cx(flush ? '' : 'p-5', !flush && (title || action) && 'pt-3', bodyClass)}>{children}</div>
    </section>
  )
}
export function CardLink({ children, onClick }) {
  return <button type="button" onClick={onClick} className="text-xs font-semibold text-accent hover:underline underline-offset-4">{children}</button>
}
export function PageTitle({ children, sub, right, eyebrow }) {
  return (
    <div className="mt-6 mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        {eyebrow && <div className="text-xs font-semibold text-accent mb-1.5">{eyebrow}</div>}
        <h2 className="font-heading text-[28px] lg:text-[34px] font-bold tracking-tight text-text-primary leading-none">{children}</h2>
        {sub && <p className="text-sm text-text-muted mt-2">{sub}</p>}
      </div>
      {right}
    </div>
  )
}
export function SummaryCard({ label, value, sub, accent, icon }) {
  return (
    <div className="rounded-2xl border border-border-default bg-surface-800 px-4 py-3.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-text-muted">{label}</span>
        {icon}
      </div>
      <div className={cx('font-heading text-[26px] font-bold mt-1 tabular-nums leading-tight tracking-tight', accent || 'text-text-primary')}>{value}</div>
      {sub && <div className="text-[11px] text-text-muted mt-0.5 truncate">{sub}</div>}
    </div>
  )
}
export function Tabs({ tabs, value, onChange, className }) {
  return (
    // todas las pestañas a la vista: si no caben en una fila, pasan a la siguiente (antes se escondían por la derecha)
    <div className={cx('flex flex-wrap items-center gap-1.5 pb-1', className)}>
      {tabs.map((t) => (
        <button key={t.id} type="button" onClick={() => onChange(t.id)}
          className={cx('inline-flex items-center px-4 max-[359px]:px-3 h-9 rounded-full text-[13px] font-semibold whitespace-nowrap border transition-colors',
            value === t.id ? 'bg-text-primary text-surface-900 border-transparent' : 'text-text-secondary border-border-strong hover:text-text-primary hover:bg-surface-700')}>
          {t.label}{t.count != null && <span className={cx('ml-1.5 px-1.5 rounded-full text-[10px] leading-4', value === t.id ? 'bg-surface-900/15' : 'bg-surface-700 text-text-muted')}>{t.count}</span>}
        </button>
      ))}
    </div>
  )
}
export function Segmented({ options, value, onChange, size = 'md', className }) {
  return (
    <div className={cx('inline-flex flex-wrap max-w-full bg-surface-700 rounded-[18px] p-1 border border-border-default', className)}>
      {options.map((o) => (
        <button key={o.id} type="button" onClick={() => onChange(o.id)} title={o.title}
          className={cx('rounded-full font-semibold transition-colors whitespace-nowrap', size === 'sm' ? 'text-[11px] px-2.5 max-[359px]:px-2 h-7' : 'text-xs px-3.5 max-[359px]:px-2.5 h-8',
            value === o.id ? 'bg-text-primary text-surface-900 shadow-sm' : 'text-text-muted hover:text-text-primary')}>
          {o.label}
        </button>
      ))}
    </div>
  )
}
export function StatBar({ label, value, max = 99, color, right }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100))
  return (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-xs text-text-muted">{label}</span>
        <span className="text-xs font-bold text-text-primary tabular-nums">{right ?? Math.round(value)}</span>
      </div>
      <div className="bar-track"><div className="bar-fill" style={{ width: pct + '%', background: color || barColor(max === 100 ? value * 0.99 : value) }} /></div>
    </div>
  )
}
// color de la forma física (verde: fresco · amarillo · naranja · rojo: muy cansado)
export const fitnessColor = (v) => (v >= 85 ? '#2fcf74' : v >= 70 ? '#b5e83a' : v >= 55 ? '#f5b83d' : '#f2554a')
export function FitnessBar({ value, className, barClassName = 'w-12' }) {
  return (
    <div className={cx('flex items-center gap-1.5', className)} title={`Forma física ${Math.round(value)}%`}>
      <div className={cx('bar-track', barClassName)}><div className="bar-fill" style={{ width: Math.max(0, Math.min(100, value)) + '%', background: fitnessColor(value) }} /></div>
      <span data-fit-num className="text-[11px] tabular-nums text-text-muted w-6">{Math.round(value)}</span>
    </div>
  )
}
export function MoraleDot({ value }) {
  const c = value >= 85 ? '#2fcf74' : value >= 70 ? '#b5e83a' : value >= 50 ? '#f5b83d' : value >= 35 ? '#fb8c3c' : '#f2554a'
  return <span className="inline-block w-2.5 h-2.5 rounded-full ring-2 ring-surface-800" style={{ background: c }} title={`Moral ${Math.round(value)}`} />
}

// ───────────── Modal ─────────────
export function Modal({ open = true, onClose, children, maxWidth = 'max-w-2xl', className, bodyRef, initialScroll }) {
  const box = useRef(null)
  // al volver a una ventana (p. ej. del informe de otro partido a tu jornada) se queda donde estaba
  useLayoutEffect(() => { if (initialScroll && box.current) box.current.scrollTop = initialScroll }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose && onClose()
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = '' }
  }, [onClose])
  // botón «atrás» del móvil: cierra esta ventana
  useBackLayer(open && !!onClose, onClose)
  if (!open) return null
  // Se dibuja en una capa aparte (#mfc-layer, junto a la página): así ningún elemento de la página que la contiene
  // (una etiqueta <label>, un botón…) recibe sus toques. Dentro de una <label>, cada toque en la ventana «pulsaba»
  // también el botón que la abre y no había forma de cerrarla.
  const layer = typeof document !== 'undefined' ? document.getElementById('mfc-layer') : null
  const node = (
    <div className={cx('fixed inset-0 z-[80] flex items-end sm:items-center justify-center sm:p-4', !initialScroll && 'animate-fade-in')}>
      <div className="absolute inset-0 bg-overlay backdrop-blur-[2px]" onClick={onClose} />
      <div ref={(el) => { box.current = el; if (bodyRef) bodyRef.current = el }} role="dialog" aria-modal="true" className={cx('relative w-full bg-surface-800 border border-border-strong rounded-t-3xl sm:rounded-3xl shadow-2xl sheet-max overflow-y-auto pb-[env(safe-area-inset-bottom)] sm:pb-0', !initialScroll && 'animate-slide-up', maxWidth, className)}>
        {children}
      </div>
    </div>
  )
  return layer ? createPortal(node, layer) : node
}
export function ModalHeader({ children, onClose, sub }) {
  return (
    <div className="px-6 py-4 border-b border-border-default flex items-center justify-between gap-3 sticky top-0 bg-surface-800/95 glass z-10">
      <div className="min-w-0">
        <h3 className="font-heading text-lg font-bold text-text-primary truncate tracking-tight">{children}</h3>
        {sub && <p className="text-xs text-text-muted mt-0.5">{sub}</p>}
      </div>
      {onClose && <IconButton onClick={onClose} aria-label="Cerrar"><XIcon /></IconButton>}
    </div>
  )
}

// ───────────── Camiseta (marcador de jugador) ─────────────
export function kitBackground(kit) {
  if (!kit) return '#334155'
  const { pattern, primary, secondary } = kit
  if (pattern === 'stripes') return `repeating-linear-gradient(90deg, ${primary} 0 18%, ${secondary} 18% 33%)`
  if (pattern === 'hoops') return `repeating-linear-gradient(180deg, ${primary} 0 20%, ${secondary} 20% 36%)`
  if (pattern === 'sash') return `linear-gradient(135deg, ${primary} 0 38%, ${secondary} 38% 58%, ${primary} 58%)`
  if (pattern === 'sashdual') return `linear-gradient(135deg, ${primary} 0 36%, ${secondary} 36% 46%, #1648ab 46% 56%, ${primary} 56%)`
  if (pattern === 'halves') return `linear-gradient(90deg, ${primary} 0 50%, ${secondary} 50%)`
  if (pattern === 'checks') return `conic-gradient(${primary} 0 25%, ${secondary} 0 50%, ${primary} 0 75%, ${secondary} 0)`
  if (pattern === 'center') return `linear-gradient(90deg, ${primary} 0 40%, ${secondary} 40% 60%, ${primary} 60%)`
  if (pattern === 'band') return `linear-gradient(180deg, ${primary} 0 40%, ${secondary} 40% 60%, ${primary} 60%)`
  if (primary !== secondary) return `linear-gradient(180deg, ${primary} 0 72%, ${secondary} 72%)`
  return primary
}
export function isLightColor(hex) {
  let h = String(hex || '').replace('#', '')
  if (h.length === 3) h = h.split('').map((c) => c + c).join('')
  const n = parseInt(h, 16)
  if (isNaN(n)) return true
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255
  return 0.299 * r + 0.587 * g + 0.114 * b > 150
}
const SHIRT = 'M17 5 L9 8.2 L2.5 15.5 L7.6 21.6 L12 18.8 L12 44.5 Q12 45.5 13 45.5 L35 45.5 Q36 45.5 36 44.5 L36 18.8 L40.4 21.6 L45.5 15.5 L39 8.2 L31 5 C29.6 8.3 27 10 24 10 C21 10 18.4 8.3 17 5 Z'
export function KitShirt({ kit, number, size = 44, className, ring }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  const k = kit || { pattern: 'solid', primary: '#64748b', secondary: '#64748b', number: '#ffffff' }
  const prim = k.primary, sec = k.secondary || k.primary
  let deco = null
  if (k.pattern === 'stripes') deco = [9.5, 18.5, 27.5, 36.5].map((x) => <rect key={x} x={x} y="0" width="4.6" height="48" fill={sec} />)
  else if (k.pattern === 'hoops') deco = [15, 25, 35].map((y) => <rect key={y} x="0" y={y} width="48" height="5" fill={sec} />)
  else if (k.pattern === 'sash') deco = <path d="M0 9 L9 3 L48 41 L48 48 L40 48 Z" fill={sec} />
  else if (k.pattern === 'sashdual') deco = <g><path d="M0 9 L5 5 L48 43 L48 48 L44 48 Z" fill={sec} /><path d="M5 5 L10 1 L48 38 L48 43 Z" fill="#1648ab" /></g>
  else if (k.pattern === 'halves') deco = <rect x="24" y="0" width="24" height="48" fill={sec} />
  else if (k.pattern === 'checks') deco = <g fill={sec}><rect x="0" y="0" width="24" height="24"/><rect x="24" y="24" width="24" height="24"/></g>
  else if (k.pattern === 'center') deco = <rect x="20" y="0" width="8" height="48" fill={sec} />
  else if (k.pattern === 'band') deco = <rect x="0" y="20" width="48" height="8" fill={sec} />
  else if (prim !== sec) deco = <g fill={sec}><rect x="0" y="40.5" width="48" height="8" /><path d="M2.5 15.5 L7.6 21.6 L9.4 20.4 L4.4 13.4 Z" /><path d="M45.5 15.5 L40.4 21.6 L38.6 20.4 L43.6 13.4 Z" /></g>
  const numColor = k.number || '#ffffff'
  const lightNum = isLightColor(numColor)
  const n = String(number ?? '')
  return (
    <span className={cx('relative inline-flex items-center justify-center shrink-0', className)} style={{ width: size, height: size }}>
      {ring && <span className="absolute rounded-full" style={{ inset: -size * 0.08, boxShadow: `0 0 0 2px ${ring}`, background: `color-mix(in oklab, ${ring} 16%, transparent)` }} />}
      <svg viewBox="0 0 48 48" width={size} height={size} className="relative overflow-visible" style={{ filter: 'drop-shadow(0 3px 4px rgba(0,0,0,0.45))' }}>
        <defs>
          <clipPath id={`c${uid}`}><path d={SHIRT} /></clipPath>
          <linearGradient id={`g${uid}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff" stopOpacity="0.22" /><stop offset="0.55" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity="0.18" /></linearGradient>
        </defs>
        <g clipPath={`url(#c${uid})`}>
          <rect width="48" height="48" fill={prim} />
          {deco}
          <rect width="48" height="48" fill={`url(#g${uid})`} />
          <path d="M17 5 C18.4 8.3 21 10 24 10 C27 10 29.6 8.3 31 5" fill="none" stroke="rgba(0,0,0,0.3)" strokeWidth="2" />
        </g>
        <path d={SHIRT} fill="none" stroke="rgba(0,0,0,0.38)" strokeWidth="1" />
        <text x="24" y={n.length > 1 ? 32.5 : 33} textAnchor="middle" fontFamily="'Space Grotesk', sans-serif" fontWeight="700" fontSize={n.length > 1 ? 15 : 17} fill={numColor}
          stroke={lightNum ? 'rgba(0,0,0,0.6)' : 'rgba(255,255,255,0.75)'} strokeWidth="2.4" strokeLinejoin="round" style={{ paintOrder: 'stroke' }}>{n}</text>
      </svg>
    </span>
  )
}
// Alias por compatibilidad
export const KitDot = KitShirt

export function Empty({ children }) {
  return <div className="text-center text-sm text-text-muted py-10">{children}</div>
}

// ───────────── Iconos ─────────────
const I = ({ d, className = 'w-5 h-5', sw = 1.8, fill = 'none' }) => (
  <svg className={className} fill={fill} stroke="currentColor" strokeWidth={sw} viewBox="0 0 24 24" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
)
export const XIcon = (p) => <I {...p} d="M6 18L18 6M6 6l12 12" />
export const SunIcon = (p) => <I {...p} d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364-.707-.707M6.343 6.343l-.707-.707m12.728 0-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0z" />
export const MoonIcon = (p) => <I {...p} d="M20.354 15.354A9 9 0 0 1 8.646 3.646 9.003 9.003 0 0 0 12 21a9.003 9.003 0 0 0 8.354-5.646z" />
export const BellIcon = (p) => <I {...p} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0 1 18 14.158V11a6.002 6.002 0 0 0-4-5.659V5a2 2 0 1 0-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 1 1-6 0v-1m6 0H9" />
export const CalIcon = (p) => <I {...p} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2z" />
export const ChevronDown = (p) => <I {...p} d="M19 9l-7 7-7-7" />
export const CheckIcon = (p) => <I {...p} d="M5 13l4 4L19 7" sw={2.4} />
export const ChevronRight = (p) => <I {...p} d="M9 5l7 7-7 7" />
export const ChevronLeft = (p) => <I {...p} d="M15 19l-7-7 7-7" />
export const PlayIcon = (p) => <I {...p} d="M5 3l14 9-14 9V3z" fill="currentColor" sw={0} />
export const PauseIcon = (p) => <I {...p} d="M8 5v14M16 5v14" sw={3} />
export const FastIcon = (p) => <I {...p} d="M13 5l7 7-7 7M5 5l7 7-7 7" />
export const SkipIcon = (p) => <I {...p} d="M5 5l10 7-10 7V5zM19 5v14" />
export const UsersIcon = (p) => <I {...p} d="M17 20h5v-2a3 3 0 0 0-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 0 1 5.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 0 1 9.288 0M15 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0z" />
export const HomeIcon = (p) => <I {...p} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 0 0 1 1h3m10-11l2 2m-2-2v10a1 1 0 0 1-1 1h-3m-6 0a1 1 0 0 0 1-1v-4a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v4a1 1 0 0 0 1 1m-6 0h6" />
export const PitchIcon = (p) => <I {...p} d="M4 4h16v16H4zM4 12h16M12 4v3m0 10v3M9 12a3 3 0 1 0 6 0 3 3 0 0 0-6 0" />
export const SwapIcon = (p) => <I {...p} d="M7 16V4m0 0L3 8m4-4 4 4m6 0v12m0 0 4-4m-4 4-4-4" />
export const TrophyIcon = (p) => <I {...p} d="M8 21h8m-4-4v4m-5-17h10v5a5 5 0 0 1-10 0V4zM7 6H4v2a3 3 0 0 0 3 3m10-5h3v2a3 3 0 0 1-3 3" />
export const CoinIcon = (p) => <I {...p} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z" />
export const SearchIcon = (p) => <I {...p} d="M21 21l-6-6m2-5a7 7 0 1 1-14 0 7 7 0 0 1 14 0z" />
export const StarIcon = ({ filled, className = 'w-4 h-4' }) => <svg className={className} viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8"><path strokeLinejoin="round" d="M11.48 3.5a.56.56 0 0 1 1.04 0l2.13 5.11c.08.2.27.33.48.35l5.52.44c.5.04.7.66.32.99l-4.2 3.6a.56.56 0 0 0-.18.56l1.28 5.39a.56.56 0 0 1-.84.61l-4.72-2.88a.56.56 0 0 0-.59 0l-4.72 2.88a.56.56 0 0 1-.84-.61l1.28-5.39a.56.56 0 0 0-.18-.56l-4.2-3.6a.56.56 0 0 1 .32-.99l5.52-.44a.56.56 0 0 0 .48-.35L11.48 3.5z" /></svg>
export const LockIcon = (p) => <I {...p} d="M12 15v2m-6 4h12a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2zm10-10V7a4 4 0 0 0-8 0v4h8z" />
export const MenuIcon = (p) => <I {...p} d="M4 6h16M4 12h16M4 18h16" />
export const InfoIcon = (p) => <I {...p} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z" />
export const BallIcon = ({ className = 'w-4 h-4' }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><circle cx="12" cy="12" r="9" /><path d="M12 7.5l3.5 2.5-1.3 4h-4.4l-1.3-4L12 7.5zM12 3v4.5M15.5 10l4.6-1.6M14.2 14l2.8 4.2M9.8 14L7 18.2M8.5 10L3.9 8.4" /></svg>
)
export const CardIcon = ({ color = '#f5b83d', className = 'w-3 h-4' }) => <span className={cx('inline-block rounded-[2px] shrink-0', className)} style={{ background: color }} />
export const CrossIcon = ({ className = 'w-4 h-4' }) => <svg className={className} viewBox="0 0 24 24" fill="none" stroke="#f2554a" strokeWidth="3"><path d="M12 5v14M5 12h14" /></svg>
export const SubIcon = ({ className = 'w-4 h-4' }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M7 4v13m0 0-3-3m3 3 3-3" stroke="#2fcf74" /><path d="M17 20V7m0 0-3 3m3-3 3 3" stroke="#f2554a" /></svg>
)
export const ShieldIcon = (p) => <I {...p} d="M12 3l7.5 3v5.5c0 4.6-3.2 8.2-7.5 9.5-4.3-1.3-7.5-4.9-7.5-9.5V6L12 3z" />
export const ChartIcon = (p) => <I {...p} d="M4 20h16M7 16v-5m5 5V7m5 9v-8" />
export const InboxIcon = (p) => <I {...p} d="M4 13h4l1.5 3h5L16 13h4M5.5 5h13L21 13v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-5l2.5-8z" />
export const SparkIcon = (p) => <I {...p} d="M12 3v4m0 10v4M3 12h4m10 0h4M6.3 6.3l2.5 2.5m6.4 6.4 2.5 2.5m0-11.4-2.5 2.5m-6.4 6.4-2.5 2.5" />

// ───────────── Selector propio del juego ─────────────
// Sustituye a <select>: en el móvil el selector nativo abre la ventana del sistema (la de Android/Google), que no tiene
// nada que ver con el juego. Botón con el valor actual → hoja inferior con la lista: buscador si es larga, grupos con
// cabecera fija (con bandera, si la hay) y ✓ en el elegido, que aparece ya a la vista al abrir.
// options: [{ value, label, short?, sub?, icon?, group?, groupIcon?, disabled? }]
const normTxt = (x) => String(x ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
export function Picker({ value, onChange, options, label, title, placeholder = '—', disabled, className, valueClassName, prefix, search, renderValue, chevron = true, testId }) {
  const [open, setOpen] = useState(false)
  const cur = options.find((o) => String(o.value) === String(value))
  return (
    <>
      <button type="button" disabled={disabled} onClick={() => setOpen(true)} aria-label={label} aria-haspopup="listbox" aria-expanded={open} data-testid={testId}
        className={cx('inline-flex items-center gap-1.5 min-w-0 text-left disabled:opacity-50 disabled:cursor-not-allowed', className)}>
        {prefix}
        {cur?.icon && !renderValue && <span className="shrink-0 inline-flex">{cur.icon}</span>}
        <span className={cx('truncate min-w-0', valueClassName)}>{renderValue ? renderValue(cur) : cur ? (cur.short || cur.label) : placeholder}</span>
        {chevron && <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-60" />}
      </button>
      {open && <PickerSheet title={title || label} options={options} value={value} search={search ?? options.length > 12}
        onClose={() => setOpen(false)} onPick={(v) => { setOpen(false); if (String(v) !== String(value)) onChange(v) }} />}
    </>
  )
}

// Carga por partes: al abrir solo se dibujan las primeras opciones (y hasta el elegido); el resto, al ir bajando por la
// lista. En el selector de competición son 340 opciones con 400 escudos: dibujarlas todas de golpe tardaba casi 2 s en un
// móvil modesto. El buscador busca siempre en todas.
const PICK_STEP = 60
function PickerSheet({ title, options, value, search, onClose, onPick }) {
  const [q, setQ] = useState('')
  const listRef = useRef(null)
  const nq = normTxt(q.trim())
  const shown = nq ? options.filter((o) => normTxt(o.label).includes(nq) || normTxt(o.group).includes(nq) || normTxt(o.sub).includes(nq)) : options
  const [lim, setLim] = useState(() => ({ q: '', n: Math.max(PICK_STEP, options.findIndex((o) => String(o.value) === String(value)) + 1 + PICK_STEP / 2) }))
  const limit = lim.q === nq ? lim.n : PICK_STEP
  const visible = limit < shown.length ? shown.slice(0, limit) : shown
  const loadMore = () => {
    const el = listRef.current
    if (!el || visible.length >= shown.length) return
    if (el.scrollTop + el.clientHeight > el.scrollHeight - 700) setLim({ q: nq, n: limit + PICK_STEP })
  }
  // si lo dibujado no llena la lista (o se ha bajado muy rápido), se dibuja otra parte
  useEffect(loadMore)
  // el elegido, centrado en la lista al abrir (sin mover la página de detrás)
  useLayoutEffect(() => {
    const list = listRef.current
    const el = list?.querySelector('[aria-selected="true"]')
    if (!list || !el) return
    let top = Math.max(0, el.offsetTop - list.clientHeight / 2 + el.offsetHeight / 2)
    // si su grupo empieza justo debajo del borde, arriba queda la cabecera de su grupo (no la del anterior, ya vacía)
    const block = el.parentElement
    if (block && block !== list && block.offsetTop > top && block.offsetTop < top + 56) top = block.offsetTop
    list.scrollTop = top
  }, [])
  // cada grupo en su propio bloque: su cabecera se queda arriba mientras se ven sus opciones y se va con ellas
  const blocks = []
  visible.forEach((o, i) => {
    const sel = String(o.value) === String(value)
    const btn = (
      <button key={'o' + i} type="button" role="option" aria-selected={sel} disabled={o.disabled} onClick={() => onPick(o.value)}
        className={cx('w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors', sel ? 'bg-accent/12 text-accent' : 'text-text-body hover:bg-surface-700/60 active:bg-surface-700', o.disabled && 'opacity-40')}>
        {o.icon && <span className="shrink-0 inline-flex">{o.icon}</span>}
        <span className="flex-1 min-w-0">
          <span className={cx('block truncate text-sm', sel ? 'font-bold' : 'font-medium text-text-primary')}>{o.label}</span>
          {o.sub && <span className="block truncate text-[11px] text-text-muted">{o.sub}</span>}
        </span>
        {sel && <CheckIcon className="w-4 h-4 shrink-0" />}
      </button>
    )
    const last = blocks[blocks.length - 1]
    if (last && last.group === (o.group || null)) last.items.push(btn)
    else blocks.push({ group: o.group || null, icon: o.groupIcon, items: [btn], key: i })
  })
  const rows = blocks.map((b) => (
    <div key={'b' + b.key}>
      {b.group && <div className="sticky top-0 z-[1] px-4 pt-3 pb-1.5 bg-surface-800 text-[10px] font-bold uppercase tracking-[0.08em] text-text-faint flex items-center gap-2 border-b border-border-default/60">{b.icon}{b.group}</div>}
      {b.items}
    </div>
  ))
  return (
    <Modal onClose={onClose} maxWidth="max-w-md" className="flex flex-col !overflow-hidden">
      <div data-testid="picker-sheet" className="px-5 pt-4 pb-3 border-b border-border-default flex items-center justify-between gap-3 shrink-0">
        <h3 className="font-heading text-base font-bold text-text-primary truncate">{title}</h3>
        <IconButton onClick={onClose} aria-label="Cerrar"><XIcon /></IconButton>
      </div>
      {search && (
        <div className="px-4 py-2.5 border-b border-border-default shrink-0">
          <div className="relative">
            <SearchIcon className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar…" aria-label="Buscar" type="search"
              className="w-full rounded-xl bg-surface-900/60 border border-border-strong pl-9 pr-3 py-2 text-sm text-text-primary placeholder:text-text-faint focus:outline-none focus:ring-2 focus:ring-accent/40" />
          </div>
        </div>
      )}
      <div ref={listRef} role="listbox" aria-label={title} onScroll={loadMore} className="relative overflow-y-auto overscroll-contain min-h-0 flex-1 pb-2.5">
        {rows.length ? rows : <div className="px-4 py-8 text-center text-sm text-text-muted">Sin resultados</div>}
      </div>
    </Modal>
  )
}

// «Agentes libres»: los jugadores sin club aparecen como si fueran un equipo más con ese nombre
export const FREE_AGENTS = 'Agentes libres'
export function FreeAgentCrest({ className = 'w-5 h-5' }) {
  return (
    <span className={cx('inline-flex items-center justify-center rounded-full bg-accent-green/15 text-accent-green ring-1 ring-accent-green/40 shrink-0', className)} title={FREE_AGENTS} role="img" aria-label={FREE_AGENTS}>
      <svg viewBox="0 0 24 24" className="w-[62%] h-[62%]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="3.6" /><path d="M4.8 20.2c1.3-3.7 4.1-5.6 7.2-5.6s5.9 1.9 7.2 5.6" /></svg>
    </span>
  )
}

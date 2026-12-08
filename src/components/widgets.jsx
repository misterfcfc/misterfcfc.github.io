import { RedCards, expulsions } from './RedCards'
import { useGame } from '../store'
import { canPromote, upperLeague } from '../game/world/season'
import { Crest, FormChips, cx, Chip, Flag, PosBadge, RatingBadge, AbsenceNote } from './ui'
import { fmtDateWeek, fmtDateShort, money } from '../game/utils'
import { teamStrength, compName, roundLabel } from '../game/career'
import { CompLogo } from './CompLogo'

// Estilo de cada zona de la clasificación (clases literales para Tailwind)
export const ZONE_STYLE = {
  ucl: { dot: 'bg-accent-sky', ring: 'ring-accent-sky text-accent-sky' },
  uclq: { dot: 'bg-accent-sky/50', ring: 'ring-accent-sky/60 text-accent-sky' },
  uel: { dot: 'bg-accent-orange', ring: 'ring-accent-orange text-accent-orange' },
  uecl: { dot: 'bg-accent-green', ring: 'ring-accent-green text-accent-green' },
  up: { dot: 'bg-accent-green', ring: 'ring-accent-green text-accent-green' },
  upq: { dot: 'bg-accent-teal', ring: 'ring-accent-teal text-accent-teal' },
  po: { dot: 'bg-accent-violet', ring: 'ring-accent-violet text-accent-violet' },
  downq: { dot: 'bg-accent-gold', ring: 'ring-accent-gold text-accent-gold' },
  down: { dot: 'bg-accent-red', ring: 'ring-accent-red text-accent-red' },
}
export function zoneAt(zones, pos) {
  if (!zones) return null
  return zones.find((z) => !z.side && pos >= z.from && pos <= z.to) || zones.find((z) => pos >= z.from && pos <= z.to) || null
}

// Zona de una fila teniendo en cuenta a los filiales (no ocupan plaza de ascenso: la hereda el siguiente)
const UP_KINDS = new Set(['up', 'upq'])
export function zoneForRow(st, zones, row, rows) {
  if (!zones || !zones.length) return null
  const z = zoneAt(zones, row.pos)
  const lid = st.clubs[row.id]?.league
  const upTier = lid ? (upperLeague(lid)?.tier ?? 0) : 0
  const blocked = (id) => !!st.clubs[id]?.reserve && !canPromote(st, id, upTier)
  if (blocked(row.id)) return z && UP_KINDS.has(z.kind) ? null : z
  if (!rows) return z
  let ahead = 0
  for (const r of rows) if (r.pos < row.pos && blocked(r.id)) ahead++
  if (!ahead) return z
  const z2 = zoneAt(zones, row.pos - ahead)
  return z2 && UP_KINDS.has(z2.kind) ? z2 : z
}

export function CompBadge({ compId, small, label }) {
  const { state } = useGame()
  const id = compId || state.clubs[state.clubId].league
  const text = label || compName(state, id)
  const comp = state.comps[id]
  // con el logo real de la competición (los amistosos, con el punto de siempre)
  const logo = comp && comp.kind !== 'friendly'
  return (
    <span className={cx('inline-flex items-center gap-1.5 rounded-full border border-border-strong bg-surface-700/60 text-text-secondary font-semibold whitespace-nowrap max-w-full', small ? 'h-6 text-[10px]' : 'h-7 text-[11px]', logo ? (small ? 'pl-1 pr-2' : 'pl-1 pr-2.5') : small ? 'px-2' : 'px-2.5')}>
      {logo ? <CompLogo comp={comp} className={small ? 'w-[18px] h-[18px]' : 'w-5 h-5'} /> : <span className="w-1.5 h-1.5 rounded-full bg-accent shrink-0" />}
      <span className="truncate">{text}</span>
    </span>
  )
}

export function StandingRow({ row, isUser, zones, rows, onClick }) {
  const { state } = useGame()
  const z = zoneForRow(state, zones, row, rows)
  const st = z && ZONE_STYLE[z.kind]
  return (
    <button type="button" onClick={onClick} className={cx('w-full grid grid-cols-[26px_1fr_22px_30px_22px_22px_22px_30px] gap-1 px-4 items-center text-left relative', isUser ? 'py-2.5 bg-accent/10' : 'py-2 hover:bg-surface-700/40')}>
      <span className={cx('w-[22px] h-[22px] rounded-full text-[11px] font-heading font-bold flex items-center justify-center', st ? cx('ring-1 ring-inset', st.ring) : 'text-text-muted')} title={z?.label}>{row.pos}</span>
      <span className="flex items-center gap-2 min-w-0">
        <Crest id={row.id} className="w-5 h-5" />
        <span className={cx('text-xs truncate', isUser ? 'text-text-primary font-semibold' : 'text-text-body')}>{state.clubs[row.id]?.name}</span>
        {row.move ? <span className={cx('shrink-0 text-[9px] font-bold tabular-nums', row.move > 0 ? 'text-accent-green' : 'text-accent-red')} title={row.move > 0 ? `Sube ${row.move}` : `Baja ${-row.move}`}>{row.move > 0 ? '▲' : '▼'}{Math.abs(row.move)}</span> : null}
      </span>
      <span className="text-[11px] text-center text-text-muted tabular-nums">{row.pj}</span>
      <span className={cx('text-xs text-center font-heading font-bold tabular-nums', isUser ? 'text-accent' : 'text-text-primary')}>{row.pts}</span>
      <span className="text-[11px] text-center text-text-muted tabular-nums">{row.g}</span>
      <span className="text-[11px] text-center text-text-muted tabular-nums">{row.e}</span>
      <span className="text-[11px] text-center text-text-muted tabular-nums">{row.p}</span>
      <span className="text-[11px] text-right text-text-muted tabular-nums">{row.dg > 0 ? '+' : ''}{row.dg}</span>
    </button>
  )
}

export function StandingHead() {
  return (
    <div className="grid grid-cols-[26px_1fr_22px_30px_22px_22px_22px_30px] gap-1 px-4 py-2 text-[11px] font-semibold text-text-faint border-b border-border-default">
      <span>#</span><span>Equipo</span><span className="text-center">PJ</span><span className="text-center">Pts</span><span className="text-center">G</span><span className="text-center">E</span><span className="text-center">P</span><span className="text-right">DG</span>
    </div>
  )
}

export function ZoneLegend({ zones }) {
  const seen = new Set()
  const list = (zones || []).filter((z) => { const k = z.kind + z.label; if (seen.has(k)) return false; seen.add(k); return true })
  if (!list.length) return null
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] text-text-muted">
      {list.map((z) => <span key={z.kind + z.label} className="inline-flex items-center gap-1.5"><span className={cx('w-2.5 h-2.5 rounded-full', ZONE_STYLE[z.kind]?.dot)} />{z.label}</span>)}
    </div>
  )
}

export function TeamBlock({ clubId, row, align = 'center' }) {
  const { state, setModal } = useGame()
  const c = state.clubs[clubId]
  return (
    <button type="button" onClick={() => setModal({ type: 'club', clubId })} className={cx('flex flex-col items-center gap-2 flex-1 min-w-0 group', align)}>
      <Crest id={clubId} className="w-16 h-16 md:w-24 md:h-24 group-hover:scale-105 transition-transform drop-shadow-[0_8px_16px_rgba(0,0,0,0.35)]" />
      <span className="font-heading text-base md:text-[22px] font-bold tracking-tight text-text-primary text-center leading-tight">{c.name}</span>
      {row && row.pj > 0 ? <span className="text-[11px] text-text-muted">{row.pos}.º · {row.pts} pts</span> : <span className="text-[11px] text-text-muted">Media del once {teamStrength(state, clubId).toFixed(0)}</span>}
      {row && <FormChips form={row.form} />}
    </button>
  )
}

// Abreviatura de competición/ronda para listas compactas
export function fixtureTag(st, f) {
  const comp = st.comps[f.comp]
  if (!comp) return ''
  if (comp.kind === 'league') {
    const s = comp.stages[f.stage]
    if (f.round != null) return s.rounds[f.round]?.name?.split(' ')[0]?.slice(0, 5) || 'PO'
    return `J${f.md}`
  }
  if (comp.kind === 'po') return 'PO'
  return comp.abbr || comp.id
}

// Marcador con prórroga y penaltis
export function scoreText(f) {
  if (!f.r) return ''
  return `${f.r.hs}-${f.r.as}`
}
export function scoreNote(f) {
  if (!f.r) return ''
  if (f.r.pens) return `pen. ${f.r.pens[0]}-${f.r.pens[1]}`
  if (f.r.et) return 'pr.'
  return ''
}

export function FixtureLine({ f, perspective, onClick }) {
  const { state } = useGame()
  const home = f.h === perspective
  const opp = home ? f.a : f.h
  let res = null
  if (f.r) {
    const gf = home ? f.r.hs : f.r.as, ga = home ? f.r.as : f.r.hs
    res = gf > ga ? 'V' : gf === ga ? (f.r.pens ? (f.r.pens[home ? 0 : 1] > f.r.pens[home ? 1 : 0] ? 'V' : 'D') : 'E') : 'D'
  }
  const comp = state.comps[f.comp]
  const cont = comp && comp.kind !== 'league'
  return (
    <button type="button" onClick={onClick} className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-surface-700/40 text-left" title={`${compName(state, f.comp)} · ${roundLabel(state, f)}`}>
      <span className={cx('w-10 text-[10px] font-heading font-bold truncate', cont ? 'text-accent-sky' : 'text-text-muted')}>{fixtureTag(state, f)}</span>
      <span className={cx('w-6 h-5 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0', f.neutral ? 'bg-surface-600 text-text-secondary' : home ? 'bg-accent/15 text-accent' : 'bg-surface-600 text-text-secondary')} title={f.neutral ? 'Campo neutral' : home ? 'Local' : 'Visitante'}>{f.neutral ? 'N' : home ? 'L' : 'V'}</span>
      <Crest id={opp} className="w-6 h-6" /><RedCards cards={expulsions(f, home ? 1 : 0)} players={state.players} team={state.clubs[opp]?.name} />
      <RedCards cards={expulsions(f, home ? 0 : 1)} players={state.players} team={state.clubs[perspective]?.name} />
      <span className="text-sm text-text-body truncate flex-1">{state.clubs[opp]?.name}</span>
      {f.r ? (
        <span className="inline-flex items-center gap-1.5 text-xs font-heading font-bold tabular-nums">
          <span className="text-text-primary">{f.r.hs}-{f.r.as}</span>
          {scoreNote(f) && <span className="text-[10px] text-text-muted font-normal">{scoreNote(f)}</span>}
          <span className={cx('w-5 h-5 rounded-full text-[10px] flex items-center justify-center', res === 'V' ? 'bg-accent-green text-[#04230f]' : res === 'E' ? 'bg-surface-600 text-text-body' : 'bg-accent-red text-white')}>{res}</span>
        </span>
      ) : (
        <span className="text-[11px] text-text-muted whitespace-nowrap">{fmtDateShort(f.date)}</span>
      )}
    </button>
  )
}

export function ResultScore({ f, size = 'md' }) {
  const { state } = useGame()
  const s = size === 'sm' ? 'text-sm' : 'text-base'
  const note = scoreNote(f)
  return (
    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
      <span className={cx('flex items-center justify-end gap-2 min-w-0', s)}>
        <span className="truncate text-text-body">{state.clubs[f.h]?.name}</span>
        <RedCards cards={expulsions(f, 0)} players={state.players} team={state.clubs[f.h]?.name} /><Crest id={f.h} className="w-5 h-5" />
      </span>
      <span className="flex flex-col items-center">
        <span className="px-2.5 py-0.5 rounded-full bg-surface-700 font-heading font-bold text-text-primary tabular-nums text-sm min-w-14 text-center">{f.r ? `${f.r.hs} - ${f.r.as}` : fmtDateShort(f.date)}</span>
        {note && <span className="text-[10px] text-text-muted mt-0.5">{note}</span>}
      </span>
      <span className={cx('flex items-center gap-2 min-w-0', s)}>
        <Crest id={f.a} className="w-5 h-5" /><RedCards cards={expulsions(f, 1)} players={state.players} team={state.clubs[f.a]?.name} />
        <span className="truncate text-text-body">{state.clubs[f.a]?.name}</span>
      </span>
    </div>
  )
}

export function PlayerCell({ p, showClub, onClick, sub }) {
  const { state } = useGame()
  return (
    <button type="button" onClick={onClick} className="flex items-center gap-2 min-w-0 text-left group">
      {showClub && p.club ? <Crest id={p.club} className="w-5 h-5" /> : null}
      <Flag code={p.flag} title={p.nat} />
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-text-primary truncate group-hover:text-accent transition-colors">{p.name}</span>
        {sub && <span className="block text-[11px] text-text-muted truncate">{sub}</span>}
        {(p.injury || p.susp > 0) && <AbsenceNote p={p} className="!text-[10px]" />}
      </span>
      {p.injury && <span className="text-accent-red text-[10px] font-bold" title={p.injury.name}>+</span>}
      {p.susp > 0 && <span className="w-2 h-3 rounded-[1px] bg-accent-red inline-block" title="Sancionado" />}
      {p.sold && p.club === state.clubId && <Chip color="gold" className="!px-1 !py-0 !text-[8px]">Vendido</Chip>}
    </button>
  )
}

export function MiniPlayer({ p, right }) {
  return (
    <div className="flex items-center gap-2">
      <PosBadge pos={p.pos} size="sm" />
      <Flag code={p.flag} />
      <span className="text-sm text-text-body truncate flex-1">{p.name}</span>
      {right}
      <RatingBadge value={p.ovr} size="xs" />
    </div>
  )
}

export function WeekDate({ date }) { return <span>{fmtDateWeek(date)}</span> }
export const Money = ({ v, plus }) => <span className="tabular-nums">{money(v, { plus })}</span>

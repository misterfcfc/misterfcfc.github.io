import { RedCards, RedCardDetails, expulsions } from '../components/RedCards'
// Eliminatoria a ida y vuelta: el global y los dos partidos, cada uno con su marcador y sus goleadores (se abre al tocar
// el cruce en el cuadro, o desde el informe de cualquiera de los dos partidos)
import { useRef } from 'react'
import { useGame } from '../store'
import { Modal, ModalHeader, Button, Crest, cx, BallIcon, CheckIcon } from '../components/ui'
import { CompBadge } from '../components/widgets'
import { ResultRow } from '../components/RoundResults'
import { compName } from '../game/career'
import { fxById } from '../game/world/comps'
import { fmtDateWeek, goalMinute } from '../game/utils'

// La eliminatoria, con su competición y su ronda, a partir de su id («UCL:1:2:0» = competición:fase:ronda:cruce)
export function findTie(state, tieId) {
  if (!tieId) return null
  const parts = String(tieId).split(':')
  if (parts.length < 4) return null
  parts.pop()
  const r = Number(parts.pop()), s = Number(parts.pop())
  const comp = state.comps[parts.join(':')]
  const round = comp?.stages?.[s]?.rounds?.[r]
  const tie = round?.ties?.find((x) => x.id === tieId)
  return tie ? { comp, stage: comp.stages[s], round, tie } : null
}

// Partidos de la eliminatoria (en orden), global hasta ahora ([equipo a, equipo b]) y, si ya está decidida, quién pasa
// y cómo (en la prórroga, en los penaltis o por ser el mejor clasificado)
export function tieInfo(state, tie) {
  const fs = (tie?.fx || []).map((id) => fxById(state, id)).filter(Boolean).sort((x, y) => (x.leg || 0) - (y.leg || 0))
  let a = 0, b = 0, any = false
  for (const f of fs) if (f.r) { any = true; if (f.h === tie.a) { a += f.r.hs; b += f.r.as } else { a += f.r.as; b += f.r.hs } }
  const agg = tie?.agg || (any ? [a, b] : null)
  const done = fs.length > 0 && fs.every((f) => f.r)
  const last = fs[fs.length - 1]
  let w = done ? tie.w ?? null : null, how = ''
  if (done && agg) {
    const pens = last.r.pens
    if (w == null) w = agg[0] > agg[1] ? tie.a : agg[1] > agg[0] ? tie.b : pens ? (pens[0] > pens[1] ? last.h : last.a) : tie.a
    if (agg[0] === agg[1]) how = pens ? `en los penaltis (${Math.max(pens[0], pens[1])}-${Math.min(pens[0], pens[1])})` : 'por ser el mejor clasificado'
    else if (last.r.et) how = 'en la prórroga'
  }
  return { fs, agg, done, w, how, next: fs.find((f) => !f.r) || null }
}

// Frase de cómo va la eliminatoria (en verde o en rojo si es la tuya)
function tieStatus(state, tie, info) {
  const name = (id) => state.clubs[id]?.name || '—'
  const mine = tie.a === state.clubId || tie.b === state.clubId
  if (info.done && info.w != null) {
    return { text: `${name(info.w)} gana la eliminatoria${info.how ? ` ${info.how}` : ''}`, cls: mine ? (info.w === state.clubId ? 'text-accent-green' : 'text-accent-red') : 'text-text-secondary', won: true }
  }
  if (info.next && info.fs.some((f) => f.r)) return { text: `Falta la vuelta: ${fmtDateWeek(info.next.date).toLowerCase()}`, cls: 'text-text-secondary' }
  return { text: 'Por jugar', cls: 'text-text-muted' }
}

// Un equipo en el resumen del global
function TeamRow({ id, score, w }) {
  const { state } = useGame()
  const won = w === id
  return (
    <div className={cx('flex items-center gap-2.5 min-h-10 py-1', w != null && !won && 'opacity-55')}>
      <Crest id={id} className="w-7 h-7" />
      <span className={cx('text-[15px] leading-tight flex-1 min-w-0 break-words', id === state.clubId ? 'text-accent font-bold' : won ? 'text-text-primary font-bold' : 'text-text-body font-semibold')}>{state.clubs[id]?.name || '—'}</span>
      {won && <CheckIcon className="w-4 h-4 text-accent-green shrink-0" />}
      <span className="font-heading text-2xl font-extrabold tabular-nums text-text-primary w-8 text-right">{score ?? '–'}</span>
    </div>
  )
}

// Un equipo en el marcador de cada partido: escudo y nombre debajo
function Side({ id, f, side }) {
  const { state } = useGame()
  return (
    <div className="flex flex-col items-center gap-1 min-w-0">
      <span className="inline-flex items-center gap-2"><Crest id={id} className="w-10 h-10" /><RedCards cards={expulsions(f, side)} players={state.players} team={state.clubs[id]?.name} /></span>
      <span className={cx('text-[13px] font-semibold text-center leading-tight break-words max-w-full', id === state.clubId ? 'text-accent' : 'text-text-primary')}>{state.clubs[id]?.name || '—'}</span>
    </div>
  )
}

// Un partido de la eliminatoria: fecha y estadio, marcador y los goleadores de cada equipo
function LegCard({ f, onOpen }) {
  const { state } = useGame()
  const r = f.r
  const label = f.leg === 1 ? 'Ida' : f.leg === 2 ? 'Vuelta' : 'Partido'
  const name = (pid) => state.players[pid]?.name || '—'
  // goleadores de cada equipo, en orden y con todos sus goles juntos («Kostoulas 61' (p), 84'»)
  const goals = (side) => {
    const m = new Map()
    for (const g of r?.g || []) if (g[0] === side) { if (!m.has(g[1])) m.set(g[1], []); m.get(g[1]).push(g) }
    return [...m.entries()].map(([pid, gs]) => ({ pid, mins: gs.map((g) => `${goalMinute(g)}${g[4] ? ' (p)' : ''}`) }))
  }
  const where = f.neutral ? 'Campo neutral' : state.clubs[f.h]?.stadium
  const note = r ? [
    r.wo ? 'No se jugó (resultado administrativo)' : '',
    r.et ? `Tras la prórroga${r.hs90 != null ? ` (90': ${r.hs90}-${r.as90})` : ''}` : '',
    r.pens ? `Penaltis ${r.pens[0]}-${r.pens[1]}` : '',
  ].filter(Boolean).join(' · ') : ''
  const Goal = ({ s, right }) => (
    <li className={cx('flex items-start gap-1.5', right && 'justify-end text-right')}>
      {!right && <BallIcon className="w-3.5 h-3.5 mt-[1px] shrink-0 text-text-muted" />}
      <span className="min-w-0 break-words"><span className="text-text-body">{name(s.pid)}</span> <span className="text-text-muted tabular-nums">{s.mins.map((m, i) => <span key={i}><span className="whitespace-nowrap">{m}{i < s.mins.length - 1 ? ',' : ''}</span>{i < s.mins.length - 1 ? ' ' : ''}</span>)}</span></span>
      {right && <BallIcon className="w-3.5 h-3.5 mt-[1px] shrink-0 text-text-muted" />}
    </li>
  )
  return (
    <section className="rounded-2xl border border-border-default bg-surface-900/40 overflow-hidden" data-testid={`partido-${label.toLowerCase()}`}>
      <div className="px-4 py-2 border-b border-border-default flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span className="font-heading text-[13px] font-bold uppercase tracking-wide text-text-primary">{label}</span>
        <span className="text-[11px] text-text-muted">{[fmtDateWeek(f.date), where].filter(Boolean).join(' · ')}</span>
      </div>
      <div className="px-3 py-3">
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-2">
          <Side id={f.h} f={f} side={0} />
          <div className="pt-1.5 text-center min-w-[64px]">
            {r
              ? <div className="font-heading text-3xl font-extrabold tabular-nums text-text-primary leading-none" data-testid="marcador">{r.hs}<span className="text-text-muted mx-1">:</span>{r.as}</div>
              : <div className="text-xs font-semibold text-text-muted pt-1.5">Por jugar</div>}
          </div>
          <Side id={f.a} f={f} side={1} />
        </div>
        {note && <div className="text-center text-[11px] text-text-secondary mt-2">{note}</div>}
        {r && (r.g?.length > 0 ? (
          <div className="grid grid-cols-2 gap-3 mt-3 text-xs" data-testid="goleadores">
            <ul className="space-y-1">{goals(0).map((x) => <Goal key={x.pid} s={x} right />)}</ul>
            <ul className="space-y-1">{goals(1).map((x) => <Goal key={x.pid} s={x} />)}</ul>
          </div>
        ) : r.hs + r.as === 0 ? <div className="text-center text-[11px] text-text-muted mt-2">Sin goles</div> : null)}
        <RedCardDetails f={f} players={state.players} />
        {r && onOpen && <div className="mt-3 flex justify-center"><Button size="sm" variant="secondary" onClick={onOpen}>Ver el partido</Button></div>}
      </div>
    </section>
  )
}

export default function TieModal({ tieId, back, scroll, onClose }) {
  const { state, setModal } = useGame()
  const bodyRef = useRef(null)
  const found = findTie(state, tieId)
  if (!found) return null
  const { comp, round, tie } = found
  const info = tieInfo(state, tie)
  const status = tieStatus(state, tie, info)
  const close = () => (back ? setModal(back) : onClose())
  // el informe de un partido: al cerrarlo («Volver») se vuelve aquí, al mismo punto
  const openLeg = (f) => setModal({ type: 'report', fixtureId: f.id, back: { type: 'tie', tieId, back, scroll: bodyRef.current?.scrollTop || 0 } })
  return (
    <Modal onClose={close} maxWidth="max-w-lg" bodyRef={bodyRef} initialScroll={scroll}>
      <ModalHeader onClose={close} sub="Eliminatoria a ida y vuelta">{round?.name || 'Eliminatoria'}</ModalHeader>
      <div className="px-5 pt-4 pb-4 border-b border-border-default" data-testid="eliminatoria">
        <div className="flex justify-center mb-3"><CompBadge small compId={comp.id} label={compName(state, comp.id)} /></div>
        <div className="rounded-2xl border border-border-default bg-surface-900/40 px-4 pt-1.5 pb-2">
          <div className="flex justify-end text-[10px] font-semibold uppercase tracking-wide text-text-muted">Global</div>
          <TeamRow id={tie.a} score={info.agg ? info.agg[0] : null} w={info.w} />
          <TeamRow id={tie.b} score={info.agg ? info.agg[1] : null} w={info.w} />
        </div>
        <div className={cx('text-center text-sm font-semibold mt-3', status.cls)} data-testid="eliminatoria-estado">{status.text}</div>
      </div>
      <div className="p-5 space-y-4">
        {info.fs.map((f) => <LegCard key={f.id} f={f} onOpen={() => openLeg(f)} />)}
      </div>
      <div className="px-5 py-4 border-t border-border-default flex justify-end"><Button size="sm" onClick={close}>{back ? 'Volver' : 'Cerrar'}</Button></div>
    </Modal>
  )
}

// En el informe de un partido de ida o de vuelta: el otro partido (con sus goleadores), el global y quién pasa
export function LegsSummary({ f, onOpenTie, onOpenLeg }) {
  const { state } = useGame()
  const found = f?.tie && f.leg ? findTie(state, f.tie) : null
  if (!found) return null
  const { tie } = found
  const info = tieInfo(state, tie)
  const other = info.fs.find((x) => x.id !== f.id)
  if (!other) return null
  const status = tieStatus(state, tie, info)
  const short = (id) => state.clubs[id]?.short || state.clubs[id]?.name || '—'
  // el global, visto desde el local de este partido (como el marcador de arriba)
  const agg = info.agg && (f.h === tie.a ? info.agg : [info.agg[1], info.agg[0]])
  return (
    <div className="mt-4 rounded-2xl border border-border-default bg-surface-900/40 overflow-hidden text-left" data-testid="eliminatoria-resumen">
      <div className="px-4 py-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 border-b border-border-default">
        <span className="text-[11px] font-heading font-bold uppercase tracking-wide text-text-primary">Eliminatoria</span>
        {agg && <span className="text-xs text-text-secondary">Global: {short(f.h)} <b className="font-heading text-text-primary tabular-nums">{agg[0]}-{agg[1]}</b> {short(f.a)}</span>}
      </div>
      <div className="px-4 pt-2 text-[10px] font-semibold uppercase tracking-wide text-text-muted">{other.leg === 1 ? 'Ida' : 'Vuelta'} · {fmtDateWeek(other.date)}</div>
      <ResultRow f={other} onOpen={onOpenLeg} />
      <div className="px-4 py-2.5 border-t border-border-default flex flex-wrap items-center justify-between gap-2">
        <span className={cx('text-xs font-semibold', status.cls)}>{status.text}</span>
        <Button size="sm" variant="secondary" onClick={onOpenTie} data-testid="ver-eliminatoria">Ver la eliminatoria</Button>
      </div>
    </div>
  )
}

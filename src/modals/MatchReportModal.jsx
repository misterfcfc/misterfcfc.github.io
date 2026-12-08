import { RedCards, RedCardDetails, expulsions } from '../components/RedCards'
import { useRef, useState } from 'react'
import { useGame } from '../store'
import { Modal, ModalHeader, Button, Crest, cx, BallIcon, CardIcon, SubIcon, CrossIcon, PosBadge } from '../components/ui'
import { CompBadge, scoreNote } from '../components/widgets'
import { roundLabel } from '../game/career'
import RoundResults, { CountryResults } from '../components/RoundResults'
import { LegsSummary } from './TieModal'
import { eventMinuteLabel } from '../game/engine'
import { fmtDateWeek, fmtInt, matchRatingClass, goalMinute, spanText } from '../game/utils'

const ICON = {
  goal: <BallIcon className="w-4 h-4 text-accent-green" />, yellow: <CardIcon color="#f59e0b" />, red: <CardIcon color="#ef4444" />, second_yellow: <CardIcon color="#ef4444" />,
  shootout_kick: <BallIcon className="w-4 h-4 text-accent-gold" />,
  sub: <SubIcon />, injury: <CrossIcon />, penalty_missed: <BallIcon className="w-4 h-4 text-accent-red" />,
  var: <span className="px-[3px] rounded-[3px] bg-sky-400 text-[8px] leading-[12px] font-black text-[#082f49]">VAR</span>,
}

export default function MatchReportModal({ fixtureId, fresh, back, tab: tab0, scroll, onClose }) {
  const { state, openPlayer, setModal, navigate } = useGame()
  const bodyRef = useRef(null)
  // recién jugado: primero los resultados de la jornada de su competición
  const [tab, setTab] = useState(tab0 || (fresh ? 'round' : 'summary'))
  const f = state.fixtures.find((x) => x.id === fixtureId)
  if (!f || !f.r) return null
  const r = f.r
  const full = r.full
  const close = () => {
    if (back) { setModal(back); return } // informe abierto desde «Jornada»: se vuelve al del partido del usuario
    onClose()
    if (fresh && state.seasonOver) navigate('temporada')
  }
  const openOther = (x) => setModal({ type: 'report', fixtureId: x.id, back: { type: 'report', fixtureId: f.id, fresh, tab: 'round', back, scroll: bodyRef.current?.scrollTop || 0 } })
  // ida y vuelta: el otro partido y la eliminatoria entera (si venías de ella, se vuelve a ella)
  const here = () => ({ type: 'report', fixtureId: f.id, fresh, tab, back, scroll: bodyRef.current?.scrollTop || 0 })
  const openTie = () => (back?.type === 'tie' && back.tieId === f.tie ? setModal(back) : setModal({ type: 'tie', tieId: f.tie, back: here() }))
  const openLeg = (x) => setModal({ type: 'report', fixtureId: x.id, back: here() })
  const user = f.h === state.clubId ? 'home' : f.a === state.clubId ? 'away' : null
  const name = (pid) => state.players[pid]?.name || '—'
  let result = null
  if (user) {
    const gf = user === 'home' ? r.hs : r.as, ga = user === 'home' ? r.as : r.hs
    const pw = r.pens ? (user === 'home' ? r.pens[0] > r.pens[1] : r.pens[1] > r.pens[0]) : null
    result = gf > ga ? ['Victoria', 'text-accent-green'] : gf < ga ? ['Derrota', 'text-accent-red'] : pw === true ? ['Victoria en los penaltis', 'text-accent-green'] : pw === false ? ['Derrota en los penaltis', 'text-accent-red'] : ['Empate', 'text-text-secondary']
  }
  const goals = (side) => r.g.filter((g) => g[0] === side)
  const events = full ? full.events.filter((e) => e.type !== 'injury' || true) : []

  return (
    <Modal onClose={close} maxWidth="max-w-2xl" bodyRef={bodyRef} initialScroll={scroll}>
      <ModalHeader onClose={close} sub={`${fmtDateWeek(f.date)} · ${f.neutral ? 'Campo neutral' : state.clubs[f.h].stadium}${r.att ? ` · ${fmtInt(r.att)} espectadores` : ''}`}>{fresh ? 'Resultado final' : roundLabel(state, f)}</ModalHeader>
      <div className="px-5 pt-5 pb-4 border-b border-border-default">
        <div className="flex flex-wrap items-center justify-center gap-2 mb-3"><CompBadge small compId={f.comp} /><span className="text-xs text-text-muted">{roundLabel(state, f)}</span>{result && <span className={cx('text-xs font-bold', result[1])}>· {result[0]}</span>}</div>
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
          <div className="flex flex-col items-center gap-1.5"><span className="inline-flex items-center gap-2"><Crest id={f.h} className="w-14 h-14" /><RedCards cards={expulsions(f, 0)} players={state.players} team={state.clubs[f.h]?.name} /></span><span className="font-heading text-base font-bold text-text-primary text-center leading-tight">{state.clubs[f.h].name}</span></div>
          <div className="text-center"><div className="font-heading text-5xl font-extrabold tabular-nums text-text-primary">{r.hs}<span className="text-text-muted mx-1.5">:</span>{r.as}</div>{scoreNote(f) && <div className="text-xs text-text-secondary mt-1">{r.pens ? `Penaltis ${r.pens[0]}-${r.pens[1]}` : 'Tras la prórroga'}{r.et && r.hs90 != null ? ` · 90': ${r.hs90}-${r.as90}` : ''}</div>}</div>
          <div className="flex flex-col items-center gap-1.5"><span className="inline-flex items-center gap-2"><Crest id={f.a} className="w-14 h-14" /><RedCards cards={expulsions(f, 1)} players={state.players} team={state.clubs[f.a]?.name} /></span><span className="font-heading text-base font-bold text-text-primary text-center leading-tight">{state.clubs[f.a].name}</span></div>
        </div>
        <div className="grid grid-cols-2 gap-8 mt-3 text-xs text-text-muted">
          <div className="text-right space-y-0.5">{goals(0).map((g, i) => <div key={i}>{name(g[1])} {goalMinute(g)}{g[4] ? ' (p)' : ''} <BallIcon className="w-3 h-3 inline text-text-muted" /></div>)}</div>
          <div className="space-y-0.5">{goals(1).map((g, i) => <div key={i}><BallIcon className="w-3 h-3 inline text-text-muted" /> {name(g[1])} {goalMinute(g)}{g[4] ? ' (p)' : ''}</div>)}</div>
        </div>
        <RedCardDetails f={f} players={state.players} />
        {r.mvp && <div className="text-center text-xs text-text-muted mt-3">MVP: <button type="button" onClick={() => openPlayer(r.mvp)} className="font-semibold text-text-primary hover:text-accent">{state.players[r.mvp]?.name}</button></div>}
        {f.leg > 0 && <LegsSummary f={f} onOpenTie={openTie} onOpenLeg={openLeg} />}
      </div>
      {full ? (
        <>
          <div className="flex justify-center gap-1.5 px-5 py-3 border-b border-border-default">
            {[['round', 'Jornada'], ['summary', 'Crónica'], ['stats', 'Estadísticas'], ['ratings', 'Notas']].map(([k, l]) => <button key={k} type="button" onClick={() => setTab(k)} className={cx('px-4 h-8 rounded-full text-xs font-semibold border transition-colors', tab === k ? 'bg-text-primary text-surface-900 border-transparent' : 'text-text-secondary border-border-strong hover:bg-surface-700')}>{l}</button>)}
          </div>
          {tab === 'round' && (
            <div className="p-5">
              {/* al abrir otro partido se guarda dónde estabas: «Volver» te deja en ese mismo punto de la lista */}
              <RoundResults f={f} onOpen={(x) => x.id !== f.id && openOther(x)}
                onOther={() => { onClose(); navigate(fresh && state.seasonOver ? 'temporada' : 'resultados') }} />
              <div className="mt-6"><CountryResults f={f} onOpen={openOther} /></div>
            </div>
          )}
          {tab === 'summary' && (
            <div className="p-5">
              {full.summary && <p className="text-sm italic text-text-secondary mb-4">{full.summary}</p>}
              <ul className="space-y-1.5">
                {events.map((e, i) => (
                  <li key={i} className={cx('flex items-center gap-3 text-sm', e.side === 'away' && 'flex-row-reverse text-right')}>
                    <span className="font-heading font-bold text-xs text-text-muted w-10 tabular-nums">{eventMinuteLabel(e)}</span>
                    <span className="w-5 flex justify-center">{ICON[e.type] || null}</span>
                    <span className="text-text-body">{e.type === 'shootout_kick' ? <>{name(e.pid)} <span className="text-text-muted">· {e.converted ? 'penalti marcado' : 'penalti fallado'} · {e.shootoutScore?.join('-')}</span></> : e.type === 'sub' ? <>{name(e.pid)} <span className="text-text-muted">por {name(e.pid2)}</span></> : e.type === 'goal' ? <b className="text-text-primary">{name(e.pid)}{e.penalty ? ' (p)' : ''}{e.pid2 ? <span className="font-normal text-text-muted"> · asist. {name(e.pid2)}</span> : null}</b> : e.type === 'injury' ? <>{name(e.pid)} <span className="text-text-muted">· {e.injury}{e.days ? ` (${spanText(e.days)} de baja)` : ''}</span></> : e.type === 'penalty_missed' ? <>{name(e.pid)} <span className="text-text-muted">falla un penalti</span></> : e.type === 'var' ? <>{name(e.pid)} <span className="text-text-muted">· gol anulado por el VAR</span></> : name(e.pid)}</span>
                  </li>
                ))}
                {events.length === 0 && <li className="text-sm text-text-muted text-center">Sin incidencias destacadas.</li>}
              </ul>
            </div>
          )}
          {tab === 'stats' && (
            <div className="p-5 space-y-3">
              {[['Posesión', 'possession', '%'], ['xG', 'xg'], ['Tiros', 'shots'], ['A puerta', 'onTarget'], ['Pases', 'passes'], ['Córners', 'corners'], ['Faltas', 'fouls'], ['Fueras de juego', 'offsides'], ['Paradas', 'saves'], ['Amarillas', 'yellows'], ['Rojas', 'reds']].map(([l, k, suf]) => {
                const a = full.stats.home[k] ?? 0, b = full.stats.away[k] ?? 0
                const tot = Number(a) + Number(b) || 1
                return (
                  <div key={k}>
                    <div className="flex justify-between text-sm mb-1"><span className="font-heading font-bold tabular-nums text-text-primary">{k === 'xg' ? Number(a).toFixed(2) : a}{suf || ''}</span><span className="text-xs text-text-muted">{l}</span><span className="font-heading font-bold tabular-nums text-text-primary">{k === 'xg' ? Number(b).toFixed(2) : b}{suf || ''}</span></div>
                    <div className="flex gap-1 h-1.5"><div className="flex-1 bg-surface-700 rounded-full overflow-hidden flex justify-end"><div className="h-full bg-accent rounded-full" style={{ width: (a / tot) * 100 + '%' }} /></div><div className="flex-1 bg-surface-700 rounded-full overflow-hidden"><div className="h-full bg-accent-red rounded-full" style={{ width: (b / tot) * 100 + '%' }} /></div></div>
                  </div>
                )
              })}
            </div>
          )}
          {tab === 'ratings' && (
            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-5">
              {['home', 'away'].map((side) => {
                const rs = Object.entries(full.ratings[side]).map(([pid, v]) => ({ pid: Number(pid), v })).sort((a, b) => (full.starters[side].includes(b.pid) - full.starters[side].includes(a.pid)) || b.v - a.v)
                return (
                  <div key={side}>
                    <div className="flex items-center gap-2 mb-2"><Crest id={side === 'home' ? f.h : f.a} className="w-5 h-5" /><span className="font-heading font-bold text-text-primary text-sm">{state.clubs[side === 'home' ? f.h : f.a].name}</span><span className="ml-auto text-xs text-text-muted">{full.formation[side]}</span></div>
                    <ul className="space-y-1">
                      {rs.map(({ pid, v }) => { const p = state.players[pid]; return p ? (
                        <li key={pid}><button type="button" onClick={() => openPlayer(pid)} className="w-full flex items-center gap-2 px-1.5 py-1 rounded hover:bg-surface-700/50 text-left">
                          <PosBadge pos={p.pos} size="sm" />
                          <span className={cx('text-sm flex-1 truncate', full.starters[side].includes(pid) ? 'text-text-body' : 'text-text-muted')}>{p.name}{!full.starters[side].includes(pid) && <span className="text-[10px] text-accent-green ml-1">sup.</span>}</span>
                          <span className={cx('text-[11px] font-heading font-bold rounded px-1.5 py-0.5 tabular-nums', matchRatingClass(v))}>{v.toFixed(1)}</span>
                        </button></li>) : null })}
                    </ul>
                  </div>
                )
              })}
            </div>
          )}
        </>
      ) : null}
      <div className="px-5 py-4 border-t border-border-default flex justify-end"><Button size="sm" onClick={close}>{back ? 'Volver' : fresh ? 'Continuar' : 'Cerrar'}</Button></div>
    </Modal>
  )
}

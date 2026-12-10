import { useMemo } from 'react'
import { useGame } from '../store'
import { Modal, ModalHeader, Button, Crest, FormChips, PosBadge, RatingBadge, cx, InfoIcon, PlayIcon, FastIcon } from '../components/ui'
import { CompBadge } from '../components/widgets'
import { lineupIssues, previewXG, cpuLineup, attendanceFor, leagueRow, roundLabel, compName, squadOf, teamStrength } from '../game/career'
import { aggregateBefore } from '../game/world/comps'
import { FORMATIONS, MENTALITIES, STYLES } from '../game/constants'
import { fmtDateWeek, fmtInt, injuryLeft } from '../game/utils'
import { unlockCrowd } from '../components/crowd'

export default function PreMatchModal({ fixtureId, onClose }) {
  const { state, derived, kickOff, navigate } = useGame()
  const f = state.fixtures.find((x) => x.id === fixtureId)
  const userHome = f.h === state.clubId
  const oppId = userHome ? f.a : f.h
  const opp = state.clubs[oppId]
  const club = state.clubs[state.clubId]
  const issues = lineupIssues(state)
  const xg = useMemo(() => previewXG(state, f), [state, f])
  // el rival rota como en el partido (misma semilla): la previa enseña el once que va a salir
  const oppXI = useMemo(() => cpuLineup(state, oppId, f), [state, oppId, f])
  const oppOut = useMemo(() => squadOf(state, oppId).filter((p) => p.injury || p.susp > 0), [state, oppId])
  const att = useMemo(() => (f.neutral ? null : attendanceFor(state, f.h, f.a, undefined, f)), [state, f])
  const rowOf = (id) => derived.table.find((r) => r.id === id) || leagueRow(state, id)
  const agg = f.leg === 2 ? aggregateBefore(state, f) : null
  const F = FORMATIONS[club.lineup.formation]
  const errors = issues.filter((i) => i.kind === 'error')
  const oppKey = oppXI.slots.map((pid) => state.players[pid]).filter(Boolean).sort((a, b) => b.ovr - a.ovr).slice(0, 3)

  return (
    <Modal onClose={onClose} maxWidth="max-w-2xl">
      <ModalHeader onClose={onClose} sub={`${compName(state, f.comp)} · ${fmtDateWeek(f.date)} · ${f.neutral ? 'Campo neutral' : state.clubs[f.h].stadium}`}>Previa · {roundLabel(state, f)}</ModalHeader>
      <div className="p-5">
        <div className="flex items-center justify-center gap-4 sm:gap-8">
          {[f.h, f.a].map((id, i) => (
            <div key={id} className={cx('flex-1 flex flex-col items-center gap-1.5', i === 0 ? 'order-1' : 'order-3')}>
              <Crest id={id} className="w-16 h-16" />
              <div className="font-heading text-lg font-bold text-text-primary text-center leading-tight">{state.clubs[id].name}</div>
              <div className="inline-flex items-center gap-2" data-testid="prematch-xi-rating"><span className="text-[11px] font-bold tracking-wide text-text-secondary">MEDIA XI</span><RatingBadge value={Math.round(teamStrength(state, id))} size="sm" /></div>
              <div className="text-[11px] text-text-muted">{rowOf(id)?.pj > 0 ? `${rowOf(id).pos}.º${state.clubs[id].league !== club.league ? ' en ' + compName(state, state.clubs[id].league, true) : ''} · ${rowOf(id).pts} pts` : rowOf(id) ? 'Sin partidos de liga' : 'Club invitado'}</div>
              <FormChips form={rowOf(id)?.form || []} size="sm" />
            </div>
          ))}
          <div className="order-2 flex flex-col items-center gap-1"><CompBadge small compId={f.comp} /><span className="font-heading text-2xl font-bold text-text-muted">VS</span></div>
        </div>
        {agg && <div className="text-center text-xs text-text-secondary mt-3">Ida: {state.clubs[f.a].name} {agg[1]}-{agg[0]} {state.clubs[f.h].name}. Si el global acaba empatado habrá prórroga y penaltis.</div>}
        {!agg && f.ko && !f.leg && <div className="text-center text-xs text-text-secondary mt-3">{f.ko === 'pk' ? 'Partido único: si hay empate, penaltis directamente (sin prórroga).' : 'Partido único: si hay empate, prórroga y penaltis.'}</div>}
        {att != null && <div className="text-center text-[11px] text-text-muted mt-2">Asistencia prevista: {fmtInt(att)} espectadores</div>}

        {xg && (
          <div className="mt-5 rounded-lg bg-surface-700/50 p-3">
            <div className="flex justify-between text-xs"><span className="text-text-muted">Tu xG <b className="text-accent">{xg.mine.toFixed(2).replace('.', ',')}</b></span><span className="text-text-muted">xG rival <b className="text-text-primary">{xg.theirs.toFixed(2).replace('.', ',')}</b></span></div>
          </div>
        )}

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <div className="flex items-center justify-between mb-2"><span className="text-[11px] font-semibold text-text-muted">Tu once · {club.lineup.formation}</span><span className="text-[10px] text-text-muted">{MENTALITIES[club.tactics.mentality].label} · {STYLES[club.tactics.style].label}</span></div>
            <ul className="grid grid-cols-1 gap-1">
              {club.lineup.slots.map((pid, i) => {
                const p = pid && state.players[pid]
                return (
                  <li key={i} className="flex items-center gap-2 text-sm">
                    <PosBadge pos={F.slots[i].role} size="sm" />
                    <span className={cx('flex-1 truncate', p && (p.injury || p.susp > 0) ? 'text-accent-red line-through' : 'text-text-body')}>{p ? p.name : '—'}</span>
                    {p && <RatingBadge value={p.ovr} size="xs" />}
                  </li>
                )
              })}
            </ul>
          </div>
          <div>
            <div className="text-[11px] font-semibold text-text-muted mb-2">Rival · {opp.formation} · {MENTALITIES[opp.tactics.mentality].label}</div>
            <div className="space-y-1.5">
              {oppKey.map((p) => <div key={p.id} className="flex items-center gap-2 text-sm"><PosBadge pos={p.pos} size="sm" /><span className="flex-1 truncate text-text-body">{p.name}</span><RatingBadge value={p.ovr} size="xs" /></div>)}
            </div>
            {oppXI.rotated?.length > 0 && <div className="mt-3 text-xs text-accent-gold">Rotaciones: descansan {oppXI.rotated.map((id) => state.players[id]?.name).filter(Boolean).join(', ')}</div>}
            <div className="mt-3 text-xs text-text-muted">
              <span className="font-semibold">Bajas del rival:</span>{' '}
              {oppOut.length ? oppOut.map((p, i) => <span key={p.id}>{i ? ' · ' : ''}<span className="text-text-body">{p.name}</span> <span className="text-accent-red">({p.injury ? `${p.injury.name.toLowerCase()}, ${injuryLeft(p.injury).toLowerCase()}` : `sancionado, ${p.susp === 1 ? '1 partido' : p.susp + ' partidos'}`})</span></span>) : 'ninguna'}
            </div>
            {issues.length > 0 && (
              <div className="mt-4 space-y-1">
                {issues.slice(0, 6).map((is, i) => <div key={i} className={cx('text-xs flex gap-1.5', is.kind === 'error' ? 'text-accent-red' : 'text-accent-gold')}><InfoIcon className="w-4 h-4 shrink-0" />{is.text}</div>)}
                {errors.length > 0 && <div className="text-[11px] text-text-muted">Los jugadores no disponibles se sustituirán automáticamente al empezar.</div>}
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="px-5 py-4 border-t border-border-default flex flex-wrap justify-end gap-2 sticky bottom-0 bg-surface-800">
        <Button variant="ghost" size="sm" onClick={() => { onClose(); navigate('alineacion') }}>Ajustar alineación</Button>
        <Button variant="secondary" size="sm" onClick={() => kickOff('sim')}><FastIcon className="w-4 h-4" />Simular</Button>
        <Button size="sm" onClick={() => { unlockCrowd(); kickOff('live') }}><PlayIcon className="w-3.5 h-3.5" />Jugar en directo</Button>
      </div>
    </Modal>
  )
}

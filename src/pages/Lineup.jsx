import { playerKit } from '../game/world/goalkeeperKit'
import { useMemo, useState } from 'react'
import { useGame } from '../store'
import Pitch from '../components/Pitch'
import { PageTitle, Card, Button, Crest, RatingBadge, PosBadge, FitnessBar, cx, Flag, Chip, InfoIcon, SwapIcon, AbsenceNote, KitShirt } from '../components/ui'
import { FORMATIONS, FORMATION_KEYS, MENTALITIES, STYLES, PRESSING, DEFLINES, compatOf, slotOvr, slotPenalty, compatLevel, GROUPS, POS_GROUP, POSITIONS, pct } from '../game/constants'
import { squadOf, autoLineup, previewXG, lineupIssues, nextUserFixture } from '../game/career'
import { fmtDateWeek } from '../game/lineupUtils'

function reassign(players, pids, formation) {
  const F = FORMATIONS[formation]
  const pairs = []
  F.slots.forEach((sl, i) => pids.forEach((pid) => { if (pid) pairs.push({ i, pid, v: compatOf(players[pid], sl.role) * 100 + players[pid].ovr / 10 }) }))
  pairs.sort((a, b) => b.v - a.v)
  const slots = Array(F.slots.length).fill(null)
  const used = new Set()
  for (const pr of pairs) { if (slots[pr.i] !== null || used.has(pr.pid)) continue; slots[pr.i] = pr.pid; used.add(pr.pid) }
  return slots
}

function TacticRow({ label, options, value, onChange, summary }) {
  return (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-xs font-semibold text-text-secondary">{label}</span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {Object.entries(options).map(([k, o]) => (
          <button key={k} type="button" onClick={() => onChange(k)} title={o.summary}
            className={cx('px-3 h-8 rounded-full text-xs font-semibold border transition-colors whitespace-nowrap', value === k ? 'bg-accent text-on-accent border-accent' : 'border-border-strong text-text-secondary hover:bg-surface-700 hover:text-text-primary')}>
            {o.label}
          </button>
        ))}
      </div>
      <p className="text-[11px] text-text-muted mt-1.5 leading-snug">{summary}</p>
    </div>
  )
}

export default function Lineup() {
  const { state, act, openPlayer, toast } = useGame()
  const club = state.clubs[state.clubId]
  const lu = club.lineup
  const [sel, setSel] = useState(null)
  const squad = useMemo(() => squadOf(state, state.clubId), [state])
  const next = nextUserFixture(state)
  const F = FORMATIONS[lu.formation]
  const xi = new Set(lu.slots.filter(Boolean))
  const xg = useMemo(() => previewXG(state, next), [state, next])
  const issues = lineupIssues(state)

  const setSlots = (slots) => act((s) => { s.clubs[s.clubId].lineup.slots = slots })
  const place = (slotIdx, pid) => {
    const slots = [...lu.slots]
    const existing = slots.indexOf(pid)
    if (existing >= 0) { [slots[existing], slots[slotIdx]] = [slots[slotIdx], slots[existing]] }
    else slots[slotIdx] = pid
    setSlots(slots)
  }
  const onSlotClick = (i) => {
    if (!sel) { setSel({ type: 'slot', index: i }); return }
    if (sel.type === 'slot') {
      if (sel.index !== i) { const slots = [...lu.slots]; [slots[sel.index], slots[i]] = [slots[i], slots[sel.index]]; setSlots(slots) }
      setSel(null)
      return
    }
    if (sel.type === 'player') { place(i, sel.pid); setSel(null) }
  }
  const onPlayerClick = (pid) => {
    if (sel && sel.type === 'slot') { place(sel.index, pid); setSel(null); return }
    if (sel && sel.type === 'player' && sel.pid === pid) { setSel(null); return }
    const inXi = lu.slots.indexOf(pid)
    if (inXi >= 0) { setSel({ type: 'slot', index: inXi }); return }
    setSel({ type: 'player', pid })
  }
  const onDropOnSlot = (i, data) => {
    if (!data) return
    if (data.startsWith('slot:')) { const j = Number(data.slice(5)); if (j !== i) { const slots = [...lu.slots]; [slots[j], slots[i]] = [slots[i], slots[j]]; setSlots(slots) } }
    else if (data.startsWith('pid:')) place(i, Number(data.slice(4)))
    setSel(null)
  }
  const changeFormation = (f) => {
    act((s) => {
      const c = s.clubs[s.clubId]
      c.lineup = { formation: f, slots: reassign(s.players, c.lineup.slots, f) }
      c.formation = f
    })
    setSel(null)
  }
  const auto = () => {
    act((s) => { const c = s.clubs[s.clubId]; c.lineup = autoLineup(s, c.id, c.lineup.formation) })
    setSel(null)
    toast('Once titular seleccionado automáticamente según forma física y media.', 'success')
  }
  const setTactic = (k, v) => act((s) => { s.clubs[s.clubId].tactics[k] = v })
  const selRole = sel?.type === 'slot' ? F.slots[sel.index].role : null
  const selPlayer = sel?.type === 'player' ? state.players[sel.pid] : sel?.type === 'slot' ? state.players[lu.slots[sel.index]] : null

  const others = squad.filter((p) => !xi.has(p.id)).sort((a, b) => {
    const ua = a.injury || a.susp > 0 ? 1 : 0, ub = b.injury || b.susp > 0 ? 1 : 0
    if (ua !== ub) return ua - ub
    if (selRole) return slotOvr(b, selRole) - slotOvr(a, selRole)
    return POSITIONS.indexOf(a.pos) - POSITIONS.indexOf(b.pos) || b.ovr - a.ovr
  })
  const avgXI = Math.round(lu.slots.filter(Boolean).reduce((a, pid, idx) => a + slotOvr(state.players[pid], F.slots[lu.slots.indexOf(pid)].role), 0) / Math.max(1, lu.slots.filter(Boolean).length))
  const opp = next ? (next.h === state.clubId ? next.a : next.h) : null
  const t = club.tactics

  return (
    <div className="max-w-7xl mx-auto px-4 pb-8">
      <PageTitle sub={next ? <span className="inline-flex items-center gap-2">Próximo: <Crest id={opp} className="w-4 h-4" />{state.clubs[opp].name} ({next.h === state.clubId ? 'Local' : 'Visitante'}) · {fmtDateWeek(next.date)}</span> : 'Temporada finalizada'}
        right={<div className="flex gap-2"><Button variant="secondary" size="sm" onClick={auto}>Selección automática</Button></div>}>
        Alineación
      </PageTitle>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Campo */}
        <div className="lg:col-span-5">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <span className="font-heading text-xl font-bold text-text-primary">{lu.formation}</span>
              <span className="text-xs text-text-muted">{F.profile}</span>
            </div>
            <div className="flex items-center gap-1.5 text-xs text-text-muted">Media <RatingBadge value={avgXI} size="xs" /></div>
          </div>
          <div className="max-w-[460px] mx-auto lg:max-w-none">
            <Pitch formation={lu.formation} slots={lu.slots} players={state.players} kit={club.kit} selected={sel} onSlotClick={onSlotClick} onDropOnSlot={onDropOnSlot} showFitness size="auto" />
          </div>
          <div className="mt-2 flex items-center gap-2 text-[11px] text-text-muted"><SwapIcon className="w-4 h-4 shrink-0" />Toca dos jugadores para intercambiarlos o arrastra desde la lista.</div>
          <div data-testid="leyenda-forma" className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-text-muted">
            <span className="inline-flex items-center gap-1.5"><span className="inline-block w-7 h-[5px] rounded-full bg-[#2fcf74]" />Fresco</span>
            <span className="inline-flex items-center gap-1.5"><span className="inline-block w-5 h-[5px] rounded-full bg-[#f5b83d]" />Cansado</span>
            <span className="inline-flex items-center gap-1.5"><span className="inline-block w-3 h-[5px] rounded-full bg-[#f2554a]" />Agotado</span>
            <span>· la barra bajo cada nombre es su forma física</span>
          </div>
          {selPlayer && (
            <div className="mt-3 rounded-lg border border-accent/30 bg-accent/5 px-3 py-2 flex items-center gap-2 animate-fade-in">
              <PosBadge pos={selPlayer.pos} size="sm" />
              <span className="text-sm font-semibold text-text-primary flex-1 truncate">{selPlayer.name}</span>
              <FitnessBar value={selPlayer.fitness} className="shrink-0" barClassName="w-10" />
              {selRole && <span className={cx('text-[11px] font-semibold', compatLevel(compatOf(selPlayer, selRole)).cls)}>{selRole}: {compatLevel(compatOf(selPlayer, selRole)).label}</span>}
              <Button variant="ghost" size="sm" onClick={() => openPlayer(selPlayer.id)}>Ficha</Button>
              <Button variant="ghost" size="sm" onClick={() => setSel(null)}>✕</Button>
            </div>
          )}
          {issues.length > 0 && (
            <div className="mt-3 space-y-1">
              {issues.slice(0, 5).map((is, i) => <div key={i} className={cx('text-xs flex items-start gap-1.5', is.kind === 'error' ? 'text-accent-red' : 'text-accent-gold')}><InfoIcon className="w-4 h-4 shrink-0" />{is.text}</div>)}
            </div>
          )}
        </div>

        {/* Jugadores */}
        <div className="lg:col-span-4">
          <Card title={selRole ? `Candidatos para ${selRole}` : 'Suplentes y no convocados'} flush>
            <div className="max-h-[640px] overflow-y-auto divide-y divide-border-default"
              onDragOver={(e) => e.preventDefault()}>
              {others.map((p) => {
                const c = selRole ? compatOf(p, selRole) : null
                const lvl = c != null ? compatLevel(c) : null
                const unavailable = p.injury || p.susp > 0
                const isSel = sel?.type === 'player' && sel.pid === p.id
                return (
                  <div key={p.id} draggable={!unavailable} onDragStart={(e) => { e.dataTransfer.setData('text/plain', 'pid:' + p.id); e.dataTransfer.effectAllowed = 'move' }}
                    onClick={() => !unavailable && onPlayerClick(p.id)}
                    className={cx('flex items-center gap-2 px-3 py-2 transition-colors', unavailable ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer hover:bg-accent/5', isSel && 'bg-accent/10 ring-1 ring-inset ring-accent/40')}>
                    <KitShirt kit={playerKit(club.kit, p)} number={p.num} size={30} />
                    <PosBadge pos={p.pos} size="sm" />
                    <Flag code={p.flag} />
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm text-text-primary truncate">{p.name}</span>
                      {unavailable && <AbsenceNote p={p} className="!text-[10px]" />}
                    </span>
                    {lvl && <span className={cx('w-2 h-2 rounded-full', lvl.dot)} title={lvl.label} />}
                    {/* forma física siempre a la vista (antes solo en pantallas anchas); en las más estrechas, sin el número */}
                    <FitnessBar value={p.fitness} className="shrink-0 max-[339px]:[&>[data-fit-num]]:hidden" barClassName="w-10 max-[339px]:w-8" />
                    <RatingBadge value={c != null ? Math.round(slotPenalty(p.ovr, c)) : p.ovr} size="xs" />
                  </div>
                )
              })}
            </div>
          </Card>
          <div className="mt-3 rounded-lg border border-border-default p-3">
            <div className="text-[11px] font-semibold text-text-muted mb-2">Once titular</div>
            <div className="flex flex-wrap gap-1.5">
              {lu.slots.map((pid, i) => {
                const p = pid && state.players[pid]
                if (!p) return <Chip key={i} color="red">{F.slots[i].role}: vacío</Chip>
                const lvl = compatLevel(compatOf(p, F.slots[i].role))
                return <button key={i} type="button" onClick={() => onSlotClick(i)} className={cx('inline-flex items-center gap-1 px-2 py-1 rounded-md bg-surface-700/60 text-[11px] text-text-body hover:bg-surface-600', sel?.type === 'slot' && sel.index === i && 'ring-1 ring-accent')}><span className={cx('w-1.5 h-1.5 rounded-full', lvl.dot)} /><b className="text-text-muted font-semibold">{F.slots[i].role}</b>{p.short}</button>
              })}
            </div>
          </div>
        </div>

        {/* Táctica */}
        <div className="lg:col-span-3 space-y-5">
          <Card title="Formación">
            <div className="grid grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 gap-1.5">
              {FORMATION_KEYS.map((f) => (
                <button key={f} type="button" onClick={() => changeFormation(f)} title={FORMATIONS[f].profile}
                  className={cx('py-2 rounded-lg text-xs font-heading font-bold border transition-colors', lu.formation === f ? 'bg-accent text-on-accent border-accent' : 'border-border-strong text-text-secondary hover:bg-surface-700 hover:text-text-primary')}>{f}</button>
              ))}
            </div>
            <div className="mt-3 text-[11px] text-text-muted">Ataque <b className={F.att >= 1 ? 'text-accent-green' : 'text-accent-red'}>{pct(F.att)}</b> · Goles en contra <b className={F.def <= 1 ? 'text-accent-green' : 'text-accent-red'}>{pct(F.def)}</b></div>
          </Card>
          <Card title="Táctica">
            <div className="space-y-4">
              <TacticRow label="Mentalidad" options={MENTALITIES} value={t.mentality} onChange={(v) => setTactic('mentality', v)} summary={MENTALITIES[t.mentality].summary} />
              <TacticRow label="Estilo de juego" options={STYLES} value={t.style} onChange={(v) => setTactic('style', v)} summary={STYLES[t.style].summary} />
              <TacticRow label="Presión" options={PRESSING} value={t.pressing} onChange={(v) => setTactic('pressing', v)} summary={PRESSING[t.pressing].summary} />
              <TacticRow label="Línea defensiva" options={DEFLINES} value={t.defLine} onChange={(v) => setTactic('defLine', v)} summary={DEFLINES[t.defLine].summary} />
            </div>
          </Card>
          {xg && (
            <Card title="Previsualización xG">
              <div className="grid grid-cols-2 gap-3 text-center">
                <div><div className="font-heading text-3xl font-bold text-accent tabular-nums">{xg.mine.toFixed(2).replace('.', ',')}</div><div className="text-[11px] text-text-muted">Tu xG</div></div>
                <div><div className="font-heading text-3xl font-bold text-text-secondary tabular-nums">{xg.theirs.toFixed(2).replace('.', ',')}</div><div className="text-[11px] text-text-muted">xG rival</div></div>
              </div>
              <p className="text-[11px] text-text-muted mt-3">Goles esperados según tu alineación, la del rival y la configuración táctica.</p>
            </Card>
          )}
        </div>
      </div>
      {GROUPS && POS_GROUP && null}
    </div>
  )
}

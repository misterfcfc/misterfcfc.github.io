import { playerKit } from '../game/world/goalkeeperKit'
import { useMemo, useState } from 'react'
import { useGame } from '../store'
import { PageTitle, SummaryCard, Segmented, RatingBadge, PosBadge, FitnessBar, MoraleDot, Chip, cx, Flag, ChevronDown, Picker, AbsenceNote, InjuryCard, KitShirt } from '../components/ui'
import { squadOf, squadValue, teamStrength, avgRating } from '../game/career'
import { PalmaresButton } from '../components/Palmares'
import { GROUPS, POS_GROUP, POSITIONS } from '../game/constants'
import { money, devStatus, DEV_LABEL, injuryLeft } from '../game/utils'

const MODES = [{ id: 'tactical', label: 'Táctico' }, { id: 'planning', label: 'Planificación' }, { id: 'stats', label: 'Estadísticas' }]

function StatusCell({ p }) {
  if (p.injury) return <Chip color="red" className="!normal-case !tracking-normal">{p.injury.name} · {injuryLeft(p.injury).toLowerCase()}</Chip>
  if (p.susp > 0) return <Chip color="red" className="!normal-case !tracking-normal">Sancionado{p.suspDetail ? ` por ${p.suspDetail}` : ''} · {p.susp}</Chip>
  if (p.sold) return <Chip color="gold">Vendido</Chip>
  if (p.yAcc === 4) return <Chip color="gold" className="!normal-case !tracking-normal">Apercibido</Chip>
  return <Chip color="green">Disponible</Chip>
}

function DevCell({ p }) {
  const d = devStatus(p, p.age)
  const c = d === 'growing' ? 'text-accent-green' : d === 'peak' ? 'text-accent' : 'text-accent-orange'
  return <span className={cx('text-xs font-semibold inline-flex items-center gap-1', c)}>{d === 'growing' ? '▲' : d === 'peak' ? '●' : '▼'} {DEV_LABEL[d]}</span>
}

export default function Squad() {
  const { state, openPlayer, setModal } = useGame()
  const [mode, setMode] = useState('tactical')
  const [group, setGroup] = useState('all')
  const [status, setStatus] = useState('all')
  const [sort, setSort] = useState(null)
  const club = state.clubs[state.clubId]
  const squad = useMemo(() => squadOf(state, state.clubId), [state])
  const lineupSet = new Set(club.lineup?.slots || [])
  const injured = squad.filter((p) => p.injury).length
  const susp = squad.filter((p) => p.susp > 0).length
  const avgAge = squad.reduce((a, p) => a + p.age, 0) / Math.max(1, squad.length)

  const filtered = squad.filter((p) => (group === 'all' || POS_GROUP[p.pos] === group) && (
    status === 'all' || (status === 'available' && !p.injury && !(p.susp > 0)) || (status === 'injured' && p.injury) || (status === 'suspended' && p.susp > 0) || (status === 'sold' && p.sold)))

  const sorters = {
    num: (p) => p.num, name: (p) => p.name, age: (p) => p.age, ovr: (p) => p.ovr, fit: (p) => p.fitness, mor: (p) => p.morale,
    pot: (p) => p.pot[1], value: (p) => p.value,
    apps: (p) => p.stats.apps, starts: (p) => p.stats.starts, mins: (p) => p.stats.mins, goals: (p) => p.stats.goals, assists: (p) => p.stats.assists,
    yel: (p) => p.stats.yel, red: (p) => p.stats.red, rating: (p) => avgRating(p) ?? 0, motm: (p) => p.stats.motm,
  }
  const posOrder = (p) => POSITIONS.indexOf(p.pos) * 1000 - p.ovr
  let rows
  if (sort) {
    const f = sorters[sort.key]
    rows = [{ id: 'sorted', players: [...filtered].sort((a, b) => { const va = f(a), vb = f(b); const r = typeof va === 'string' ? va.localeCompare(vb) : va - vb; return sort.dir === 'asc' ? r : -r }) }]
  } else {
    rows = GROUPS.map((g) => ({ id: g.id, label: g.label, color: g.text, players: filtered.filter((p) => POS_GROUP[p.pos] === g.id).sort((a, b) => posOrder(a) - posOrder(b)) })).filter((g) => g.players.length)
  }
  const th = (key, label, cls = '') => (
    <th className={cx('px-2 py-2.5 text-[11px] font-semibold text-text-muted whitespace-nowrap select-none cursor-pointer hover:text-text-secondary', cls)}
      onClick={() => setSort((s) => (s && s.key === key ? (s.dir === 'desc' ? { key, dir: 'asc' } : null) : { key, dir: key === 'name' || key === 'num' ? 'asc' : 'desc' }))}>
      <span className="inline-flex items-center gap-0.5">{label}{sort?.key === key && <ChevronDown className={cx('w-3 h-3', sort.dir === 'asc' && 'rotate-180')} />}</span>
    </th>
  )

  return (
    <div className="max-w-7xl mx-auto px-4 pb-8">
      <PageTitle sub={`${squad.length} jugadores · Temporada ${state.seasonYear}/${String((state.seasonYear + 1) % 100).padStart(2, '0')}`}>Plantilla</PageTitle>
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3 mb-5">
        <SummaryCard label="Plantilla" value={squad.length} sub={`${squad.filter((p) => !p.injury && !(p.susp > 0)).length} disponibles`} />
        <SummaryCard label="Edad media" value={avgAge.toFixed(1).replace('.', ',')} sub={`${squad.filter((p) => p.age <= 21).length} sub-21`} />
        <SummaryCard label="Media XI" value={Math.round(teamStrength(state, club.id))} sub="Once ideal disponible" />
        <SummaryCard label="Valor" value={money(squadValue(state, club.id))} sub="Valor de mercado" />
        <SummaryCard label="Bajas" value={injured + susp} sub={`${injured} lesionados · ${susp} sancionados`} accent={injured + susp ? 'text-accent-orange' : undefined} />
      </div>
      <PalmaresButton clubId={club.id} onClick={() => setModal({ type: 'palmares', clubId: club.id })} className="mb-5" />
      {injured > 0 && (
        <div className="mb-5">
          <div className="text-[11px] font-semibold text-text-muted mb-2">Enfermería · {injured} lesionado{injured > 1 ? 's' : ''}</div>
          <div className="space-y-2">
            {squad.filter((p) => p.injury).sort((a, b) => a.injury.days - b.injury.days).map((p) => <InjuryCard key={p.id} p={p} today={state.date} compact onClick={() => openPlayer(p.id)} />)}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="flex flex-wrap items-center gap-2">
          {[{ id: 'all', label: 'Todos' }, ...GROUPS.map((g) => ({ id: g.id, label: g.label }))].map((g) => (
            <button key={g.id} type="button" onClick={() => setGroup(g.id)} className={cx('px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors', group === g.id ? 'bg-accent text-on-accent border-accent' : 'border-border-strong text-text-secondary hover:text-text-primary hover:bg-surface-700')}>{g.label}</button>
          ))}
          <Picker value={status} onChange={setStatus} label="Estado" title="Estado"
            options={[{ value: 'all', label: 'Todos los estados' }, { value: 'available', label: 'Disponibles' }, { value: 'injured', label: 'Lesionados' }, { value: 'suspended', label: 'Sancionados' }, { value: 'sold', label: 'Vendidos (se marchan al abrir el mercado)', short: 'Vendidos' }]}
            className="ml-1 rounded-full bg-surface-800 border border-border-strong text-xs text-text-secondary px-3 py-1.5" />
        </div>
        <Segmented options={MODES} value={mode} onChange={(m) => { setMode(m); setSort(null) }} />
      </div>

      <div className="rounded-3xl border border-border-default bg-surface-800 overflow-x-auto">
        <table className="w-full text-left tbl-tight">
          <thead className="border-b border-border-default">
            <tr>
              {th('num', '#', 'w-10 text-center pl-2')}
              <th className="px-2 py-2.5 text-[11px] font-semibold text-text-muted w-12">Pos</th>
              {th('name', 'Jugador')}
              {mode === 'tactical' && <>{th('age', 'Edad', 'text-center hidden sm:table-cell')}{th('ovr', 'Media', 'text-center')}{th('fit', 'Energía', 'hidden md:table-cell')}{th('mor', 'Mor', 'text-center hidden md:table-cell')}<th className="px-2 py-2.5 text-[11px] font-semibold text-text-muted hidden lg:table-cell">Estado</th></>}
              {mode === 'planning' && <>{th('age', 'Edad', 'text-center')}{th('ovr', 'Media', 'text-center')}{th('pot', 'Potencial', 'text-center hidden sm:table-cell')}<th className="px-2 py-2.5 text-[11px] font-semibold text-text-muted hidden md:table-cell">Proyección</th>{th('value', 'Valor', 'text-right pr-4')}</>}
              {mode === 'stats' && <>{th('apps', 'PJ', 'text-center')}{th('starts', 'Tit', 'text-center hidden sm:table-cell')}{th('mins', 'Min', 'text-center hidden md:table-cell')}{th('goals', 'Goles', 'text-center')}{th('assists', 'Asist', 'text-center')}{th('yel', 'TA', 'text-center hidden sm:table-cell')}{th('red', 'TR', 'text-center hidden sm:table-cell')}{th('rating', 'Nota', 'text-center')}{th('motm', 'MVP', 'text-center pr-4 hidden md:table-cell')}</>}
            </tr>
          </thead>
          <tbody>
            {rows.map((g) => (
              <SquadGroup key={g.id} g={g} cols={mode === 'tactical' ? 8 : mode === 'planning' ? 8 : 12}>
                {g.players.map((p) => (
                  <tr key={p.id} onClick={() => openPlayer(p.id)} className="player-row border-t border-border-default cursor-pointer">
                    <td className="pl-2 pr-1 py-2 text-center"><KitShirt kit={playerKit(club.kit, p)} number={p.num} size={30} className="align-middle" /></td>
                    <td className="px-2 py-2"><PosBadge pos={p.pos} /></td>
                    <td className="px-2 py-2 min-w-[112px] max-[359px]:min-w-[96px] max-[299px]:min-w-[76px]">
                      <div className="flex items-center gap-2 min-w-0">
                        <Flag code={p.flag} title={p.nat} className="w-4 h-3 max-[359px]:hidden" />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2 min-w-0">
                            <span className="text-sm font-medium leading-tight text-text-primary min-w-0 [overflow-wrap:anywhere]">{p.name}</span>
                            {lineupSet.has(p.id) && <span className="shrink-0 text-[9px] font-bold text-accent bg-accent/10 rounded px-1">XI</span>}
                            {p.injury && <span className="shrink-0 text-accent-red font-black text-sm leading-none" title={p.injury.name}>+</span>}
                            {p.susp > 0 && <span className="shrink-0 w-2 h-3 rounded-[1px] bg-accent-red inline-block" title="Sancionado" />}
                            {p.yAcc === 4 && !(p.susp > 0) && <span className="shrink-0 w-2 h-3 rounded-[1px] bg-accent-gold inline-block" title="Apercibido de sanción" />}
                            {p.sold && <span className="shrink-0 text-[9px] font-bold uppercase text-accent-gold bg-accent-gold/12 rounded px-1" title="Vendido: se marcha al abrir el mercado">Vendido</span>}
                          </span>
                          <AbsenceNote p={p} wrap className="mt-0.5" />
                        </span>
                      </div>
                    </td>
                    {mode === 'tactical' && <>
                      <td className="px-2 py-2 text-center text-sm text-text-body tabular-nums hidden sm:table-cell">{p.age}</td>
                      <td className="px-2 py-2 text-center"><RatingBadge value={p.ovr} /></td>
                      <td className="px-2 py-2 hidden md:table-cell"><FitnessBar value={p.fitness} /></td>
                      <td className="px-2 py-2 text-center hidden md:table-cell"><MoraleDot value={p.morale} /></td>
                      <td className="px-2 py-2 hidden lg:table-cell"><StatusCell p={p} /></td>
                    </>}
                    {mode === 'planning' && <>
                      <td className="px-2 py-2 text-center text-sm text-text-body tabular-nums">{p.age}</td>
                      <td className="px-2 py-2 text-center"><RatingBadge value={p.ovr} size="sm" /></td>
                      <td className="px-2 py-2 text-center text-xs font-semibold text-text-primary tabular-nums hidden sm:table-cell">{p.pot[0] === p.pot[1] ? p.pot[1] : `${p.pot[0]}-${p.pot[1]}`}</td>
                      <td className="px-2 py-2 hidden md:table-cell"><DevCell p={p} /></td>
                      <td className="px-2 py-2 pr-4 text-right text-sm text-text-primary font-medium tabular-nums">{money(p.value)}</td>
                    </>}
                    {mode === 'stats' && <>
                      <td className="px-2 py-2 text-center text-sm tabular-nums text-text-body">{p.stats.apps}</td>
                      <td className="px-2 py-2 text-center text-sm tabular-nums text-text-muted hidden sm:table-cell">{p.stats.starts}</td>
                      <td className="px-2 py-2 text-center text-sm tabular-nums text-text-muted hidden md:table-cell">{p.stats.mins}</td>
                      <td className="px-2 py-2 text-center text-sm tabular-nums font-semibold text-text-primary">{p.pos === 'PO' ? <span className="text-text-muted font-normal" title="Goles encajados">{p.stats.ga} GC</span> : p.stats.goals}</td>
                      <td className="px-2 py-2 text-center text-sm tabular-nums text-text-body">{p.pos === 'PO' ? <span className="text-text-muted" title="Porterías a cero">{p.stats.cs} PaC</span> : p.stats.assists}</td>
                      <td className="px-2 py-2 text-center text-sm tabular-nums text-accent-gold hidden sm:table-cell">{p.stats.yel || ''}</td>
                      <td className="px-2 py-2 text-center text-sm tabular-nums text-accent-red hidden sm:table-cell">{p.stats.red || ''}</td>
                      <td className="px-2 py-2 text-center">{avgRating(p) ? <span className="text-xs font-heading font-bold tabular-nums text-text-primary">{avgRating(p).toFixed(2).replace('.', ',')}</span> : <span className="text-text-faint">—</span>}</td>
                      <td className="px-2 py-2 pr-4 text-center text-sm tabular-nums text-text-body hidden md:table-cell">{p.stats.motm || ''}</td>
                    </>}
                  </tr>
                ))}
              </SquadGroup>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <div className="py-10 text-center text-sm text-text-muted">Ningún jugador coincide con el filtro seleccionado.</div>}
      </div>
      <p className="mt-3 text-[11px] text-text-faint">Pulsa sobre un jugador para ver su ficha o ponerle a la venta. Pulsa los encabezados para ordenar.</p>
    </div>
  )
}

function SquadGroup({ g, children, cols }) {
  return (
    <>
      {g.label && (
        <tr className="bg-surface-700/40">
          <td colSpan={cols} className={cx('px-4 py-1.5 text-[11px] font-semibold', g.color)}>{g.label} <span className="text-text-muted">· {g.players.length}</span></td>
        </tr>
      )}
      {children}
    </>
  )
}

import { RedCardDetails } from './RedCards'
// «Resultados de la jornada»: el resto de partidos de la competición del usuario tras su partido, con la clasificación
import { useMemo, useState } from 'react'
import { useGame } from '../store'
import { cx, Button, Flag } from './ui'
import { ResultScore, StandingRow, StandingHead, ZoneLegend } from './widgets'
import { roundFixtures, roundTable, roundLabel, compName, LEAGUES_BY_COUNTRY, LEAGUE_BY_ID, COUNTRIES } from '../game/career'
import { fixturesOfComp } from '../game/world/comps'
import { fmtDateWeek, goalMinute } from '../game/utils'

// Fila de resultado (marcador y goleadores); al pulsarla se abre el informe del partido
export function ResultRow({ f, onOpen }) {
  const { state } = useGame()
  const user = f.h === state.clubId || f.a === state.clubId
  const scorers = (side) => f.r.g.filter((g) => g[0] === side).map((g) => `${state.players[g[1]]?.name || ''} ${goalMinute(g)}`).join(', ')
  return (
    <button type="button" onClick={() => f.r && onOpen?.(f)} className={cx('w-full px-4 py-2.5 text-left', user && 'bg-accent/[0.07]', f.r ? 'hover:bg-surface-700/40' : 'cursor-default')}>
      <ResultScore f={f} size="sm" />
      {f.r && f.r.g?.length > 0 && (
        <div className="grid grid-cols-[1fr_auto_1fr] gap-2 mt-0.5 text-[10px] text-text-muted">
          <div className="text-right leading-snug break-words">{scorers(0)}</div>
          <div className="min-w-14" />
          <div className="leading-snug break-words">{scorers(1)}</div>
        </div>
      )}
      <RedCardDetails f={f} players={state.players} scoreGap={14} />
    </button>
  )
}

export default function RoundResults({ f, onOpen, onOther }) {
  const { state } = useGame()
  const [allGroups, setAllGroups] = useState(false)
  const [fullTable, setFullTable] = useState(false)
  const fixtures = useMemo(() => roundFixtures(state, f), [state, f])
  const table = useMemo(() => roundTable(state, f), [state, f])
  const comp = state.comps[f.comp]
  const stage = comp?.stages[f.stage]
  const multi = f.round == null && (stage?.groups?.length || 0) > 1
  const mine = multi ? fixtures.filter((x) => (x.group ?? 0) === (f.group ?? 0)) : fixtures
  const rest = multi ? fixtures.filter((x) => (x.group ?? 0) !== (f.group ?? 0)) : []
  const played = fixtures.filter((x) => x.r).length
  const goals = fixtures.reduce((a, x) => a + (x.r ? x.r.hs + x.r.as : 0), 0)
  // tabla: completa hasta 24 equipos; si no, alrededor del usuario
  let rows = table?.rows || []
  let cut = false
  if (table && rows.length > 24 && !fullTable) {
    const k = Math.max(0, rows.findIndex((r) => r.id === state.clubId))
    const start = Math.max(0, Math.min(k - 4, rows.length - 9))
    rows = rows.slice(start, start + 9)
    cut = true
  }
  const byGroup = (list) => {
    const m = new Map()
    for (const x of list) { const k = x.group ?? 0; if (!m.has(k)) m.set(k, []); m.get(k).push(x) }
    return [...m.entries()]
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <div className="font-heading text-base font-bold text-text-primary">{compName(state, f.comp)} · {roundLabel(state, f)}</div>
          <div className="text-[11px] text-text-muted">{played} de {fixtures.length} partidos jugados · {goals} goles{fixtures.length && fixtures[0].date !== fixtures[fixtures.length - 1].date ? ` · del ${fmtDateWeek(fixtures[0].date).toLowerCase()} al ${fmtDateWeek(fixtures[fixtures.length - 1].date).toLowerCase()}` : ''}</div>
        </div>
        {onOther && <Button size="sm" variant="secondary" onClick={onOther}>Otras competiciones →</Button>}
      </div>
      <div className="rounded-2xl border border-border-default bg-surface-800 divide-y divide-border-default overflow-hidden">
        {mine.map((x) => <ResultRow key={x.id} f={x} onOpen={onOpen} />)}
      </div>
      {rest.length > 0 && (
        allGroups ? byGroup(rest).map(([g, list]) => (
          <div key={g}>
            <div className="text-[11px] font-semibold text-text-muted mb-1.5">{stage.groups[g]?.name}</div>
            <div className="rounded-2xl border border-border-default bg-surface-800 divide-y divide-border-default overflow-hidden">{list.map((x) => <ResultRow key={x.id} f={x} onOpen={onOpen} />)}</div>
          </div>
        )) : <div className="text-center"><Button size="sm" variant="secondary" onClick={() => setAllGroups(true)}>Ver los demás grupos ({rest.length} partidos)</Button></div>
      )}
      {table && table.rows.length > 0 && (
        <div className="rounded-2xl border border-border-default bg-surface-800 overflow-hidden">
          <div className="px-4 pt-3 pb-1 flex items-center justify-between">
            <span className="font-heading text-sm font-semibold text-text-primary">{table.title} <span className="font-body text-[11px] font-normal text-text-muted">· tras esta jornada</span></span>
            {table.rows.length > 24 && <button type="button" onClick={() => setFullTable(!fullTable)} className="text-[11px] text-text-muted hover:text-accent">{fullTable ? 'Ver menos' : `Ver los ${table.rows.length}`}</button>}
          </div>
          <StandingHead />
          {rows.map((r) => <StandingRow key={r.id} row={r} zones={table.zones} rows={table.rows} isUser={r.id === state.clubId} />)}
          {cut && <div className="px-4 py-1 text-center text-text-faint text-[10px]">···</div>}
          {table.zones?.length > 0 && <div className="px-4 py-2.5 border-t border-border-default"><ZoneLegend zones={table.zones} /></div>}
        </div>
      )}
    </div>
  )
}

// Debajo de tu jornada: las demás categorías de tu país, cada una con su jornada de esos días (todos los grupos)
export function CountryResults({ f, onOpen }) {
  const { state } = useGame()
  const me = state.clubs[state.clubId]
  const sections = useMemo(() => {
    const out = []
    const ids = new Set((LEAGUES_BY_COUNTRY[me.country] || []).map((L) => L.id))
    // también los play-offs de ascenso de tu país cuando se están jugando
    for (const [id, c] of Object.entries(state.comps)) if (c.kind === 'po' && LEAGUE_BY_ID[c.league || c.of]?.country === me.country) ids.add(id)
    for (const id of ids) {
      if (id === f.comp || !state.comps[id]) continue
      // la jornada de esos días: el último partido jugado hasta la fecha del tuyo (como mucho una semana antes)
      let ref = null
      for (const x of fixturesOfComp(state, id)) {
        if (!x.r || x.date > f.date || x.date < addDaysIso(f.date, -7)) continue
        if (!ref || x.date > ref.date || (x.date === ref.date && x.id > ref.id)) ref = x
      }
      if (!ref) continue
      const fs = roundFixtures(state, ref).filter((x) => state.clubs[x.h] && state.clubs[x.a])
      const L = LEAGUE_BY_ID[state.comps[id].league || state.comps[id].of]
      out.push({ id, ref, fs, tier: (Number(L?.tier) || 9) + (state.comps[id].kind === 'po' ? 0.5 : 0) })
    }
    return out.sort((a, b) => a.tier - b.tier)
  }, [state, f, me])
  if (!sections.length) return null
  const flag = COUNTRIES[me.country]?.flag
  return (
    <div className="space-y-4" data-testid="otras-categorias">
      <div className="flex items-center gap-2 pt-1">
        <Flag code={flag} className="w-5 h-3.5" />
        <span className="font-heading text-[15px] font-bold text-text-primary">Resto de categorías · {COUNTRIES[me.country]?.name}</span>
      </div>
      {sections.map(({ id, ref, fs }) => {
        const comp = state.comps[id]
        const stage = comp.stages[ref.stage]
        const groups = new Map()
        for (const x of fs) { const k = x.group ?? 0; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(x) }
        const multi = groups.size > 1
        const played = fs.filter((x) => x.r).length
        return (
          <div key={id}>
            <div className="flex items-baseline justify-between gap-2 mb-1.5">
              <span className="font-heading text-sm font-bold text-text-primary truncate">{compName(state, id)} · {multi && stage?.groups?.[ref.group ?? 0]?.name ? roundLabel(state, ref).replace(` · ${stage.groups[ref.group ?? 0].name}`, '') : roundLabel(state, ref)}</span>
              <span className="text-[11px] text-text-muted whitespace-nowrap">{played}/{fs.length} jugados</span>
            </div>
            <div className="rounded-2xl border border-border-default bg-surface-800 overflow-hidden">
              {[...groups.entries()].map(([g, list], gi) => (
                <div key={g} className={cx(gi > 0 && 'border-t border-border-default')}>
                  {multi && <div className="px-4 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wide text-text-faint">{stage?.groups?.[g]?.name || `Grupo ${g + 1}`}</div>}
                  <div className="divide-y divide-border-default">{list.map((x) => <ResultRow key={x.id} f={x} onOpen={onOpen} />)}</div>
                </div>
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}
// fecha ISO ± días (sin depender de la zona horaria)
function addDaysIso(iso, n) {
  const d = new Date(iso + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

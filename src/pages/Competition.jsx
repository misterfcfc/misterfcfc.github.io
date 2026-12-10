import { tr, countryName, tierName } from '../lib/interfaceTranslations'
import { countryOrder } from '../game/world/leagueOrder'
import { RedCardDetails } from '../components/RedCards'
import { useMemo, useState } from 'react'
import { useGradual } from '../lib/gradual'
import { useGame } from '../store'
import { CompLogo } from '../components/CompLogo'
import { PageTitle, Tabs, Crest, FormChips, cx, Card, ChevronLeft, ChevronRight, Flag, Empty, TrophyIcon, Picker } from '../components/ui'
import { ZoneLegend, ResultScore, zoneForRow, ZONE_STYLE } from '../components/widgets'
import { leaders, avgRating, compLeaders, compName, roundLabel, userLeague, COUNTRIES, LEAGUES, LEAGUE_BY_ID, LEAGUES_BY_COUNTRY, CONT, seasonLabel } from '../game/career'
import { finalTable, leagueZones, coefRanking, groupRanked, poLosers } from '../game/world/season'
import { groupTable, combinedTable, fixturesOfComp } from '../game/world/comps'
import { fmtDateWeek, fmtDateShort, goalMinute } from '../game/utils'
import { CONFEDERATIONS } from '../game/world/data'
import { cupIdsOf } from '../game/world/cups'
import { tieInfo } from '../modals/TieModal'
import { competitionHistory } from '../game/competitionHistory'

const CONF_ORDER = ['UEFA', 'CONMEBOL', 'CONCACAF', 'AFC', 'CAF', 'OFC']
const CONT_ORDER = ['UCL', 'UEL', 'UECL', 'LIB', 'SUD', 'CCC', 'AFC', 'CAF']
const INTL_ORDER = ['CWC', 'INTERCONT', 'USC', 'RECOPA']
// competiciones de selecciones de la temporada: primero los grandes torneos, luego las clasificaciones
const NT_ORDER = ['WC', 'EURO', 'CA', 'AFCON', 'ASIAN', 'GOLD', 'UNL', 'WCQ-IC', 'WCQ-UEFA', 'WCQ-CONMEBOL', 'WCQ-CAF', 'WCQ-AFC', 'WCQ-AFC4', 'WCQ-CONCACAF', 'WCQ-OFC', 'EUROQ', 'AFCONQ']
const ntComps = (state) => [...NT_ORDER.filter((id) => state.comps[id]), ...state.compOrder.filter((id) => state.comps[id]?.kind === 'nt' && !NT_ORDER.includes(id))]

// ───────────── Selector de competición ─────────────
// «Play-off de ascenso a 2.ª Federación» → «play-off de ascenso a 2.ª Federación» (respeta mayúsculas internas)
const lcFirst = (t) => (t ? t.charAt(0).toLowerCase() + t.slice(1) : '')

function CompPicker({ value, onChange }) {
  const { state } = useGame()
  const options = useMemo(() => {
    const me = state.clubs[state.clubId]
    const ranking = coefRanking(state)
    const cupsOf = (code) => cupIdsOf(code).filter((id) => state.comps[id])
    const intl = INTL_ORDER.filter((id) => state.comps[id])
    const mine = [userLeague(state), ...[...CONT_ORDER, ...cupsOf(me.country), ...intl].filter((id) => state.comps[id] && compHasUser(state, id))]
    const flagOf = (code) => <Flag code={COUNTRIES[code]?.flag} className="w-5 h-3.5" />
    // cada competición con su logo real (CompLogo)
    const logo = (id) => <CompLogo comp={state.comps[id]} className="w-6 h-6" />
    const out = mine.map((id) => ({ value: id, label: compName(state, id), group: tr('Tus competiciones'), icon: logo(id) }))
    // tu país, justo después (todas sus categorías, la copa y la supercopa)
    for (const L of (LEAGUES_BY_COUNTRY[me.country] || []).filter((L) => state.comps[L.id] && !mine.includes(L.id))) out.push({ value: L.id, label: L.name, group: countryName(COUNTRIES[me.country]), groupIcon: flagOf(me.country), icon: logo(L.id) })
    for (const id of cupsOf(me.country).filter((id) => !mine.includes(id))) out.push({ value: id, label: state.comps[id].name, group: countryName(COUNTRIES[me.country]), groupIcon: flagOf(me.country), icon: logo(id) })
    for (const id of CONT_ORDER.filter((id) => state.comps[id] && !mine.includes(id))) out.push({ value: id, label: state.comps[id].name, group: tr('Competiciones continentales'), icon: logo(id) })
    for (const id of intl.filter((id) => !mine.includes(id))) out.push({ value: id, label: state.comps[id].name, group: tr('Mundial de Clubes y supercopas'), icon: logo(id) })
    for (const id of ntComps(state)) out.push({ value: id, label: state.comps[id].name, group: tr('Selecciones'), icon: logo(id) })
    for (const cf of CONF_ORDER) {
      const codes = Object.entries(COUNTRIES).filter(([code, c]) => code !== me.country && c.conf === cf && LEAGUES_BY_COUNTRY[code]?.some((L) => state.comps[L.id])).map(([code]) => code)
      const cs = countryOrder(codes, me.country, cf === 'UEFA' ? ranking : [], COUNTRIES)
      for (const code of cs) {
        const c = COUNTRIES[code]
        for (const L of LEAGUES_BY_COUNTRY[code].filter((L) => state.comps[L.id] && !mine.includes(L.id))) out.push({ value: L.id, label: L.name, sub: tr(CONFEDERATIONS[cf]), group: countryName(c), groupIcon: flagOf(code), icon: logo(L.id) })
        for (const id of cupsOf(code).filter((id) => !mine.includes(id))) out.push({ value: id, label: state.comps[id].name, sub: tr(CONFEDERATIONS[cf]), group: countryName(c), groupIcon: flagOf(code), icon: logo(id) })
      }
    }
    return out
  }, [state])
  return (
    <Picker value={value} onChange={onChange} options={options} label="Elegir competición" title="Competición" search
      prefix={<span className="text-[11px] font-semibold text-text-muted whitespace-nowrap mr-0.5">{tr('Competición')}</span>}
      className="rounded-[20px] border border-border-strong bg-surface-800 pl-3 pr-3 min-h-10 py-1 max-w-full" valueClassName="text-sm font-semibold leading-tight text-text-primary max-w-[52vw] sm:max-w-xs" testId="comp-picker" />
  )
}
function compHasUser(state, id) {
  return fixturesOfComp(state, id).some((f) => f.h === state.clubId || f.a === state.clubId)
    || state.comps[id].stages.some((s) => (s.direct || []).includes(state.clubId) || (s.entries || []).some((e) => e.includes(state.clubId)) || (s.seeds || []).includes(state.clubId))
}

// ───────────── Tabla ─────────────
function TableView({ rows, zones, title, sub, compact }) {
  const { state, setModal } = useGame()
  return (
    <div className="rounded-3xl border border-border-default bg-surface-800 overflow-x-auto">
      {title && <div className="px-4 pt-3 pb-2 flex items-baseline justify-between gap-3"><h3 className="font-heading text-[15px] font-bold text-text-primary">{title}</h3>{sub && <span className="text-[11px] text-text-muted">{sub}</span>}</div>}
      <table className="w-full">
        <thead className="border-b border-border-default">
          <tr className="text-[11px] font-semibold text-text-muted">
            <th className="pl-3 pr-1.5 sm:pl-4 sm:pr-2 py-2.5 text-left w-10">#</th><th className="px-1.5 sm:px-2 py-2.5 text-left w-full">{tr('Equipo')}</th>
            <th className="px-1.5 sm:px-2 py-2.5 text-center">{tr('PJ')}</th><th className="px-1.5 sm:px-2 py-2.5 text-center">Pts</th>
            <th className="px-1.5 sm:px-2 py-2.5 text-center">{tr('G')}</th><th className="px-1.5 sm:px-2 py-2.5 text-center">{tr('E')}</th><th className="px-1.5 sm:px-2 py-2.5 text-center">{tr('P')}</th>
            {!compact && <><th className="px-2 py-2.5 text-center hidden sm:table-cell">{tr('GF')}</th><th className="px-2 py-2.5 text-center hidden sm:table-cell">{tr('GC')}</th></>}
            <th className="px-1.5 sm:px-2 py-2.5 text-center">{tr('DG')}</th>{!compact && <th className="px-2 py-2.5 text-left hidden md:table-cell pr-4">{tr('Forma')}</th>}
          </tr>
        </thead>
        <tbody>
          {!rows.length && <p className="px-4 py-4 text-sm text-text-muted">{tr('No hay campeones disponibles en este periodo.')}</p>}
      {rows.map((r) => {
            const z = zoneForRow(state, zones, r, rows)
            const st = z && ZONE_STYLE[z.kind]
            const isUser = r.id === state.clubId
            return (
              <tr key={r.id} onClick={() => setModal({ type: 'club', clubId: r.id })} className={cx('border-t border-border-default cursor-pointer transition-colors', isUser ? 'bg-accent/[0.07]' : 'hover:bg-surface-700/40')}>
                <td className="pl-3 pr-1.5 sm:pl-4 sm:pr-2 py-2">
                  <span title={z?.label} className={cx('w-7 h-7 rounded-full text-xs font-heading font-bold inline-flex items-center justify-center', st ? cx('ring-1 ring-inset', st.ring) : 'text-text-muted')}>{r.pos}</span>
                </td>
                <td className="px-1.5 sm:px-2 py-2 w-full max-w-0"><div className="flex items-center gap-2 sm:gap-2.5 min-w-0"><Crest id={r.id} className="w-6 h-6" /><span className={cx('text-sm truncate', isUser ? 'font-bold text-text-primary' : 'text-text-body')}>{state.clubs[r.id]?.name}</span>{state.clubs[r.id]?.reserve && <span className="shrink-0 text-[9px] sm:text-[10px] font-semibold text-text-faint border border-border-strong rounded-full px-1 sm:px-1.5" title={tr('Equipo filial: no puede ascender a la categoría de su primer equipo ni por encima')}>{tr('Filial')}</span>}{r.carry ? <span className="shrink-0 text-[10px] text-text-faint" title={tr('Puntos arrastrados de la fase anterior')}>({r.carry})</span> : null}</div></td>
                <td className="px-1.5 sm:px-2 py-2 text-center text-sm tabular-nums text-text-body">{r.pj}</td>
                <td className="px-1.5 sm:px-2 py-2 text-center"><span className={cx('font-heading text-base font-bold tabular-nums', isUser ? 'text-accent' : 'text-text-primary')}>{r.pts}</span></td>
                <td className="px-1.5 sm:px-2 py-2 text-center text-sm tabular-nums text-text-muted">{r.g}</td>
                <td className="px-1.5 sm:px-2 py-2 text-center text-sm tabular-nums text-text-muted">{r.e}</td>
                <td className="px-1.5 sm:px-2 py-2 text-center text-sm tabular-nums text-text-muted">{r.p}</td>
                {!compact && <><td className="px-2 py-2 text-center text-sm tabular-nums text-text-muted hidden sm:table-cell">{r.gf}</td><td className="px-2 py-2 text-center text-sm tabular-nums text-text-muted hidden sm:table-cell">{r.gc}</td></>}
                <td className="px-1.5 sm:px-2 py-2 text-center text-sm tabular-nums text-text-body whitespace-nowrap">{r.dg > 0 ? '+' : ''}{r.dg}</td>
                {!compact && <td className="px-2 py-2 pr-4 hidden md:table-cell"><FormChips form={r.form} size="sm" /></td>}
              </tr>
            )
          })}
        </tbody>
      </table>
      {zones?.length > 0 && <div className="px-4 py-3 border-t border-border-default"><ZoneLegend zones={zones} /></div>}
    </div>
  )
}

// ───────────── Cuadro de eliminatorias ─────────────
function TieCard({ tie }) {
  const { state, setModal } = useGame()
  const { fs, agg } = tieInfo(state, tie)
  const last = fs[fs.length - 1]
  // a ida y vuelta: la eliminatoria entera (los dos partidos con sus goleadores); a partido único, su informe
  const open = () => {
    if (tie.bye) return
    if (fs.length > 1) { setModal({ type: 'tie', tieId: tie.id }); return }
    const f = fs.find((x) => x.r)
    if (f) setModal({ type: 'report', fixtureId: f.id })
  }
  const Team = ({ id, score }) => {
    if (id == null) return <div className="flex items-center gap-2 h-7 text-xs text-text-faint">{tr('Por decidir')}</div>
    const won = tie.w === id
    return (
      <div className={cx('flex items-center gap-2 h-7', tie.w != null && !won && 'opacity-50')}>
        <Crest id={id} className="w-5 h-5" />
        <span className={cx('text-[13px] truncate flex-1', id === state.clubId ? 'text-accent font-bold' : won ? 'text-text-primary font-semibold' : 'text-text-body')}>{state.clubs[id]?.name}</span>
        {score != null && <span className="font-heading font-bold text-sm tabular-nums text-text-primary">{score}</span>}
      </div>
    )
  }
  return (
    <button type="button" onClick={open} data-tie={tie.id} className="w-full text-left rounded-2xl border border-border-default bg-surface-900/40 px-3 py-2 hover:border-border-strong">
      <Team id={tie.a} score={agg ? agg[0] : null} />
      <Team id={tie.b} score={agg ? agg[1] : null} />
      {tie.bye ? <div className="text-[10px] text-text-faint mt-0.5">{tr('Pase directo')}</div> : (
        <div className="text-[10px] text-text-muted mt-0.5 flex flex-wrap gap-x-2">
          {fs.map((f) => <span key={f.id}>{f.leg ? (f.leg === 1 ? 'Ida' : 'Vuelta') : 'Partido único'}: {f.r ? `${state.clubs[f.h]?.short} ${f.r.hs}-${f.r.as} ${state.clubs[f.a]?.short}` : fmtDateShort(f.date)}</span>)}
          {last?.r?.pens && <span className="text-accent-gold">Penaltis {last.r.pens[0]}-{last.r.pens[1]}</span>}
          {last?.r?.et && !last.r.pens && <span>{tr('Prórroga')}</span>}
        </div>
      )}
    </button>
  )
}

// Nº de cruces previstos por ronda (rondas aún sin sortear)
function plannedTies(stage) {
  const rounds = stage.rounds || []
  if (stage.type === 'ladder' && stage.entries) {
    const out = []
    let prev = 0
    for (let i = 0; i < rounds.length; i++) { const n = ((stage.entries[i]?.length || 0) + prev) / 2; out.push(Number.isInteger(n) && n > 0 ? n : null); prev = rounds[i].ties?.length || (out[i] || 0) }
    return out
  }
  return rounds.map((r) => r.pairs?.length || null)
}

function Bracket({ stage, title }) {
  const rounds = stage.rounds || []
  const planned = plannedTies(stage)
  return (
    <Card title={title || stage.name} flush>
      <div className="overflow-x-auto">
        <div className="flex gap-4 p-4 min-w-max">
          {rounds.map((r, i) => (
            <div key={i} className="w-[250px] shrink-0">
              <div className="text-[11px] font-bold text-text-secondary mb-2 flex items-center justify-between"><span>{r.name}</span><span className="text-text-faint font-normal">{r.dates?.[0] ? fmtDateShort(r.dates[0]) : ''}</span></div>
              {r.ties?.length ? <div className="space-y-2">{r.ties.map((t) => <TieCard key={t.id} tie={t} />)}</div> : <div className="rounded-2xl border border-dashed border-border-default px-3 py-4 text-xs text-text-faint text-center">Por disputar{planned[i] ? ` · ${planned[i]} cruce${planned[i] === 1 ? '' : 's'}` : ''}</div>}
            </div>
          ))}
        </div>
      </div>
    </Card>
  )
}


// ───────────── Vistas por tipo de competición ─────────────
function Pills({ views, value, onChange }) {
  if (views.length < 2) return null
  return (
    <div className="flex flex-wrap gap-2 mb-4" role="tablist" aria-label="Fase">
      {views.map((v) => (
        <button key={v.id} type="button" role="tab" aria-selected={value === v.id} onClick={() => onChange(v.id)}
          className={cx('h-8 px-3.5 rounded-full text-[13px] font-semibold border transition-colors', value === v.id ? 'bg-text-primary text-surface-900 border-text-primary' : 'bg-surface-800 border-border-default text-text-secondary hover:text-text-primary')}>
          {tr(v.label)}{v.live && <span className="ml-1.5 inline-block w-1.5 h-1.5 rounded-full bg-accent align-middle" />}
        </button>
      ))}
    </div>
  )
}

function StagedView({ views, compId }) {
  const def = (views.find((v) => v.current) || views[views.length - 1] || {}).id
  const [sel, setSel] = useState(null)
  const cur = views.find((v) => v.id === sel) ? sel : def
  const v = views.find((x) => x.id === cur)
  return (
    <div key={compId}>
      <Pills views={views} value={cur} onChange={setSel} />
      {v ? v.render() : <Empty>{tr('Sin datos todavía.')}</Empty>}
    </div>
  )
}

const started = (s) => s && (s.status !== 'pending' || (s.rounds || []).some((r) => r.ties?.length))
const koSeedZone = (ko) => (ko?.seedsN ? [{ from: 1, to: ko.seedsN, kind: 'po', label: ko.name }] : [])

function GroupGrid({ comp, sIdx, zones, title }) {
  const { state } = useGame()
  const s = comp.stages[sIdx]
  // ligas de muchos grupos (Tercera Federación, Serie D, Série D…): un grupo cada vez, empezando por el del usuario
  const many = s.groups.length > 4
  const mine = s.groups.findIndex((g) => g.teams.includes(state.clubId))
  const [sel, setSel] = useState(mine >= 0 ? mine : 0)
  const shownAll = many && sel >= 0 ? [sel] : s.groups.map((g, gi) => gi)
  const nDraw = useGradual(shownAll.length, `${comp.id}:${sIdx}:${sel}`, 2, 2)
  const shown = shownAll.slice(0, nDraw)
  return (
    <div className="space-y-3">
      {title && <h3 className="font-heading text-lg font-bold text-text-primary">{title}</h3>}
      {many && (
        <div className="flex flex-wrap items-center gap-2">
          <Picker value={sel} onChange={(v) => setSel(Number(v))} label="Elegir grupo" title="Grupo"
            options={[...s.groups.map((g, gi) => ({ value: gi, label: g.name, sub: gi === mine ? tr('Tu grupo') : null })), { value: -1, label: `Todos los grupos (${s.groups.length})` }]}
            prefix={<span className="text-[11px] font-semibold text-text-muted mr-0.5">Grupo</span>}
            className="rounded-[20px] border border-border-strong bg-surface-800 pl-3 pr-3 min-h-10 py-1 max-w-full" valueClassName="text-sm font-semibold leading-tight text-text-primary max-w-[56vw] sm:max-w-xs" />
          {sel >= 0 && (
            <div className="inline-flex items-center gap-1">
              <button type="button" aria-label="Grupo anterior" onClick={() => setSel((sel - 1 + s.groups.length) % s.groups.length)} className="w-10 h-10 inline-flex items-center justify-center rounded-full border border-border-strong bg-surface-800 text-text-secondary hover:text-text-primary"><ChevronLeft className="w-4 h-4" /></button>
              <button type="button" aria-label="Grupo siguiente" onClick={() => setSel((sel + 1) % s.groups.length)} className="w-10 h-10 inline-flex items-center justify-center rounded-full border border-border-strong bg-surface-800 text-text-secondary hover:text-text-primary"><ChevronRight className="w-4 h-4" /></button>
            </div>
          )}
        </div>
      )}
      <div className={cx('grid gap-4', shownAll.length === 1 ? '' : s.groups.length >= 4 ? 'md:grid-cols-2 min-[1760px]:grid-cols-4' : s.groups.length === 3 ? 'min-[1500px]:grid-cols-3' : 'md:grid-cols-2')}>
        {shown.map((gi) => { const g = s.groups[gi]; return <TableView key={gi} compact={shownAll.length > 1} rows={groupTable(state, comp, sIdx, gi)} zones={typeof zones === 'function' ? zones(g, gi) : zones} title={g.name} /> })}
      </div>
    </div>
  )
}

function leagueViews(state, comp) {
  const zonesAll = leagueZones(state, comp.id)
  const views = []
  const two = comp.phases.length === 2
  const noPo = zonesAll.filter((z) => z.kind !== 'po')
  if (two) {
    comp.phases.forEach((ph, pi) => {
      const rrIdx = comp.stages.findIndex((s) => s.phase === pi && s.type === 'rr')
      const rr = comp.stages[rrIdx]
      const koIdx = comp.stages.findIndex((s) => s.phase === pi && s.type === 'ko')
      const ko = comp.stages[koIdx]
      // cuadrangulares (Liga FUTVE 2026): grupos sorteados entre los ocho primeros antes de la final
      const spIdx = comp.stages.findIndex((s) => s.phase === pi && s.type === 'split')
      const sp = comp.stages[spIdx]
      if (!started(rr)) return
      const z = sp?.draw ? [{ from: 1, to: Math.max(...sp.draw.heads, ...sp.draw.pots.flat()), kind: 'po', label: sp.name }] : koSeedZone(ko)
      views.push({
        id: 'ph' + pi, label: ph.name, current: rr.status === 'active' || sp?.status === 'active' || (ko && ko.status === 'active'), live: rr.status === 'active' || sp?.status === 'active' || ko?.status === 'active',
        render: () => (
          <div className="space-y-5">
            {comp.champions?.[pi] != null && <Champion id={comp.champions[pi]} label={`Campeón del ${ph.name}`} />}
            {rr.groups.length > 1 ? <GroupGrid comp={comp} sIdx={rrIdx} zones={z} /> : <TableView rows={groupTable(state, comp, rrIdx, 0)} zones={z} title={ph.name} />}
            {started(sp) && <GroupGrid comp={comp} sIdx={spIdx} zones={[{ from: 1, to: 1, kind: 'po', label: ko?.name || 'Final' }]} title={`${sp.name} · ${ph.name}`} />}
            {started(ko) && <Bracket stage={ko} title={`${ko.name} · ${ph.name}`} />}
          </div>
        ),
      })
    })
    const rrIdxs = comp.stages.map((s, i) => (s.type === 'rr' ? i : -1)).filter((i) => i >= 0)
    views.push({ id: 'anual', label: 'Tabla anual', render: () => <TableView rows={combinedTable(state, comp, rrIdxs, comp.teams)} zones={noPo} title="Tabla anual (Apertura + Clausura)" sub="Decide las plazas continentales y el descenso" /> })
    const fin = comp.stages.find((s) => s.final)
    if (fin && started(fin) && !fin.sameChampion) views.push({ id: 'final', label: 'Final por el título', current: fin.status === 'active', live: fin.status === 'active', render: () => <Bracket stage={fin} title="Final por el título" /> })
  } else {
    const rrIdx = comp.stages.findIndex((s) => s.type === 'rr')
    const rr = comp.stages[rrIdx]
    const splitIdx = comp.stages.findIndex((s) => s.type === 'split')
    const split = comp.stages[splitIdx]
    const koIdx = comp.stages.findIndex((s) => s.type === 'ko' && !s.final)
    const ko = comp.stages[koIdx]
    if (rr.groups.length > 1) {
      const perGroup = ko && (ko.per === 'group' || ko.per === 'cross')
      const ranked = groupRanked(LEAGUE_BY_ID[comp.id])
      const gz = ranked ? (g, gi) => leagueZones(state, comp.id, gi) : perGroup ? koSeedZone({ ...ko, seedsN: ko.seedsN }) : []
      views.push({ id: 'grupos', label: rr.groups.length > 2 ? `Grupos (${rr.groups.length})` : rr.groups.map((g) => g.name).join(' y '), current: rr.status === 'active', live: rr.status === 'active', render: () => <GroupGrid comp={comp} sIdx={rrIdx} zones={gz} /> })
      if (!ranked || comp.tier === 1) views.push({ id: 'general', label: 'Clasificación general', render: () => <TableView rows={combinedTable(state, comp, [rrIdx], comp.teams)} zones={noPo} title="Clasificación general" sub="Decide las plazas continentales" /> })
    } else {
      views.push({
        id: 'regular', label: split ? 'Fase regular' : 'Clasificación', current: rr.status === 'active' || (!split && !started(ko)), live: rr.status === 'active',
        render: () => <TableView rows={groupTable(state, comp, rrIdx, 0)} zones={split ? (started(split) ? [] : splitZones(split)) : zonesAll} title={split ? 'Fase regular' : null} />,
      })
    }
    if (split && started(split)) {
      views.unshift({ id: 'split', label: 'Segunda fase', current: true, live: split.status === 'active', render: () => <GroupGrid comp={comp} sIdx={splitIdx} zones={zonesAll} /> })
    }
    if (ko && started(ko)) views.push({ id: 'ko', label: ko.name, current: ko.status !== 'pending', live: ko.status === 'active', render: () => <Bracket stage={ko} /> })
  }
  // play-offs de ascenso/descenso
  // (el play-off de la categoría inferior solo aparece aquí si un equipo de esta liga se juega la permanencia)
  const pos = [state.comps[`EPO-${comp.id}`], state.comps[`PO-${comp.id}`], Object.values(state.comps).find((c) => c.kind === 'po' && !c.playout && c.upper === comp.id && (c.entrants || []).some((e) => e.league === comp.id)), state.comps[`PL-${comp.id}`]].filter(Boolean)
  for (const pc of pos) {
    const isUp = pc.league === comp.id && !pc.playout
    const winners = pc.winners || (pc.champion != null ? [pc.champion] : [])
    views.push({
      id: pc.id, label: pc.euro ? 'Play-off europeo' : pc.playout ? pc.name : isUp ? 'Play-off de ascenso' : 'Play-off de permanencia', current: !pc.waiting && !pc.done, live: !pc.waiting && !pc.done,
      render: () => (pc.waiting
        ? <Card title={pc.name}><p className="text-sm text-text-secondary">Se disputará al terminar la temporada regular. Participantes: {entrantsText(pc)}.</p></Card>
        : <div className="space-y-4">
            {pc.done && pc.playout && <MovedList ids={poLosers(pc.stages[0])} label={`Descienden a ${LEAGUE_BY_ID[pc.lower]?.short || 'la categoría inferior'}`} down />}
            {pc.done && !pc.playout && winners.length > 1 && <MovedList ids={winners.filter((id) => state.clubs[id]?.league === pc.league || state.clubs[id]?.league === pc.upper)} label={`Ganadores del ${lcFirst(pc.name)}`} />}
            {!pc.playout && winners.length === 1 && <Champion id={winners[0]} label={`Ganador del ${lcFirst(pc.name)}`} />}
            <Bracket stage={pc.stages[0]} title={pc.name} />
          </div>),
    })
  }
  return views
}
// Participantes de un play-off en pocas palabras («Del 2.º al 5.º de cada grupo (72 equipos)», «Los 4 peores 13.º»…)
function entrantsText(pc) {
  const ent = pc.entrants || []
  const worst = ent.filter((e) => e.worst)
  if (worst.length) return `los ${worst.length} peores ${worst[0].worst.pos}.º de los grupos de ${LEAGUE_BY_ID[worst[0].league]?.short}`
  const grouped = ent.filter((e) => e.group != null)
  const parts = []
  if (grouped.length) {
    const byLeague = {}
    for (const e of grouped) (byLeague[e.league] = byLeague[e.league] || []).push(e)
    for (const [lid, es] of Object.entries(byLeague)) {
      const ps = [...new Set(es.map((e) => e.pos))].sort((a, b) => a - b)
      const gs = new Set(es.map((e) => e.group))
      const L = LEAGUE_BY_ID[lid]
      const nG = L?.stages?.[0]?.groups?.names?.length || gs.size
      const rng = ps.length > 1 ? `del ${ps[0]}.º al ${ps[ps.length - 1]}.º` : `el ${ps[0]}.º`
      const gname = (gi) => L?.stages?.[0]?.groups?.names?.[gi] || `grupo ${gi + 1}`
      parts.push(gs.size === nG ? `${rng} de cada grupo de ${L?.short} (${es.length} equipos)` : `${rng} de ${[...gs].map(gname).join(' y ')}`)
    }
  }
  const flat = ent.filter((e) => e.group == null && e.pos)
  const byL = {}
  for (const e of flat) (byL[e.league] = byL[e.league] || []).push(e.pos)
  for (const [lid, ps] of Object.entries(byL)) {
    const q = [...ps].sort((a, b) => a - b)
    const run = q.length > 2 && q[q.length - 1] - q[0] === q.length - 1
    parts.push(run ? `del ${q[0]}.º al ${q[q.length - 1]}.º de ${LEAGUE_BY_ID[lid]?.short}` : q.map((x) => `${x}.º de ${LEAGUE_BY_ID[lid]?.short}`).join(', '))
  }
  return parts.join('; ')
}
function MovedList({ ids, label, down = false }) {
  const { state } = useGame()
  if (!ids.length) return null
  return (
    <div className={cx('rounded-3xl border px-5 py-4', down ? 'border-accent-red/40 bg-accent-red/[0.06]' : 'border-accent-gold/40 bg-accent-gold/[0.07]')}>
      <div className={cx('text-[11px] font-semibold mb-2', down ? 'text-accent-red' : 'text-accent-gold')}>{label}</div>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {ids.map((id) => (
          <div key={id} className="flex items-center gap-2 min-w-0">
            <Crest id={id} className="w-6 h-6" />
            <span className="text-sm font-semibold text-text-primary truncate">{state.clubs[id]?.short || state.clubs[id]?.name}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
function splitZones(split) {
  const out = []
  const kinds = ['po', 'upq', 'downq']
  split.groups.forEach((g, i) => out.push({ from: g.from, to: g.to, kind: kinds[i] || 'po', label: g.name, side: true }))
  return out
}

function LeagueTables({ comp }) {
  const { state } = useGame()
  const views = leagueViews(state, comp)
  return (
    <div className="space-y-5">
      {comp.champion != null && <Champion id={comp.champion} label={`Campeón ${seasonLabel(state.seasonYear)}`} phases={comp.phases} champions={comp.champions} />}
      {comp.groupChampions?.length > 0 && <MovedList ids={comp.groupChampions} label={`Campeones de grupo ${seasonLabel(state.seasonYear)}`} />}
      <StagedView views={views} compId={comp.id} />
    </div>
  )
}

function Champion({ id, label, phases, champions }) {
  const { state } = useGame()
  return (
    <div className="rounded-3xl border border-accent-gold/40 bg-accent-gold/[0.07] px-5 py-4 flex flex-wrap items-center gap-4">
      <TrophyIcon className="w-7 h-7 text-accent-gold" />
      <Crest id={id} className="w-10 h-10" />
      <div className="flex-1 min-w-0">
        <div className="text-[11px] font-semibold text-accent-gold">{label}</div>
        <div className="font-heading text-xl font-bold text-text-primary">{state.clubs[id]?.name}</div>
      </div>
      {phases?.length === 2 && champions?.length === 2 && (
        <div className="text-xs text-text-secondary space-y-0.5">{phases.map((ph, i) => champions[i] != null && <div key={i}>{ph.name}: <span className="text-text-primary font-semibold">{state.clubs[champions[i]]?.name}</span></div>)}</div>
      )}
    </div>
  )
}

const CONT_ZONES = {
  swiss: [{ from: 1, to: 8, kind: 'up', label: 'Octavos de final' }, { from: 9, to: 24, kind: 'upq', label: 'Play-off de eliminatorias' }, { from: 25, to: 36, kind: 'down', label: 'Eliminado' }],
  region: [{ from: 1, to: 8, kind: 'up', label: 'Octavos de final' }],
  LIB: [{ from: 1, to: 2, kind: 'up', label: 'Octavos de final' }, { from: 3, to: 3, kind: 'downq', label: 'Pasa a la Sudamericana' }],
  SUD: [{ from: 1, to: 1, kind: 'up', label: 'Octavos de final' }, { from: 2, to: 2, kind: 'upq', label: 'Play-off' }],
  CAF: [{ from: 1, to: 2, kind: 'up', label: 'Cuartos de final' }],
}

function ContView({ comp }) {
  const { state } = useGame()
  const views = comp.stages.map((s, si) => {
    const pend = !started(s)
    const render = () => {
      if (pend) return <Card title={s.name}><p className="text-sm text-text-secondary">{s.waitFor ? `Se sorteará cuando termine${s.waitFor.length > 1 ? 'n' : ''} ${s.waitFor.map(([cid]) => compName(state, cid)).join(', ')}.` : s.type === 'swiss' ? 'El sorteo se celebrará al terminar las rondas previas.' : s.type === 'rr' ? 'El sorteo de grupos se celebrará al terminar las rondas previas.' : 'Se disputará al terminar la fase anterior.'}</p></Card>
      if (s.type === 'ladder' || s.type === 'ko') return <Bracket stage={s} />
      if (s.type === 'swiss') {
        if (s.regions) return <GroupGrid comp={comp} sIdx={si} zones={CONT_ZONES.region} />
        return <TableView rows={groupTable(state, comp, si, 0)} zones={CONT_ZONES.swiss} title={s.name} sub="36 equipos · 8 partidos cada uno" />
      }
      if (s.type === 'rr') return <GroupGrid comp={comp} sIdx={si} zones={s.zones || CONT_ZONES[comp.id] || CONT_ZONES.CAF} />
      return null
    }
    return { id: 's' + si, label: s.name, current: s.status === 'active', live: s.status === 'active', render }
  })
  if (!views.some((v) => v.current)) {
    const lastStarted = [...comp.stages].map((s, i) => (started(s) ? i : -1)).filter((i) => i >= 0).pop()
    if (lastStarted != null) views[lastStarted].current = true
    else if (views[0]) views[0].current = true
  }
  return (
    <div className="space-y-5">
      {comp.champion != null && <Champion id={comp.champion} label={comp.kind === 'nt' ? `Campeona · ${comp.name}` : `Campeón ${seasonLabel(state.seasonYear)}`} />}
      {comp.kind === 'nt' && comp.qual && comp.done && (state.intl?.q?.[comp.qual.key] || []).length > 0 && (
        <Card title={`Clasificados · ${comp.qual.key.replace(/^WC/, 'Mundial ').replace(/^EURO/, 'Eurocopa ').replace(/^AFCON/, 'Copa Africana ')}`}>
          <div className="flex flex-wrap gap-1.5">{(state.intl.q[comp.qual.key] || []).map((id) => <span key={id} className="inline-flex items-center gap-1.5 rounded-full border border-border-default px-2 py-0.5 text-[12px] text-text-body"><Crest id={id} className="w-4 h-3" />{state.clubs[id]?.name}</span>)}</div>
        </Card>
      )}
      <StagedView views={views} compId={comp.id} />
    </div>
  )
}

// ───────────── Resultados ─────────────
function roundsOf(state, compId) {
  const fs = fixturesOfComp(state, compId)
  const map = new Map()
  for (const f of fs) {
    const key = f.round != null ? `${f.stage}:r${f.round}:${f.leg}` : `${f.stage}:${f.md}`
    if (!map.has(key)) map.set(key, { key, date: f.date, fs: [] })
    const e = map.get(key)
    e.fs.push(f)
    if (f.date < e.date) e.date = f.date
  }
  return [...map.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
}

function Results({ compId }) {
  const { state, setModal } = useGame()
  const rounds = useMemo(() => roundsOf(state, compId), [state, compId])
  const lastPlayed = Math.max(0, rounds.map((r) => r.fs.some((f) => f.r)).lastIndexOf(true))
  const [sel, setSel] = useState(null)
  const i = sel == null || sel >= rounds.length ? lastPlayed : sel
  const round = rounds[i]
  const comp = state.comps[compId]
  // ligas de muchos grupos (Tercera Federación: 18 grupos, 162 partidos por jornada): un grupo cada vez, como en la
  // clasificación, empezando por el del usuario
  const stg = round ? comp.stages[round.fs[0].stage] : null
  const nG = stg?.groups?.length || 0
  const many = nG > 4
  const myG = many ? stg.groups.findIndex((g) => g.teams.includes(state.clubId)) : -1
  const [gSel, setGSel] = useState(myG >= 0 ? myG : 0)
  const allG = many && !(gSel >= 0 && gSel < nG)
  const gDraw = useGradual(allG ? nG : 0, `${compId}:${i}:${gSel}`, 3, 3)
  if (!round) return <Empty>{tr('No hay partidos programados todavía.')}</Empty>
  const label = (r) => {
    const f = r.fs[0]
    if (f.round != null) return roundLabel(state, f)
    const st = comp.stages[f.stage]
    const ph = comp.phases?.length > 1 ? comp.phases[st.phase]?.name + ' · ' : ''
    if (comp.kind === 'league') return `${ph}${st.type === 'split' ? 'Segunda fase · ' : ''}Jornada ${f.md}`
    return `${st.name} · Jornada ${f.md}`
  }
  const g1 = many && gSel >= 0 && gSel < nG ? gSel : -1
  const fs = round.fs.filter((f) => (g1 < 0 || (f.group ?? 0) === g1) && (!allG || (f.group ?? 0) < gDraw)).sort((a, b) => (a.group ?? 0) - (b.group ?? 0) || a.id - b.id)
  return (
    <div>
      {many && (
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <Picker value={g1} onChange={(v) => setGSel(Number(v))} label="Elegir grupo" title="Grupo"
            options={[...stg.groups.map((g, gi) => ({ value: gi, label: g.name, sub: gi === myG ? tr('Tu grupo') : null })), { value: -1, label: `Todos los grupos (${nG})` }]}
            prefix={<span className="text-[11px] font-semibold text-text-muted mr-0.5">Grupo</span>}
            className="rounded-[20px] border border-border-strong bg-surface-800 pl-3 pr-3 min-h-10 py-1 max-w-full" valueClassName="text-sm font-semibold leading-tight text-text-primary max-w-[56vw] sm:max-w-xs" />
          {g1 >= 0 && (
            <div className="inline-flex items-center gap-1">
              <button type="button" aria-label="Grupo anterior" onClick={() => setGSel((g1 - 1 + nG) % nG)} className="w-10 h-10 inline-flex items-center justify-center rounded-full border border-border-strong bg-surface-800 text-text-secondary hover:text-text-primary"><ChevronLeft className="w-4 h-4" /></button>
              <button type="button" aria-label="Grupo siguiente" onClick={() => setGSel((g1 + 1) % nG)} className="w-10 h-10 inline-flex items-center justify-center rounded-full border border-border-strong bg-surface-800 text-text-secondary hover:text-text-primary"><ChevronRight className="w-4 h-4" /></button>
            </div>
          )}
        </div>
      )}
      <div className="flex items-center justify-between gap-3 mb-3">
        <button type="button" disabled={i <= 0} onClick={() => setSel(i - 1)} className="w-9 h-9 rounded-lg border border-border-strong flex items-center justify-center text-text-secondary hover:bg-surface-700 disabled:opacity-30" aria-label="Anterior"><ChevronLeft className="w-4 h-4" /></button>
        <div className="text-center min-w-0">
          <Picker value={i} onChange={(v) => setSel(Number(v))} label="Elegir jornada" title="Jornada" search={false}
            options={rounds.map((r, k) => ({ value: k, label: label(r), sub: fmtDateWeek(r.date) }))}
            className="justify-center max-w-[70vw] mx-auto" valueClassName="font-heading text-lg md:text-xl font-bold text-text-primary" />
          <div className="text-xs text-text-muted">{fmtDateWeek(round.date)}</div>
        </div>
        <button type="button" disabled={i >= rounds.length - 1} onClick={() => setSel(i + 1)} className="w-9 h-9 rounded-lg border border-border-strong flex items-center justify-center text-text-secondary hover:bg-surface-700 disabled:opacity-30" aria-label="Siguiente"><ChevronRight className="w-4 h-4" /></button>
      </div>
      <div className="rounded-3xl border border-border-default bg-surface-800 divide-y divide-border-default">
        {fs.map((f) => {
          const user = f.h === state.clubId || f.a === state.clubId
          return (
            <button key={f.id} type="button" onClick={() => f.r && setModal({ type: 'report', fixtureId: f.id })} className={cx('w-full px-4 py-3 text-left', user && 'bg-accent/[0.05]', f.r ? 'hover:bg-surface-700/40' : 'cursor-default')}>
              <ResultScore f={f} />
              {f.r && f.r.g?.length > 0 && (
                <div className="grid grid-cols-[1fr_auto_1fr] gap-2 mt-1 text-[10px] text-text-muted">
                  <div className="text-right leading-snug break-words">{f.r.g.filter((g) => g[0] === 0).map((g) => `${state.players[g[1]]?.name || ''} ${goalMinute(g)}`).join(', ')}</div>
                  <div className="min-w-12" />
                  <div className="leading-snug break-words">{f.r.g.filter((g) => g[0] === 1).map((g) => `${state.players[g[1]]?.name || ''} ${goalMinute(g)}`).join(', ')}</div>
                </div>
              )}
              <RedCardDetails f={f} players={state.players} scoreGap={12} />
            </button>
          )
        })}
      </div>
    </div>
  )
}

// ───────────── Goleadores ─────────────
function ScorerList({ compId, kind, title }) {
  const { state, openPlayer } = useGame()
  const list = compLeaders(state, compId, kind, 10)
  return (
    <Card title={title} flush>
      {list.length === 0 ? <Empty>{tr('Sin goles todavía.')}</Empty> : (
        <ol className="divide-y divide-border-default">
          {list.map((r, i) => (
            <li key={r.p.id}>
              <button type="button" onClick={() => openPlayer(r.p.id)} className={cx('w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-surface-700/40', r.p.club === state.clubId && 'bg-accent/[0.05]')}>
                <span className={cx('w-6 text-sm font-heading font-bold', i === 0 ? 'text-accent-gold' : 'text-text-muted')}>{i + 1}</span>
                <Crest id={r.p.club} className="w-6 h-6" />
                <Flag code={r.p.flag} title={r.p.nat} />
                <span className="flex-1 min-w-0"><span className="block text-sm font-semibold text-text-primary truncate">{r.p.name}</span><span className="block text-[11px] text-text-muted truncate">{state.clubs[r.p.club]?.name || 'Sin equipo'} · {r.pj} PJ{kind === 'goals' ? ` · ${r.a} asist.` : ` · ${r.g} gol${r.g === 1 ? '' : 'es'}`}</span></span>
                <span className="font-heading text-xl font-bold text-text-primary tabular-nums">{kind === 'goals' ? r.g : r.a}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </Card>
  )
}

function LeaderCard({ title, list, value, sub, unit }) {
  const { state, openPlayer } = useGame()
  return (
    <Card title={title} flush>
      {list.length === 0 ? <Empty>{tr('Sin datos todavía.')}</Empty> : (
        <ol className="divide-y divide-border-default">
          {list.map((p, i) => (
            <li key={p.id}>
              <button type="button" onClick={() => openPlayer(p.id)} className={cx('w-full flex items-center gap-3 px-4 py-2 text-left hover:bg-surface-700/40', p.club === state.clubId && 'bg-accent/[0.05]')}>
                <span className={cx('w-5 text-xs font-heading font-bold', i === 0 ? 'text-accent-gold' : 'text-text-muted')}>{i + 1}</span>
                <Crest id={p.club} className="w-5 h-5" />
                <Flag code={p.flag} />
                <span className="flex-1 min-w-0"><span className="block text-sm text-text-primary truncate">{p.name}</span>{sub && <span className="block text-[10px] text-text-muted">{sub(p)}</span>}</span>
                <span className="font-heading text-lg font-bold text-text-primary tabular-nums">{value(p)}<span className="text-[10px] text-text-muted ml-0.5">{unit}</span></span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </Card>
  )
}

function Stats({ compId }) {
  const { state } = useGame()
  const own = compId === userLeague(state)
  return (
    <div className="space-y-5">
      {!own && <p className="text-sm text-text-secondary">Las notas, porterías y tarjetas se registran con el motor de partido completo, que se usa en tu liga. Aquí tienes los datos de {compName(state, userLeague(state))}.</p>}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        <LeaderCard title={tr('Porteros menos goleados')} list={leaders(state, 'zamora', 10)} value={(p) => (p.stats.ga / p.stats.apps).toFixed(2).replace('.', ',')} sub={(p) => `${p.stats.ga} gol${p.stats.ga === 1 ? '' : 'es'} en ${p.stats.apps} PJ · ${p.stats.cs} ${p.stats.cs === 1 ? 'portería a cero' : 'porterías a cero'}`} />
        <LeaderCard title={tr('Mejor nota media')} list={leaders(state, 'rating', 10)} value={(p) => avgRating(p).toFixed(2).replace('.', ',')} sub={(p) => `${p.stats.rN} partidos · ${p.stats.motm} MVP`} />
        <LeaderCard title={tr('Tarjetas')} list={leaders(state, 'cards', 10)} value={(p) => `${p.stats.yel}·${p.stats.red}`} sub={() => tr('Amarillas · rojas')} />
      </div>
    </div>
  )
}

// ───────────── Todas las competiciones ─────────────
function World({ open }) {
  const { state } = useGame()
  const leaderOf = (id) => {
    const c = state.comps[id]
    if (!c) return null
    if (c.champion != null) return { id: c.champion, champ: true }
    if (c.groupChampions?.length) return { ids: c.groupChampions, champ: true }
    const rIdx = c.stages.findIndex((s) => s.type === 'rr')
    if (rIdx >= 0 && c.stages[rIdx].groups.length > 1 && groupRanked(LEAGUE_BY_ID[id])) {
      // ligas por grupos: un líder por grupo, no la general
      return { ids: c.stages[rIdx].groups.map((g, gi) => groupTable(state, c, rIdx, gi)[0]?.id).filter((x) => x != null), champ: false }
    }
    const t = finalTable(state, c)
    return t[0] ? { id: t[0].id, pts: t[0].pts, pj: t[0].pj } : null
  }
  const contStatus = (c) => {
    if (c.champion != null) return 'Campeón'
    const s = c.stages.find((x) => x.status === 'active')
    if (!s) return 'Por empezar'
    if (s.type === 'ko' || s.type === 'ladder') return s.rounds[s.cur]?.name || s.name
    return s.name
  }
  const card = (id, top, sub) => {
    const c = state.comps[id]
    return (
      <button key={id} type="button" onClick={() => open(id)} className="rounded-2xl border border-border-default bg-surface-800 p-4 text-left hover:border-border-strong" data-testid="comp-card">
        <div className="text-[11px] font-semibold text-accent-sky truncate">{top}</div>
        <div className="font-heading font-bold text-text-primary mt-1 leading-tight">{c.name}</div>
        <div className="text-xs text-text-muted mt-2 flex items-center gap-2">{c.champion != null && <Crest id={c.champion} className="w-5 h-5" />}<span className="truncate">{c.champion != null ? state.clubs[c.champion]?.name : sub || contStatus(c)}</span></div>
      </button>
    )
  }
  const nts = ntComps(state)
  const intl = INTL_ORDER.filter((id) => state.comps[id])
  const myCountry = state.clubs[state.clubId].country
  const myConf = COUNTRIES[myCountry]?.conf
  const ranks = coefRanking(state)
  const confOrder = [myConf, ...CONF_ORDER.filter((cf) => cf !== myConf)].filter((cf) => CONF_ORDER.includes(cf))
  const leaguesOf = (cf) => {
    const leagues = LEAGUES.filter((L) => COUNTRIES[L.country].conf === cf && state.comps[L.id])
    const codes = countryOrder([...new Set(leagues.map((L) => L.country))], myCountry, cf === 'UEFA' ? ranks : [], COUNTRIES)
    return codes.flatMap((code) => leagues.filter((L) => L.country === code).sort((a, b) => a.tier - b.tier))
  }
  return (
    <div className="space-y-6">
      {nts.length > 0 && (
        <section data-testid="mundo-selecciones">
          <h3 className="font-heading text-lg font-bold text-text-primary mb-3">{tr('Selecciones')}</h3>
          <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">{nts.map((id) => card(id, state.comps[id].conf === 'FIFA' ? 'FIFA' : CONFEDERATIONS[state.comps[id].conf] || state.comps[id].conf))}</div>
        </section>
      )}
      {intl.length > 0 && (
        <section data-testid="mundo-clubes">
          <h3 className="font-heading text-lg font-bold text-text-primary mb-3">{tr('Mundial de Clubes y supercopas internacionales')}</h3>
          <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">{intl.map((id) => card(id, state.comps[id].conf === 'FIFA' ? 'FIFA' : CONFEDERATIONS[state.comps[id].conf]))}</div>
        </section>
      )}
      <section>
        <h3 className="font-heading text-lg font-bold text-text-primary mb-3">{tr('Competiciones continentales')}</h3>
        <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
          {CONT_ORDER.filter((id) => state.comps[id]).map((id) => {
            const c = state.comps[id]
            return (
              <button key={id} type="button" onClick={() => open(id)} className="rounded-2xl border border-border-default bg-surface-800 p-4 text-left hover:border-border-strong">
                <div className="text-[11px] font-semibold text-accent-sky">{CONFEDERATIONS[c.conf]} · {c.abbr}</div>
                <div className="font-heading font-bold text-text-primary mt-1 leading-tight">{c.name}</div>
                <div className="text-xs text-text-muted mt-2 flex items-center gap-2">{c.champion != null && <Crest id={c.champion} className="w-5 h-5" />}{c.champion != null ? state.clubs[c.champion]?.name : contStatus(c)}</div>
              </button>
            )
          })}
        </div>
      </section>
      {confOrder.map((cf) => (
        <section key={cf}>
          <h3 className="font-heading text-lg font-bold text-text-primary mb-3">{CONFEDERATIONS[cf]}</h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {leaguesOf(cf).map((L) => {
              const ld = leaderOf(L.id)
              return (
                <button key={L.id} type="button" onClick={() => open(L.id)} className={cx('rounded-2xl border bg-surface-800 p-3.5 text-left hover:border-border-strong', L.id === userLeague(state) ? 'border-accent/60' : 'border-border-default')}>
                  <div className="flex items-center gap-2 text-[11px] text-text-muted"><Flag code={COUNTRIES[L.country].flag} />{COUNTRIES[L.country].name} · {L.tier}.ª</div>
                  <div className="font-heading font-bold text-[15px] text-text-primary mt-1 leading-tight truncate">{L.name}</div>
                  {ld?.ids ? (
                    <div className="mt-2 flex items-center gap-2 text-xs text-text-secondary">
                      <span className="flex items-center -space-x-1">{ld.ids.slice(0, 5).map((cid) => <Crest key={cid} id={cid} className="w-5 h-5" />)}</span>
                      {ld.ids.length > 5 && <span className="text-text-muted">+{ld.ids.length - 5}</span>}
                      <span className="flex-1" />
                      <span className="text-text-muted whitespace-nowrap">{ld.champ ? 'Campeones de grupo' : 'Líderes de grupo'}</span>
                    </div>
                  ) : ld && <div className="mt-2 flex items-center gap-2 text-xs text-text-secondary"><Crest id={ld.id} className="w-5 h-5" /><span className="truncate flex-1">{state.clubs[ld.id]?.name}</span><span className="text-text-muted whitespace-nowrap">{ld.champ ? 'Campeón' : `${ld.pts} pts`}</span></div>}
                </button>
              )
            })}
          </div>
          {Object.entries(COUNTRIES).some(([code, c]) => c.conf === cf && cupIdsOf(code).some((id) => state.comps[id])) && (
            <div className="mt-3 grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2" data-testid="mundo-copas">
              {Object.entries(COUNTRIES).filter(([code, c]) => c.conf === cf).sort((a, b) => a[1].name.localeCompare(b[1].name, 'es')).flatMap(([code, c]) => cupIdsOf(code).filter((id) => state.comps[id]).map((id) => {
                const x = state.comps[id]
                return (
                  <button key={id} type="button" onClick={() => open(id)} className="rounded-xl border border-border-default bg-surface-800/70 px-3 py-2 text-left hover:border-border-strong flex items-center gap-2 min-w-0">
                    <Flag code={c.flag} />
                    <span className="min-w-0 flex-1"><span className="block text-[12.5px] font-semibold text-text-primary truncate">{x.name}</span><span className="block text-[10.5px] text-text-muted truncate">{x.champion != null ? `Campeón: ${state.clubs[x.champion]?.name}` : contStatus(x)}</span></span>
                    {x.champion != null && <Crest id={x.champion} className="w-5 h-5" />}
                  </button>
                )
              }))}
            </div>
          )}
        </section>
      ))}
    </div>
  )
}

// ───────────── Coeficientes UEFA ─────────────
// Coeficientes: el total de cada país y, al lado, los puestos que ha subido o bajado (+1, +2, -2…)
function Coefficients() {
  const { state } = useGame()
  const rows = coefRanking(state)
  const my = state.clubs[state.clubId].country
  return (
    <div className="space-y-3">
      <p className="px-1 text-[12px] text-text-muted leading-relaxed">{tr('Puntos de las cinco últimas temporadas. Al lado, los puestos que ha subido (+1, +2…) o bajado (-1, -2…) desde que empezó la temporada.')}</p>
      <div className="rounded-3xl border border-border-default bg-surface-800 overflow-hidden">
        <table className="w-full" data-testid="coeficientes">
          <thead className="border-b border-border-default">
            <tr className="text-[11px] font-semibold text-text-muted">
              <th className="pl-4 pr-2 py-2.5 text-left w-10">#</th>
              <th className="px-2 py-2.5 text-left">{tr('País')}</th>
              <th className="px-2 py-2.5 text-right">Total</th>
              <th className="pl-1 pr-4 py-2.5 w-12"><span className="sr-only">{tr('Puestos')}</span></th>
            </tr>
          </thead>
          <tbody>
            {!rows.length && <p className="px-4 py-4 text-sm text-text-muted">{tr('No hay campeones disponibles en este periodo.')}</p>}
      {rows.map((r) => {
              const c = COUNTRIES[r.code]
              return (
                <tr key={r.code} className={cx('border-t border-border-default', r.code === my && 'bg-accent/[0.07]')} data-testid="coef-fila">
                  <td className="pl-4 pr-2 py-2 text-sm font-heading font-bold text-text-muted tabular-nums">{r.rank}</td>
                  <td className="px-2 py-2"><span className="flex items-center gap-2 min-w-0 text-sm text-text-primary"><Flag code={c?.flag} className="w-5 h-3.5 shrink-0" /><span className="truncate">{c?.name || r.code}</span></span></td>
                  <td className="px-2 py-2 text-right text-sm tabular-nums font-heading font-bold text-text-primary">{r.total.toFixed(3).replace('.', ',')}</td>
                  <td className="pl-1 pr-4 py-2 text-right text-xs font-bold tabular-nums" data-testid="coef-cambio">
                    {r.move > 0 ? <span className="text-accent-green">+{r.move}</span> : r.move < 0 ? <span className="text-accent-red">-{-r.move}</span> : null}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// Historial móvil: diez temporadas, sin inventar campeones cuando falta el dato o no se celebró una edición.
function ChampionsHistory({ compId }) {
  const { state, setModal } = useGame()
  const rows = useMemo(() => competitionHistory(state, compId), [state, compId])
  const isNationalFinal = ['WC', 'EURO', 'CA', 'AFCON', 'ASIAN', 'GOLD', 'UNL'].includes(compId)
  return (
    <section className="rounded-3xl border border-border-default bg-surface-800 overflow-hidden" data-testid="historial-campeones">
      <div className="px-4 py-4 border-b border-border-default">
        <h2 className="font-heading font-bold text-lg text-text-primary">{tr('Últimos campeones')}</h2>
        <p className="text-xs text-text-muted mt-1">{isNationalFinal ? 'Ediciones con campeón conocido en los últimos 10 años naturales.' : 'Las últimas 10 temporadas finalizadas. El historial se actualiza con tu partida.'}</p>
      </div>
      {!rows.length && <p className="px-4 py-4 text-sm text-text-muted">{tr('No hay campeones disponibles en este periodo.')}</p>}
      {rows.map((r) => <div key={r.year} className="flex items-start gap-3 px-4 py-3 border-b border-border-default last:border-b-0" data-testid="campeon-temporada">
        <span className="w-20 shrink-0 text-sm font-semibold text-text-secondary tabular-nums">{r.season}</span>
        <div className="min-w-0 flex-1">
          {r.ids.length ? r.ids.map((id) => <div key={id} className="flex items-center gap-2 py-0.5 min-w-0">
            <Crest id={id} className="w-6 h-6" />
            {state.clubs[id] ? <button type="button" onClick={() => setModal({ type: 'club', clubId: id })} className="text-left text-sm font-semibold text-text-primary break-words">{state.clubs[id].name}</button>
              : <span className="text-sm text-text-muted">{tr('Equipo no disponible')}</span>}
          </div>) : <span className="text-sm text-text-muted">{tr('Sin datos o sin edición')}</span>}
          {r.source && <span className="block text-[10px] text-text-faint mt-0.5">{r.source === 'real' ? 'Historial real' : 'En tu partida'}</span>}
        </div>
      </div>)}
      <p className="px-4 py-3 text-xs text-text-muted">{isNationalFinal ? 'Solo se muestran ediciones con campeón conocido; no se inventan los datos que falten.' : 'Cuando una competición no se celebró o faltan datos, aparece sin campeón. En ligas con varios campeones se muestran todos los disponibles.'}</p>
    </section>
  )
}

export default function Competition({ tab }) {
  const { state, navigate, route } = useGame()
  const compId = route.params?.c && state.comps[route.params.c] && state.comps[route.params.c].kind !== 'friendly' ? route.params.c : userLeague(state)
  const comp = state.comps[compId]
  const go = (t, c = compId) => navigate('competiciones/' + t, c && c !== userLeague(state) ? { c } : undefined)
  const L = LEAGUE_BY_ID[compId]
  const worldTabs = tab === 'mundo' || tab === 'coeficientes'
  return (
    <div className="max-w-7xl mx-auto px-4 pb-8">
      <PageTitle sub={worldTabs ? `${tr('Temporada')} ${seasonLabel(state.seasonYear)}` : `${L ? `${countryName(COUNTRIES[L.country])} · ${tierName(L.tier)}` : CONT[compId] ? CONFEDERATIONS[CONT[compId].conf] : comp?.country ? `${COUNTRIES[comp.country]?.name || ''} · ${comp.kind === 'cup' ? 'Copa' : 'Supercopa'}` : comp?.conf === 'FIFA' ? 'FIFA' : comp?.conf ? (comp.kind === 'nt' ? `Selecciones · ${CONFEDERATIONS[comp.conf] || comp.conf}` : CONFEDERATIONS[comp.conf]) : ''} · ${tr('Temporada')} ${seasonLabel(state.seasonYear)}`}
        right={!worldTabs && <CompPicker value={compId} onChange={(c) => go(tab === 'estadisticas' ? 'clasificacion' : tab, c)} />}>
        <span className="inline-flex items-center gap-3">
          {worldTabs || !comp
            ? <span className="w-10 h-10 rounded-2xl bg-accent/12 text-accent inline-flex items-center justify-center shrink-0"><TrophyIcon className="w-5 h-5" /></span>
            : <CompLogo comp={comp} className="w-11 h-11" title={comp.name} />}
          {tab === 'mundo' ? tr('Todas las competiciones') : tab === 'coeficientes' ? tr('Ranking de coeficientes UEFA') : comp?.name}
        </span>
      </PageTitle>
      <Tabs className="mb-5" value={tab} onChange={(t) => go(t)} tabs={[
        { id: 'clasificacion', label: comp?.kind === 'league' ? 'Clasificación' : 'Fases' }, { id: 'resultados', label: 'Jornadas' }, { id: 'goleadores', label: 'Goleadores' }, { id: 'campeones', label: 'Campeones' },
        ...(compId === userLeague(state) ? [{ id: 'estadisticas', label: 'Estadísticas' }] : []), { id: 'mundo', label: 'Mundo' }, { id: 'coeficientes', label: 'Coeficientes' },
      ].map(item => ({ ...item, label: tr(item.label) }))} />
      {tab === 'clasificacion' && comp && (comp.kind === 'league' ? <LeagueTables comp={comp} /> : <ContView comp={comp} />)}
      {tab === 'resultados' && comp && <Results key={compId} compId={compId} />}
      {tab === 'campeones' && comp && <ChampionsHistory compId={compId} />}
      {tab === 'goleadores' && comp && (
        <div className="grid lg:grid-cols-2 gap-5">
          <ScorerList compId={compId} kind="goals" title={`${tr('Máximos goleadores')} · ${comp.short || comp.name}`} />
          <ScorerList compId={compId} kind="assists" title={tr('Máximos asistentes')} />
        </div>
      )}
      {tab === 'estadisticas' && <Stats compId={compId} />}
      {tab === 'mundo' && <World open={(c) => go('clasificacion', c)} />}
      {tab === 'coeficientes' && <Coefficients />}
    </div>
  )
}

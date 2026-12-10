import { tr } from '../lib/interfaceTranslations'
import { RedCards, RedCardDetails, expulsions } from '../components/RedCards'
import { useMemo } from 'react'
import { useGame } from '../store'
import { Card, CardLink, Crest, Button, cx, Chip, PitchIcon, SearchIcon, Empty, ChevronRight, FormChips, PosBadge, RatingBadge } from '../components/ui'
import { CompBadge, StandingRow, StandingHead, FixtureLine, ZoneLegend, scoreNote } from '../components/widgets'
import { clubFixtures, teamStrength, objectiveInfo, roundLabel, compName, compLeaders, userLeague, leagueRow, squadOf } from '../game/career'
import { aggregateBefore } from '../game/world/comps'
import { fmtDateWeek, fmtDateShort, capitalize, fmtWeekday, money, goalMinute, daysBetween, injuryLeft, injuryReturn } from '../game/utils'

const KIND_STYLE = {
  board: { label: 'Directiva', color: '#a78bfa' }, medical: { label: 'Médico', color: '#f2554a' }, transfer: { label: 'Fichajes', color: '#4fb3ff' },
  offer: { label: 'Oferta', color: '#f5b83d' }, scout: { label: 'Ojeo', color: '#2fcf74' }, finance: { label: 'Finanzas', color: '#34d399' },
  match: { label: 'Competición', color: '#fb8c3c' }, contract: { label: 'Plantilla', color: '#38bdf8' },
}

export function InboxList({ limit = 8, onOpen }) {
  const { state, setModal } = useGame()
  const msgs = state.inbox.slice(0, limit)
  if (!msgs.length) return <Empty>No tienes mensajes.</Empty>
  return (
    <ul className="divide-y divide-border-default">
      {msgs.map((m) => {
        const k = KIND_STYLE[m.kind] || KIND_STYLE.board
        return (
          <li key={m.id}>
            <button type="button" onClick={() => { onOpen && onOpen(); setModal({ type: 'message', id: m.id }) }} className="w-full text-left px-5 py-3 hover:bg-surface-700/40 flex gap-3">
              <span className="mt-1 w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-[11px] font-bold" style={{ background: `color-mix(in oklab, ${k.color} 16%, transparent)`, color: k.color }}>{k.label.slice(0, 2)}</span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="text-[11px] font-bold" style={{ color: k.color }}>{k.label}</span>
                  <span className="text-[11px] text-text-faint">{fmtDateShort(m.date)}</span>
                  {!m.read && <span className="ml-auto w-2 h-2 rounded-full bg-accent shrink-0" title="Sin leer" />}
                </span>
                <span className={cx('block text-sm truncate mt-0.5', m.read ? 'text-text-body' : 'text-text-primary font-bold')}>{m.subject}</span>
                <span className="block text-xs text-text-muted truncate">{m.from}</span>
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

function HeroTeam({ clubId, row }) {
  const { state, setModal } = useGame()
  const c = state.clubs[clubId]
  const isUser = clubId === state.clubId
  const foreign = c.league !== state.clubs[state.clubId].league
  return (
    <button type="button" onClick={() => setModal({ type: 'club', clubId })} className="flex flex-col items-center gap-2 min-w-0 group">
      <Crest id={clubId} className="w-16 h-16 md:w-24 md:h-24 group-hover:scale-105 transition-transform drop-shadow-[0_10px_18px_rgba(0,0,0,0.35)]" />
      <span className="font-heading text-[17px] md:text-2xl font-bold tracking-tight text-text-primary text-center leading-tight">{c.name}</span>
      <span className="inline-flex items-center gap-2" data-testid="match-xi-rating"><span className="text-[11px] font-bold tracking-wide text-text-secondary">MEDIA XI</span><RatingBadge value={Math.round(teamStrength(state, clubId))} size="sm" /></span>
      {(row?.pj > 0 || isUser) && <span className="text-xs text-text-secondary text-center">{row?.pj > 0 ? `${row.pos}.º${foreign ? ` en ${compName(state, c.league, true)}` : ''} · ${row.pts} pts` : ''}{isUser && <span className="ml-1.5 text-accent font-bold">{row?.pj > 0 ? '· ' : ''}Tu equipo</span>}</span>}
      {row && row.pj > 0 && <FormChips form={row.form} size="sm" />}
    </button>
  )
}

function HeroStat({ label, value, sub, children }) {
  return (
    <div className="px-5 py-4 min-w-0">
      <div className="text-[11px] font-medium text-text-muted">{label}</div>
      <div className="font-heading text-xl font-bold tracking-tight text-text-primary mt-0.5 truncate">{value}</div>
      {sub && <div className="text-[11px] text-text-muted truncate">{sub}</div>}
      {children}
    </div>
  )
}

function ClubStrip() {
  const { state, derived } = useGame()
  const c = state.clubs[state.clubId]
  const row = derived.table.find((r) => r.id === c.id) || { pos: 0, pts: 0, pj: 0 }
  const obj = objectiveInfo(state, c.id)
  return (
    <div className="relative grid grid-cols-2 md:grid-cols-3 border-t border-border-default bg-surface-900/25 divide-x divide-border-default [&>*:nth-child(3)]:col-span-2 md:[&>*:nth-child(3)]:col-span-1 [&>*:nth-child(3)]:border-l-0 [&>*:nth-child(3)]:border-t [&>*:nth-child(3)]:border-border-default md:[&>*:nth-child(3)]:border-l md:[&>*:nth-child(3)]:border-t-0">
      <HeroStat label={tr('Clasificación')} value={row.pj ? `${row.pos}.º` : '—'} sub={`${row.pts} puntos · ${row.pj} jugados`} />
      <HeroStat label={tr('Objetivo')} value={obj.short} sub={obj.label} />
      <HeroStat label={tr('Presupuesto de fichajes')} value={money(c.transferBudget)} sub={tr('Disponible para traspasos')} />
    </div>
  )
}

function MatchHero({ f }) {
  const { state, derived, navigate, setModal, continueGame } = useGame()
  const rowOf = (id) => {
    const lid = state.clubs[id].league
    if (lid === state.clubs[state.clubId].league) return derived.table.find((r) => r.id === id)
    return leagueRow(state, id)
  }
  const agg = f.leg === 2 ? aggregateBefore(state, f) : null
  const H = state.clubs[f.h], A = state.clubs[f.a]
  const today = state.date >= f.date
  const days = daysBetween(state.date, f.date)
  const userHome = f.h === state.clubId
  return (
    <section className="relative overflow-hidden rounded-[28px] border border-border-default bg-surface-800">
      <div className="absolute inset-0 pointer-events-none" style={{ background: `radial-gradient(70% 110% at 0% 0%, ${H.kit.primary}40, transparent 62%), radial-gradient(70% 110% at 100% 0%, ${A.kit.primary}40, transparent 62%)` }} />
      <svg className="absolute left-1/2 top-[42%] -translate-x-1/2 -translate-y-1/2 w-[340px] h-[340px] text-text-primary opacity-[0.045] pointer-events-none" viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth="0.8" aria-hidden="true"><circle cx="50" cy="50" r="30" /><path d="M50 0v100" /><circle cx="50" cy="50" r="1.5" fill="currentColor" /></svg>
      <div className="relative px-5 pt-5 md:px-8 md:pt-6 pb-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0"><CompBadge compId={f.comp} /><span className="text-xs font-bold text-text-primary truncate">{roundLabel(state, f)}</span></div>
          <div className="text-xs text-text-secondary">{capitalize(fmtWeekday(f.date, false))}, {fmtDateShort(f.date)} · {f.neutral ? 'Campo neutral' : H.stadium}</div>
        </div>
        <div className="mt-6 grid grid-cols-[1fr_auto_1fr] items-start gap-2 md:gap-8">
          <HeroTeam clubId={f.h} row={rowOf(f.h)} />
          <div className="flex flex-col items-center gap-3 pt-4 md:pt-7">
            <span className={cx('px-3 h-7 rounded-full text-xs font-bold inline-flex items-center whitespace-nowrap', today ? 'bg-accent text-on-accent' : 'bg-surface-700 text-text-secondary border border-border-default')}>{today ? tr('Hoy') : days === 1 ? tr('Mañana') : `En ${days} días`}</span>
            <span className="font-heading text-3xl md:text-5xl font-bold text-text-faint leading-none">vs</span>
            {agg && <span className="text-[11px] text-text-muted whitespace-nowrap">Ida: {state.clubs[f.a].short} {agg[1]}-{agg[0]} {state.clubs[f.h].short}</span>}
          </div>
          <HeroTeam clubId={f.a} row={rowOf(f.a)} />
        </div>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button variant="secondary" onClick={() => navigate('alineacion')}><PitchIcon className="w-4 h-4" />{tr('Alineación')}</Button>
          <Button variant="secondary" onClick={() => setModal({ type: 'club', clubId: userHome ? f.a : f.h })}><SearchIcon className="w-4 h-4" />{tr('Estudiar rival')}</Button>
          <Button onClick={continueGame} className="!pl-5 !pr-2">{today ? tr('Jugar partido') : tr('Continuar')}<span className="w-7 h-7 rounded-full bg-black/10 flex items-center justify-center"><ChevronRight className="w-4 h-4" /></span></Button>
        </div>
      </div>
      <ClubStrip />
    </section>
  )
}

function SeasonOverHero() {
  const { navigate, state } = useGame()
  return (
    <section className="relative overflow-hidden rounded-[28px] border border-border-default bg-surface-800">
      <div className="relative px-6 py-10 text-center">
        <div className="font-heading text-3xl font-bold tracking-tight text-text-primary">{tr('Temporada finalizada')}</div>
        <p className="text-sm text-text-muted mt-2">Consulta el resumen y prepara la próxima temporada.</p>
        <Button className="mt-5" variant="amber" onClick={() => navigate('temporada')}>{tr('Ver resumen')}</Button>
      </div>
      <ClubStrip />
    </section>
  )
}

// Sin partidos a la vista pero la temporada sigue (finales continentales, play-offs, sorteos…)
function WaitingHero() {
  const { state, continueGame, navigate, busy } = useGame()
  const live = state.compOrder.map((id) => state.comps[id]).filter((c) => c && !c.done && !(c.kind === 'po' && c.waiting))
  const mineConf = state.clubs[state.clubId].conf
  const shown = live.filter((c) => c.kind === 'cont' ? c.conf === mineConf : c.country === state.clubs[state.clubId].country).slice(0, 6)
  return (
    <section className="relative overflow-hidden rounded-[28px] border border-border-default bg-surface-800">
      <div className="relative px-6 py-9 text-center">
        <div className="font-heading text-3xl font-bold tracking-tight text-text-primary">Sin partidos a la vista</div>
        <p className="text-sm text-text-muted mt-2 max-w-xl mx-auto">Tu equipo no tiene partidos programados, pero la temporada sigue: quedan {live.length} competiciones en juego en todo el mundo. Si te clasificas para una nueva fase, el partido aparecerá aquí.</p>
        {shown.length > 0 && <div className="mt-4 flex flex-wrap justify-center gap-2">{shown.map((c) => <button key={c.id} type="button" onClick={() => navigate('competiciones/clasificacion', { c: c.id })}><CompBadge compId={c.id} /></button>)}</div>}
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button variant="secondary" onClick={() => navigate('competiciones/mundo')}>Ver todas las competiciones</Button>
          <Button disabled={!!busy} onClick={continueGame}>Continuar</Button>
        </div>
      </div>
      <ClubStrip />
    </section>
  )
}

function LastResultCard() {
  const { state, setModal } = useGame()
  const f = state.fixtures.find((x) => x.id === state.lastUserFixture)
  if (!f || !f.r) return null
  const home = f.h === state.clubId
  const gf = home ? f.r.hs : f.r.as, ga = home ? f.r.as : f.r.hs
  const pw = f.r.pens ? (home ? f.r.pens[0] > f.r.pens[1] : f.r.pens[1] > f.r.pens[0]) : null
  const res = gf > ga ? ['Victoria', 'green'] : gf < ga ? ['Derrota', 'red'] : pw === true ? ['Victoria (pen.)', 'green'] : pw === false ? ['Derrota (pen.)', 'red'] : ['Empate', 'gray']
  const scorers = (side) => f.r.g.filter((g) => g[0] === side).map((g) => `${state.players[g[1]]?.name || '—'} ${goalMinute(g)}${g[4] ? ' (p)' : ''}`)
  return (
    <Card title="Último resultado" action={<span className="flex items-center gap-3"><CardLink onClick={() => setModal({ type: 'report', fixtureId: f.id, tab: 'round' })}>Jornada</CardLink><CardLink onClick={() => setModal({ type: 'report', fixtureId: f.id })}>Ver crónica</CardLink></span>}>
      <div className="flex items-center gap-2">
        <Chip color={res[1]}>{res[0]}</Chip>
        <span className="text-[11px] text-text-muted truncate">{compName(state, f.comp, true)} · {roundLabel(state, f)} · {fmtDateWeek(f.date)}</span>
      </div>
      <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        <div className="flex flex-col items-center gap-1.5 min-w-0"><span className="inline-flex items-center gap-2"><Crest id={f.h} className="w-11 h-11" /><RedCards cards={expulsions(f, 0)} players={state.players} team={state.clubs[f.h]?.name} /></span><span className="text-xs font-semibold text-text-body truncate max-w-full">{state.clubs[f.h].name}</span></div>
        <div className="text-center"><div className="font-heading text-4xl font-bold tabular-nums text-text-primary tracking-tight">{f.r.hs}<span className="text-text-faint mx-1.5">–</span>{f.r.as}</div>{scoreNote(f) && <div className="text-[11px] text-text-muted">{scoreNote(f)}</div>}</div>
        <div className="flex flex-col items-center gap-1.5 min-w-0"><span className="inline-flex items-center gap-2"><Crest id={f.a} className="w-11 h-11" /><RedCards cards={expulsions(f, 1)} players={state.players} team={state.clubs[f.a]?.name} /></span><span className="text-xs font-semibold text-text-body truncate max-w-full">{state.clubs[f.a].name}</span></div>
      </div>
      {(f.r.g.length > 0) && (
        <div className="mt-3 grid grid-cols-2 gap-4 text-[11px] text-text-muted border-t border-border-default pt-3">
          <div className="space-y-0.5 text-center">{scorers(0).map((s, i) => <div key={i}>{s}</div>)}</div>
          <div className="space-y-0.5 text-center">{scorers(1).map((s, i) => <div key={i}>{s}</div>)}</div>
        </div>
      )}
      <RedCardDetails f={f} players={state.players} />
    </Card>
  )
}

function NewsFeed() {
  const { state, setModal } = useGame()
  const items = state.news.slice(0, 7)
  const tag = { transfer: ['Mercado', 'sky'], result: ['Resultados', 'green'], league: ['Competición', 'accent'], injury: ['Lesiones', 'orange'], board: ['Club', 'gold'], youth: ['Cantera', 'green'] }
  return (
    <Card title="Noticias" flush>
      {items.length === 0 ? <Empty>Sin noticias por ahora.</Empty> : (
        <ul className="divide-y divide-border-default">
          {items.map((n, i) => {
            const t = tag[n.kind] || tag.league
            const open = () => (n.fixture ? setModal({ type: 'report', fixtureId: n.fixture }) : n.pid ? setModal({ type: 'player', pid: n.pid }) : null)
            return (
              <li key={n.id} className={cx('px-5 py-4', i === 0 && 'bg-gradient-to-b from-surface-700/40 to-transparent')}>
                <div className="flex items-center gap-2">
                  <Chip color={t[1]}>{t[0]}</Chip>
                  <span className="text-[11px] text-text-faint">{fmtDateShort(n.date)}</span>
                  <span className="ml-auto flex -space-x-1.5">{(n.clubs || []).slice(0, 2).map((c) => <Crest key={c} id={c} className="w-6 h-6 rounded-full bg-surface-700 p-0.5 ring-2 ring-surface-800" />)}</span>
                </div>
                <button type="button" onClick={open} className={cx('block text-left font-heading font-bold text-text-primary mt-2 hover:text-accent leading-snug tracking-tight', i === 0 ? 'text-lg' : 'text-[15px]')}>{n.title}</button>
                <p className="text-[13px] text-text-muted mt-1 leading-relaxed">{n.body}</p>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}

// Enfermería: qué tiene cada lesionado y cuánto le queda para volver (y los sancionados)
function Infirmary() {
  const { state, openPlayer, navigate } = useGame()
  const out = squadOf(state, state.clubId).filter((p) => p.injury || p.susp > 0)
    .sort((a, b) => (a.injury ? 1 : 0) - (b.injury ? 1 : 0) || (a.injury?.days || 0) - (b.injury?.days || 0))
  if (!out.length) return null
  return (
    <Card title="Enfermería y bajas" flush action={<CardLink onClick={() => navigate('plantilla')}>Plantilla</CardLink>}>
      <div className="divide-y divide-border-default">
        {out.map((p) => (
          <button key={p.id} type="button" onClick={() => openPlayer(p.id)} className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-surface-700/40 transition-colors">
            <PosBadge pos={p.pos} size="sm" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-text-primary truncate">{p.name}</span>
              <span className="block text-[11px] text-text-muted truncate">{p.injury ? p.injury.name : 'Sancionado'}</span>
            </span>
            <span className="text-right shrink-0">
              <span className="block text-xs font-bold text-accent-red">{p.injury ? injuryLeft(p.injury) : p.susp === 1 ? 'Cumple 1 partido' : `Cumple ${p.susp} partidos`}</span>
              {p.injury && <span className="block text-[10px] text-text-muted">Alta prevista: {injuryReturn(p.injury, state.date)}</span>}
            </span>
          </button>
        ))}
      </div>
    </Card>
  )
}

function TopScorers() {
  const { state, navigate, openPlayer } = useGame()
  const list = compLeaders(state, userLeague(state), 'goals', 5)
  return (
    <Card title="Máximos goleadores" flush action={<CardLink onClick={() => navigate('competiciones/goleadores')}>Top 10</CardLink>}>
      {list.length === 0 ? <Empty>Todavía no hay goles.</Empty> : (
        <ol className="divide-y divide-border-default">
          {list.map((r, i) => (
            <li key={r.p.id}><button type="button" onClick={() => openPlayer(r.p.id)} className={cx('w-full flex items-center gap-3 px-4 py-2 text-left hover:bg-surface-700/40', r.p.club === state.clubId && 'bg-accent/[0.05]')}>
              <span className={cx('w-4 text-xs font-heading font-bold', i === 0 ? 'text-accent-gold' : 'text-text-muted')}>{i + 1}</span>
              <Crest id={r.p.club} className="w-5 h-5" />
              <span className="flex-1 min-w-0 text-sm text-text-primary truncate">{r.p.name}</span>
              <span className="font-heading font-bold text-text-primary tabular-nums">{r.g}</span>
            </button></li>
          ))}
        </ol>
      )}
    </Card>
  )
}

export default function Dashboard() {
  const { state, derived, navigate } = useGame()
  const next = derived.next
  const cur = derived.current
  const table = cur.rows
  const uRow = table.find((r) => r.id === state.clubId) || table[0]
  const compact = useMemo(() => {
    const idx = (uRow?.gpos || uRow?.pos || 1) - 1
    const start = Math.max(0, Math.min(idx - 2, table.length - 5))
    return { rows: table.slice(start, start + 5), showTop: start > 0 }
  }, [table, uRow])
  const upcoming = clubFixtures(state, state.clubId).filter((f) => !f.r).slice(next ? 1 : 0, (next ? 1 : 0) + 5)
  const unread = state.inbox.filter((m) => !m.read).length
  const club = state.clubs[state.clubId]
  const lc = state.comps[club.league]

  return (
    <div className="max-w-7xl mx-auto px-4 pb-8">
      <div className="mt-6 mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-xs font-semibold text-accent mb-1.5">{lc?.name} · Temporada {state.seasonYear}/{state.seasonYear + 1}</div>
          <h2 className="font-heading text-[28px] lg:text-[34px] font-bold tracking-tight text-text-primary leading-none">Inicio</h2>
          <p className="text-sm text-text-muted mt-2">{club.full}</p>
        </div>
      </div>
      {next ? <MatchHero f={next} /> : state.seasonOver ? <SeasonOverHero /> : <WaitingHero />}
      <div className="mt-5 grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        <div className="space-y-5">
          <LastResultCard />
          <Card title="Próximos partidos" flush action={<CardLink onClick={() => navigate('calendario')}>Calendario</CardLink>}>
            {upcoming.length ? <div className="divide-y divide-border-default">{upcoming.map((f) => <FixtureLine key={f.id} f={f} perspective={state.clubId} onClick={() => navigate('calendario')} />)}</div> : <Empty>No hay más partidos.</Empty>}
          </Card>
          <Infirmary />
        </div>
        <div className="space-y-5">
          <NewsFeed />
        </div>
        <div className="space-y-5">
          <Card title={<span className="flex items-center gap-2"><span className="font-heading text-[15px] font-semibold text-text-primary">Bandeja de entrada</span>{unread > 0 && <span className="px-2 h-5 inline-flex items-center rounded-full bg-accent text-on-accent text-[10px] font-bold">{unread} {unread === 1 ? 'nuevo' : 'nuevos'}</span>}</span>} flush>
            <InboxList limit={5} />
          </Card>
          <Card title={cur.title && cur.title !== 'Clasificación' ? `Clasificación · ${cur.title}` : 'Clasificación'} flush action={<CardLink onClick={() => navigate('competiciones/clasificacion')}>Completa</CardLink>}>
            <StandingHead />
            {compact.showTop && table[0] && <><StandingRow row={table[0]} zones={cur.zones} rows={table} isUser={table[0].id === state.clubId} onClick={() => navigate('competiciones/clasificacion')} /><div className="px-4 py-0.5 text-center text-text-faint text-[10px]">···</div></>}
            {compact.rows.map((r) => <StandingRow key={r.id} row={r} zones={cur.zones} rows={table} isUser={r.id === state.clubId} onClick={() => navigate('competiciones/clasificacion')} />)}
            {cur.zones?.length > 0 && <div className="px-5 py-3 border-t border-border-default"><ZoneLegend zones={cur.zones} /></div>}
          </Card>
          <TopScorers />
        </div>
      </div>
    </div>
  )
}

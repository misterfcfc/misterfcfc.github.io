import { useMemo, useState } from 'react'
import { useGame } from '../store'
import { PageTitle, Card, Crest, Button, cx, TrophyIcon, Flag, Modal, ModalHeader, Picker, SearchIcon } from '../components/ui'
import { StandingHead, StandingRow, ZoneLegend } from '../components/widgets'
import { leaders, avgRating, compLeaders, objectiveInfo, compName, LEAGUE_BY_ID, seasonLabel, isGroupLeague, chooseNextClub, canCoach, COUNTRIES, LEAGUES_BY_COUNTRY } from '../game/career'
import { SeasonAwards } from '../components/Awards'
import { ratingValue } from '../game/world/squads'
import { leagueZones, groupIndexOf } from '../game/world/season'
import { money } from '../game/utils'
import { leagueAmount } from '../game/prizes'

// Cambiar de club al acabar la temporada: además de las ofertas, cualquier club del juego (de cualquier país y categoría)
function AnyClubModal({ onClose, onPick, selected }) {
  const { state } = useGame()
  const me = state.clubs[state.clubId]
  const [q, setQ] = useState('')
  const [country, setCountry] = useState(me.country)
  const [league, setLeague] = useState('')
  const nextOf = (c) => { const m = (state.pendingMoves || []).find((x) => x.club === c.id); return m ? m.to : c.league }
  const countries = useMemo(() => [...new Set(Object.values(state.clubs).filter((c) => c.league && !c.nt && !c.guest).map((c) => c.country))]
    .filter((k) => COUNTRIES[k] && LEAGUES_BY_COUNTRY[k]?.length).sort((a, b) => COUNTRIES[a].name.localeCompare(COUNTRIES[b].name, 'es')), [state])
  const leagues = LEAGUES_BY_COUNTRY[country] || []
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const all = Object.values(state.clubs).filter((c) => canCoach(state, c.id))
    const l = needle ? all.filter((c) => c.name.toLowerCase().includes(needle)) : all.filter((c) => c.country === country && (!league || nextOf(c) === league))
    const tier = (c) => LEAGUE_BY_ID[nextOf(c)]?.tier || 9
    return l.map((c) => ({ c, r: ratingValue(state, c.id) })).sort((a, b) => tier(a.c) - tier(b.c) || b.r - a.r).slice(0, 400)
  }, [state, q, country, league]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Modal onClose={onClose} maxWidth="max-w-lg">
      <ModalHeader onClose={onClose} sub="Cualquier club del juego, de cualquier país y categoría">Elegir club</ModalHeader>
      <div className="p-4 space-y-3" data-testid="elegir-club">
        <div className="relative">
          <SearchIcon className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar club en todo el mundo…" aria-label="Buscar club" enterKeyHint="search"
            className="w-full rounded-xl bg-surface-900 border border-border-strong pl-9 pr-3 py-2.5 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-accent/40" />
        </div>
        {!q.trim() && (
          <div className="grid grid-cols-2 gap-2">
            <Picker label="País" title="País" value={country} onChange={(v) => { setCountry(v); setLeague('') }} className="rounded-lg bg-surface-900 border border-border-strong text-xs text-text-body px-2.5 py-2 min-w-0 w-full justify-between"
              options={countries.map((k) => ({ value: k, label: COUNTRIES[k].name, icon: <Flag code={COUNTRIES[k].flag} className="w-5 h-3.5" /> }))} />
            <Picker label="Categoría" title="Categoría" value={league} onChange={setLeague} className="rounded-lg bg-surface-900 border border-border-strong text-xs text-text-body px-2.5 py-2 min-w-0 w-full justify-between"
              options={[{ value: '', label: 'Todas las categorías' }, ...leagues.map((L) => ({ value: L.id, label: L.name }))]} />
          </div>
        )}
        <div className="text-[11px] text-text-muted">{list.length.toLocaleString('es-ES')} clubes{list.length >= 400 ? ' (los 400 primeros: busca por nombre o elige una categoría)' : ''} · categoría de la próxima temporada</div>
        <ul className="divide-y divide-border-default rounded-2xl border border-border-default overflow-hidden">
          {list.map(({ c, r }) => {
            const lg = LEAGUE_BY_ID[nextOf(c)]
            const mv = (state.pendingMoves || []).find((m) => m.club === c.id)
            const sel = selected === c.id
            return (
              <li key={c.id}>
                <button type="button" onClick={() => onPick(c.id)} data-testid="club-elegible" className={cx('w-full px-3 py-2.5 flex items-center gap-3 text-left', sel ? 'bg-accent/[0.08]' : 'hover:bg-surface-700/40 active:bg-surface-700/60')}>
                  <Crest id={c.id} className="w-8 h-8 shrink-0" />
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-semibold text-text-primary truncate">{c.name}</span>
                    <span className="flex items-center gap-1.5 text-[11px] text-text-muted min-w-0"><Flag code={COUNTRIES[c.country]?.flag} /><span className="truncate">{lg?.name}{mv ? (mv.kind === 'up' ? ' · asciende' : mv.kind === 'down' ? ' · desciende' : '') : ''} · nivel {Math.round(r)}</span></span>
                  </span>
                  <span className={cx('w-5 h-5 rounded-full border-2 shrink-0', sel ? 'border-accent bg-accent' : 'border-border-strong')} />
                </button>
              </li>
            )
          })}
          {!list.length && <li className="px-4 py-6 text-center text-sm text-text-muted">Ningún club con ese nombre.</li>}
        </ul>
      </div>
    </Modal>
  )
}

export default function Season() {
  const { state, derived, nextSeason, setModal, openPlayer, navigate, continueGame, busy, actSync } = useGame()
  const table = derived.table
  const c = state.clubs[state.clubId]
  const lid = c.league
  const lc = state.comps[lid]
  const gi = isGroupLeague(state, lid) ? groupIndexOf(state, state.comps[lid], c.id) : -1
  const zones = gi >= 0 ? leagueZones(state, lid, gi) : leagueZones(state, lid)
  const groupName = gi >= 0 ? state.comps[lid]?.stages.find((s) => s.type === 'rr')?.groups?.[gi]?.name : null
  const row = table.find((r) => r.id === c.id) || { pos: '—', pts: 0 }
  const last = state.seasonOver ? (state.history || [])[(state.history || []).length - 1] : null
  const topR = compLeaders(state, lid, 'goals', 1)[0]
  const asR = compLeaders(state, lid, 'assists', 1)[0]
  const zam = leaders(state, 'zamora', 1)[0]
  const best = leaders(state, 'rating', 1)[0]
  const obj = objectiveInfo(state, c.id)
  const season = seasonLabel(state.seasonYear)
  const champ = lc?.champion ?? table[0]?.id
  const champRow = table.find((r) => r.id === champ)
  const myConts = state.compOrder.filter((id) => ['cont', 'cup', 'super', 'intl'].includes(state.comps[id]?.kind) && state.fixtures.some((f) => f.comp === id && (f.h === c.id || f.a === c.id)))
  const reached = (id) => {
    const comp = state.comps[id]
    if (!comp) return '—'
    if (comp.champion === c.id) return 'Campeón'
    const fs = state.fixtures.filter((f) => f.comp === id && (f.h === c.id || f.a === c.id)).sort((a, b) => (a.date < b.date ? 1 : -1))
    const f = fs[0]
    if (!f) return '—'
    const s = comp.stages?.[f.stage]
    if (!s) return '—'
    return f.round != null ? s.rounds?.[f.round]?.name || s.name : s.name
  }
  const move = last?.move ? (last.move === 'up' ? 'Ascenso' : 'Descenso') : null
  const aw = state.seasonOver ? (state.awards || []).find((a) => a.season === season) : null
  const offers = state.seasonOver ? (state.jobOffers || []).filter((id) => state.clubs[id]) : []
  const next = state.nextClub && state.clubs[state.nextClub] ? state.clubs[state.nextClub] : null
  const pickClub = (id) => actSync((s) => chooseNextClub(s, id))
  const [anyOpen, setAnyOpen] = useState(false)
  // club elegido de la lista completa (no estaba entre las ofertas): se ve en la lista, marcado
  const chosenOther = next && !offers.includes(next.id) ? next : null

  return (
    <div className="max-w-6xl mx-auto px-4 pb-8">
      <PageTitle sub={state.seasonOver ? 'Temporada finalizada' : `En juego · ${lc?.name}`}>Temporada {season}</PageTitle>
      {!state.seasonOver && !derived.next && (
        <div className="mb-5 rounded-3xl border border-accent/30 bg-accent/[0.06] px-5 py-4 flex flex-wrap items-center gap-3">
          <p className="text-sm text-text-body flex-1 min-w-[220px]">Has terminado tus partidos, pero el resto de competiciones sigue en juego (finales, play-offs…). Al acabar todas se cerrará la temporada.</p>
          <Button disabled={!!busy} onClick={continueGame}>Simular hasta el final</Button>
        </div>
      )}
      {state.seasonOver && champ != null && (
        <div className="rounded-2xl border border-accent-gold/30 overflow-hidden mb-6" style={{ background: 'linear-gradient(135deg, rgba(245,158,11,0.12), rgba(15,23,42,0) 60%)' }}>
          <div className="p-6 flex flex-col md:flex-row items-center gap-6">
            <div className="relative"><Crest id={champ} className="w-28 h-28" /><TrophyIcon className="w-10 h-10 text-accent-gold absolute -bottom-2 -right-3" /></div>
            <div className="text-center md:text-left flex-1">
              <div className="text-xs text-accent-gold font-semibold">{groupName ? `Campeón del ${groupName} · ${lc?.name}` : `Campeón de ${lc?.name}`}</div>
              <div className="font-heading text-4xl font-extrabold text-text-primary">{state.clubs[champ]?.name}</div>
              {champRow && <div className="text-sm text-text-muted">{champRow.pts} puntos · {champRow.g} victorias · {champRow.gf} goles a favor</div>}
            </div>
            <div className="text-center rounded-xl bg-surface-800 border border-border-strong px-6 py-4">
              <div className="text-[11px] text-text-muted">Tu temporada</div>
              <div className="font-heading text-4xl font-bold text-text-primary">{row.pos}.º</div>
              <div className={cx('text-xs font-semibold', last?.met ? 'text-accent-green' : 'text-accent-red')}>{last?.met ? 'Objetivo cumplido' : 'Objetivo no cumplido'} · {last?.objLabel || obj.short}</div>
              {move && <div className={cx('text-xs font-bold mt-1', move === 'Ascenso' ? 'text-accent-green' : 'text-accent-red')}>{move} · {(state.pendingMoves || []).find((m) => m.club === c.id) ? LEAGUE_BY_ID[(state.pendingMoves || []).find((m) => m.club === c.id).to]?.name : ''}</div>}
            </div>
          </div>
          {last?.titles?.length > 0 && <div className="px-6 pb-2 text-sm text-accent-gold font-semibold text-center md:text-left">Títulos: {last.titles.join(' · ')}</div>}
          <div className="px-6 pb-6 flex flex-wrap gap-3 justify-center md:justify-end">
            <Button variant="secondary" onClick={() => navigate('competiciones/mundo')}>Ver campeones del mundo</Button>
            <Button size="lg" variant="amber" onClick={nextSeason} data-testid="comenzar-temporada">{next ? `Empezar en el ${next.name}` : `Comenzar temporada ${seasonLabel(state.seasonYear + 1)}`}</Button>
          </div>
        </div>
      )}
      {state.seasonOver && champ == null && (
        // (sin campeón de liga a la vista: el botón para seguir tiene que estar siempre)
        <div className="rounded-2xl border border-accent-gold/30 mb-6 p-6 flex flex-col sm:flex-row items-center gap-4">
          <div className="flex-1 text-center sm:text-left">
            <div className="font-heading text-2xl font-bold text-text-primary">Temporada {season} terminada</div>
            {row.pos !== '—' && <div className="text-sm text-text-muted">Tu equipo: {row.pos}.º</div>}
          </div>
          <Button size="lg" variant="amber" onClick={nextSeason} data-testid="comenzar-temporada">{next ? `Empezar en el ${next.name}` : `Comenzar temporada ${seasonLabel(state.seasonYear + 1)}`}</Button>
        </div>
      )}
      {state.seasonOver && last?.prizes && <PrizeMoney prizes={last.prizes} budget={c.transferBudget} />}
      {state.seasonOver && (
        <div data-testid="ofertas-trabajo" className="mb-6 rounded-3xl border border-border-default bg-surface-800 overflow-hidden">
          <div className="px-5 pt-4 pb-3 border-b border-border-default">
            <div className="font-heading text-base font-bold text-text-primary">¿Sigues en el {c.name} o cambias de club?</div>
            <div className="text-xs text-text-muted mt-0.5">{offers.length ? 'Estas son las ofertas que te han llegado para la próxima temporada. Elige una, quédate o elige cualquier otro club.' : 'Esta vez no te ha llegado ninguna oferta, pero puedes elegir cualquier club.'}</div>
          </div>
          <ul className="divide-y divide-border-default">
            <li>
              <button type="button" onClick={() => pickClub(null)} data-testid="seguir" className={cx('w-full px-5 py-3 flex items-center gap-3 text-left', !next ? 'bg-accent/[0.08]' : 'hover:bg-surface-700/40')}>
                <Crest id={c.id} className="w-9 h-9" />
                <span className="flex-1 min-w-0"><span className="block font-semibold text-text-primary truncate">Seguir en el {c.name}</span><span className="block text-[11px] text-text-muted truncate">{LEAGUE_BY_ID[(state.pendingMoves || []).find((m) => m.club === c.id)?.to || c.league]?.name}</span></span>
                <span className={cx('w-5 h-5 rounded-full border-2 shrink-0', !next ? 'border-accent bg-accent' : 'border-border-strong')} />
              </button>
            </li>
            {offers.map((id) => {
              const o = state.clubs[id]
              const mv = (state.pendingMoves || []).find((m) => m.club === id)
              const lg = LEAGUE_BY_ID[mv?.to || o.league]
              const sel = next?.id === id
              return (
                <li key={id}>
                  <button type="button" onClick={() => pickClub(id)} data-testid="oferta" className={cx('w-full px-5 py-3 flex items-center gap-3 text-left', sel ? 'bg-accent/[0.08]' : 'hover:bg-surface-700/40')}>
                    <Crest id={id} className="w-9 h-9" />
                    <span className="flex-1 min-w-0">
                      <span className="block font-semibold text-text-primary truncate">{o.name}</span>
                      <span className="flex items-center gap-1.5 text-[11px] text-text-muted min-w-0"><Flag code={COUNTRIES[o.country]?.flag} /><span className="truncate">{lg?.name}{mv ? (mv.kind === 'up' ? ' · recién ascendido' : ' · recién descendido') : ''} · nivel {Math.round(ratingValue(state, id))}</span></span>
                    </span>
                    <span className={cx('w-5 h-5 rounded-full border-2 shrink-0', sel ? 'border-accent bg-accent' : 'border-border-strong')} />
                  </button>
                </li>
              )
            })}
            {chosenOther && (
              <li>
                <button type="button" onClick={() => setAnyOpen(true)} data-testid="club-elegido" className="w-full px-5 py-3 flex items-center gap-3 text-left bg-accent/[0.08]">
                  <Crest id={chosenOther.id} className="w-9 h-9" />
                  <span className="flex-1 min-w-0">
                    <span className="block font-semibold text-text-primary truncate">{chosenOther.name}</span>
                    <span className="flex items-center gap-1.5 text-[11px] text-text-muted min-w-0"><Flag code={COUNTRIES[chosenOther.country]?.flag} /><span className="truncate">{LEAGUE_BY_ID[(state.pendingMoves || []).find((m) => m.club === chosenOther.id)?.to || chosenOther.league]?.name} · elegido por ti · nivel {Math.round(ratingValue(state, chosenOther.id))}</span></span>
                  </span>
                  <span className="w-5 h-5 rounded-full border-2 shrink-0 border-accent bg-accent" />
                </button>
              </li>
            )}
            <li>
              <button type="button" onClick={() => setAnyOpen(true)} data-testid="cualquier-club" className="w-full px-5 py-3 flex items-center gap-3 text-left hover:bg-surface-700/40">
                <span className="w-9 h-9 rounded-full border border-border-strong bg-surface-700 flex items-center justify-center shrink-0"><SearchIcon className="w-4 h-4 text-accent" /></span>
                <span className="flex-1 min-w-0"><span className="block font-semibold text-text-primary">Elegir otro club</span><span className="block text-[11px] text-text-muted">El que tú quieras: cualquier club de cualquier país y categoría</span></span>
                <span className="text-text-muted text-lg leading-none">›</span>
              </button>
            </li>
          </ul>
          {anyOpen && <AnyClubModal selected={next?.id} onClose={() => setAnyOpen(false)} onPick={(id) => { pickClub(id); setAnyOpen(false) }} />}
          {next && <div className="px-5 py-2.5 border-t border-border-default text-[12px] text-accent-gold">Al empezar la temporada {seasonLabel(state.seasonYear + 1)} dejarás el {c.name} y entrenarás al {next.name}.</div>}
        </div>
      )}
      {aw && (
        <div className="mb-6">
          <h3 className="font-heading text-lg font-bold text-text-primary mb-3">Premios individuales</h3>
          <SeasonAwards aw={aw} />
        </div>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4 self-start">
          {[['Máximo goleador', topR?.p, topR && [topR.g, 'goles']], ['Máximo asistente', asR?.p, asR && [asR.a, 'asistencias']], ['Portero menos goleado', zam, zam && [(zam.stats.ga / zam.stats.apps).toFixed(2).replace('.', ','), 'goles/partido']], ['Mejor jugador (nota)', best, best && [avgRating(best).toFixed(2).replace('.', ','), 'de media']]].map(([t, p, v]) => (
            <Card key={t} title={t}>
              {p ? (
                <button type="button" onClick={() => openPlayer(p.id)} className="flex items-center gap-3 text-left w-full">
                  <Crest id={p.club} className="w-10 h-10 shrink-0" />
                  <div className="min-w-0 flex-1"><div className="flex items-center gap-2 min-w-0"><Flag code={p.flag} /><span className="font-semibold text-text-primary truncate">{p.name}</span></div><div className="text-xs text-text-muted truncate">{state.clubs[p.club]?.name || 'Sin equipo'}</div></div>
                  <div className="shrink-0 text-right leading-tight"><div className="font-heading text-2xl font-bold text-accent-gold tabular-nums">{v[0]}</div><div className="text-[11px] text-text-muted">{v[1]}</div></div>
                </button>
              ) : <div className="text-sm text-text-muted">Aún sin datos.</div>}
            </Card>
          ))}
          <Card title="Tu balance" className="sm:col-span-2">
            <div className="grid grid-cols-3 gap-3 text-center">
              <div><div className="font-heading text-2xl font-bold text-accent-green">{state.record.w}</div><div className="text-[11px] text-text-muted">Victorias</div></div>
              <div><div className="font-heading text-2xl font-bold text-text-secondary">{state.record.d}</div><div className="text-[11px] text-text-muted">Empates</div></div>
              <div><div className="font-heading text-2xl font-bold text-accent-red">{state.record.l}</div><div className="text-[11px] text-text-muted">Derrotas</div></div>
            </div>
            {!state.seasonOver && typeof row.pos === 'number' && table.length > 1 && (
              <div className="mt-4 border-t border-border-default pt-3 text-[12px] text-text-muted" data-testid="premio-provisional">
                Si la liga acabara hoy ({row.pos}.º), cobrarías <b className="text-accent-green">{money(leagueAmount(lid, row.pos, table.length, row.pos === 1))}</b> de premio. Las copas también dan dinero según la ronda a la que llegues; todo se cobra al acabar la temporada.
              </div>
            )}
            {myConts.length > 0 && (
              <div className="mt-4 border-t border-border-default pt-3 space-y-1.5">
                {myConts.map((id) => <div key={id} className="flex items-center justify-between text-sm"><span className="text-text-body">{compName(state, id)}</span><span className="font-semibold text-text-primary">{reached(id)}</span></div>)}
              </div>
            )}
          </Card>
          {state.history.length > 0 && (
            <Card title="Historial de temporadas" className="sm:col-span-2" flush>
              <ul className="divide-y divide-border-default">
                {state.history.map((h) => (
                  <li key={h.season} className="px-4 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                    <span className="font-heading font-bold text-text-primary w-16">{h.season}</span>
                    <span className="text-text-body flex-1 min-w-0">{LEAGUE_BY_ID[h.league]?.short || ''} · {h.pos}.º · {h.pts} pts · <span className={h.met ? 'text-accent-green' : 'text-accent-red'}>{h.met ? 'objetivo cumplido' : 'objetivo no cumplido'}</span>{h.move ? <span className={h.move === 'up' ? 'text-accent-green' : 'text-accent-red'}> · {h.move === 'up' ? 'ascenso' : 'descenso'}</span> : null}{h.titles?.length ? <span className="text-accent-gold"> · {h.titles.join(', ')}</span> : null}</span>
                    <span className="flex items-center gap-1.5 text-xs text-text-muted">Campeón <Crest id={h.champion} className="w-5 h-5" /></span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
        <Card title={`Clasificación · ${lc?.short || ''}${groupName ? ` · ${groupName}` : ''}`} flush>
          <StandingHead />
          {table.map((r) => <StandingRow key={r.id} row={r} zones={zones} rows={table} isUser={r.id === state.clubId} onClick={() => setModal({ type: 'club', clubId: r.id })} />)}
          <div className="px-4 py-3 border-t border-border-default"><ZoneLegend zones={zones} /></div>
        </Card>
      </div>
    </div>
  )
}

// Dinero por premios de la temporada (liga, copas y competiciones continentales): ya está en el presupuesto de fichajes
function PrizeMoney({ prizes, budget }) {
  const lines = prizes.lines || []
  return (
    <div data-testid="premios-dinero" className="mb-6 rounded-3xl border border-accent/30 bg-surface-800 overflow-hidden">
      <div className="px-5 pt-4 pb-3 border-b border-border-default flex items-center gap-3">
        <div className="flex-1 min-w-0">
          <div className="font-heading text-base font-bold text-text-primary">Dinero por premios</div>
          <div className="text-xs text-text-muted mt-0.5">Ya está en tu presupuesto de fichajes: ahora tienes <b className="text-text-primary">{money(budget)}</b>.</div>
        </div>
        <div className="font-heading text-2xl font-extrabold text-accent tabular-nums" data-testid="premios-total">{money(prizes.total || 0, { plus: true })}</div>
      </div>
      {lines.length > 0 ? (
        <ul className="divide-y divide-border-default">
          {lines.map((l, i) => (
            <li key={i} className="px-5 py-2.5 flex items-center gap-3 text-sm">
              <span className="flex-1 min-w-0"><span className="block font-semibold text-text-primary truncate">{l.name}</span><span className="block text-[11px] text-text-muted truncate">{l.text}</span></span>
              <span className="font-semibold text-accent-green tabular-nums">{money(l.amount, { plus: true })}</span>
            </li>
          ))}
        </ul>
      ) : <div className="px-5 py-3 text-sm text-text-muted">Esta temporada no ha habido premios.</div>}
      <div className="px-5 py-2.5 border-t border-border-default text-[11px] text-text-muted">Cuanto más arriba terminas en la liga y más lejos llegas en las copas, más cobras. Cumplir el objetivo añade un bonus. Los premios dependen de la categoría y, en Europa, del coeficiente del país.</div>
    </div>
  )
}

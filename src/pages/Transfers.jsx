import { tr, countryName, currentLocale, playersButton, maxAgeLabel, playerAge } from '../lib/interfaceTranslations'
import { useDeferredValue, useMemo, useRef, useState } from 'react'
import { scrollToEl } from '../lib/scroll'
import { useGame } from '../store'
import { PageTitle, Tabs, Card, Crest, RatingBadge, PosBadge, Flag, cx, Button, StarIcon, Empty, Chip, SearchIcon, SummaryCard, Segmented, Picker, FreeAgentCrest, FREE_AGENTS } from '../components/ui'
import { transferWindowOpen, answerOffer, counterAsk, searchPlayers, countPlayers, userPrice, COUNTRIES, LEAGUES_BY_COUNTRY, LEAGUE_BY_ID } from '../game/career'
import { CONFEDERATIONS } from '../game/world/data'
import { GROUPS, POS_GROUP, POSITIONS } from '../game/constants'
import { money, fmtDateLong, fmtDateShort, windowAt, nextWindow, windowsOfYear, seasonOf } from '../game/utils'

function WindowBanner() {
  const { state } = useGame()
  const w = windowAt(state.date)
  const nw = nextWindow(state.date)
  return w ? (
    <div className="rounded-3xl border border-accent-green/30 bg-accent-green/5 px-5 py-3 text-sm text-text-body flex items-center gap-3"><span className="w-2 h-2 rounded-full bg-accent-green animate-pulse shrink-0" /><span><b className="text-accent-green">{w.label} abierto</b> hasta el {fmtDateLong(w.to)}.</span></div>
  ) : (
    <div className="rounded-3xl border border-border-default bg-surface-800 px-5 py-3 text-sm text-text-body flex items-center gap-3"><span className="w-2.5 h-2.5 rounded-full bg-text-faint shrink-0" /><span><b className="text-text-primary">{tr('Mercado cerrado.')}</b> {nw ? `Abre el ${fmtDateLong(nw.from)}.` : ''} Puedes negociar: los acuerdos se ejecutarán al abrir la ventana.</span></div>
  )
}

// Media por tramos: «50 a 59» enseña solo jugadores de 50 a 59 de media. Antes era «Media ≥ 50» y, como la lista va de
// mayor a menor media, se veía igual que sin filtro.
const OVR_BANDS = [
  { value: '', label: 'Cualquier media', lo: 0, hi: 99 },
  { value: '0-39', label: 'Media: menos de 40', lo: 0, hi: 39 },
  { value: '40-49', label: 'Media: 40 a 49', lo: 40, hi: 49 },
  { value: '50-59', label: 'Media: 50 a 59', lo: 50, hi: 59 },
  { value: '60-69', label: 'Media: 60 a 69', lo: 60, hi: 69 },
  { value: '70-79', label: 'Media: 70 a 79', lo: 70, hi: 79 },
  { value: '80-99', label: 'Media: 80 o más', lo: 80, hi: 99 },
]
const PRICES = [0, 50e3, 100e3, 250e3, 500e3, 1e6, 3e6, 5e6, 10e6, 20e6, 40e6, 60e6, 90e6]

function Market() {
  const { state, openPlayer, setModal, actSync } = useGame()
  const [q, setQ] = useState('')
  const [group, setGroup] = useState('')
  const [pos, setPos] = useState('')
  const [conf, setConf] = useState('')
  const [country, setCountry] = useState('')
  const [league, setLeague] = useState('')
  const [club, setClub] = useState(0) // -1 = «Agentes libres», como un equipo más
  const [age, setAge] = useState(99)
  const [maxPrice, setMaxPrice] = useState(0)
  const [band, setBand] = useState('')
  const ob = OVR_BANDS.find((b) => b.value === band) || OVR_BANDS[0]
  const free = club === -1
  const [sort, setSort] = useState('ovr')
  const [limit, setLimit] = useState(50)
  const countries = useMemo(() => {
    const set = new Set(Object.values(state.clubs).map((c) => c.country))
    return [...set].filter((code) => COUNTRIES[code] && (!conf || COUNTRIES[code].conf === conf)).sort((a, b) => COUNTRIES[a].name.localeCompare(COUNTRIES[b].name, 'es'))
  }, [state, conf])
  const leagues = country ? LEAGUES_BY_COUNTRY[country] || [] : []
  const clubs = useMemo(() => (league ? Object.values(state.clubs).filter((c) => c.league === league && c.id !== state.clubId).sort((a, b) => a.name.localeCompare(b.name, 'es')) : []), [state, league])
  // Los filtros se preparan arriba y se aplican con «Ver jugadores»: la lista no cambia
  // con cada filtro que tocas, solo al pulsar el botón (o al cambiar el orden o el atajo de agentes libres)
  const draft = { q, group, pos, conf: free ? '' : conf, country: free ? '' : country, league: free ? '' : league, club: free ? 0 : club, maxAge: age, maxPrice, minOvr: ob.lo, maxOvr: ob.hi, free }
  const draftKey = JSON.stringify(draft)
  const [applied, setApplied] = useState(draft)
  const appliedKey = JSON.stringify(applied)
  const dirty = draftKey !== appliedKey
  const listRef = useRef(null)
  const resRef = useRef(null)
  const panelRef = useRef(null)
  // Al pulsar «Ver jugadores» los filtros se recogen en una barra (con lo elegido) y se baja a la lista: así se ve
  // enseguida el resultado. «Cambiar filtros» los vuelve a abrir.
  const [open, setOpen] = useState(true)
  const showPlayers = (next = draft) => {
    setApplied(next)
    setLimit(50)
    setOpen(false)
    requestAnimationFrame(() => requestAnimationFrame(() => scrollToEl(resRef.current)))
  }
  const editFilters = () => { setOpen(true); requestAnimationFrame(() => requestAnimationFrame(() => scrollToEl(panelRef.current))) }
  const res = useMemo(() => searchPlayers(state, { ...applied, sort, limit }), [state, appliedKey, sort, limit]) // eslint-disable-line react-hooks/exhaustive-deps
  // cuántos jugadores saldrán con los filtros elegidos (en el botón «Ver jugadores»): se ve al momento que el filtro hace algo
  const countKey = useDeferredValue(draftKey)
  const draftCount = useMemo(() => countPlayers(state, JSON.parse(countKey)), [state, countKey])
  const appliedBand = OVR_BANDS.find((b) => b.value && b.lo === applied.minOvr && b.hi === applied.maxOvr)
  const chips = [
    applied.q && `«${applied.q}»`,
    applied.free && tr(FREE_AGENTS),
    applied.conf && tr(CONFEDERATIONS[applied.conf]),
    applied.country && countryName(COUNTRIES[applied.country]),
    applied.league && (LEAGUE_BY_ID[applied.league]?.name || applied.league),
    applied.club > 0 && state.clubs[applied.club]?.name,
    applied.group && tr(GROUPS.find((g) => g.id === applied.group)?.label),
    applied.pos,
    applied.maxAge < 99 && maxAgeLabel(applied.maxAge),
    applied.maxPrice > 0 && `${tr('Precio')} ≤ ${money(applied.maxPrice)}`,
    appliedBand && tr(appliedBand.label),
  ].filter(Boolean)
  const nFree = useMemo(() => Object.values(state.players).filter((p) => !p.club).length, [state])
  const list = res.list
  const follow = (pid) => actSync((s) => { s.shortlist = s.shortlist.includes(pid) ? s.shortlist.filter((x) => x !== pid) : [...s.shortlist, pid] })
  const reset = (fn) => (e) => { fn(e); setLimit(50) }
  const sel = 'rounded-lg bg-surface-800 border border-border-strong text-xs text-text-body px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-accent/40 min-w-0'
  const pk = 'rounded-lg bg-surface-800 border border-border-strong text-xs text-text-body px-2.5 py-2 min-w-0 w-full justify-between'
  const flagIcon = (code) => <Flag code={COUNTRIES[code]?.flag} className="w-5 h-3.5" />
  const pickReset = (fn) => (v) => { fn(v); setLimit(50) }
  const clubOptions = [{ value: 0, label: tr('Todos los clubes') }, { value: -1, label: tr(FREE_AGENTS), sub: `${nFree.toLocaleString(currentLocale())} ${tr('jugadores sin club')}`, icon: <FreeAgentCrest className="w-5 h-5" /> },
    ...clubs.map((c) => ({ value: c.id, label: c.name, icon: <Crest id={c.id} className="w-5 h-5" />, group: LEAGUE_BY_ID[league]?.name }))]
  return (
    <div className="space-y-4">
      {!open && (
        <div ref={resRef} className="rounded-3xl border border-accent/35 bg-surface-800 p-3 scroll-mt-20" data-testid="filtros-resumen">
          <div className="flex items-start gap-2">
            <SearchIcon className="w-4 h-4 mt-1 shrink-0 text-accent" />
            <div className="flex-1 min-w-0 flex flex-wrap gap-1.5">
              {chips.length ? chips.map((c) => <span key={c} className="inline-flex items-center h-7 px-2.5 rounded-full bg-accent/12 text-accent text-[12px] font-semibold">{c}</span>)
                : <span className="text-[13px] text-text-secondary py-1">{tr('Todos los jugadores, sin filtros')}</span>}
            </div>
            <Button size="sm" variant="secondary" onClick={editFilters} data-testid="cambiar-filtros">{tr('Cambiar filtros')}</Button>
          </div>
        </div>
      )}
      {open && <div ref={panelRef} className="rounded-3xl border border-border-default bg-surface-800 p-3 grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-2 items-center scroll-mt-20">
        <div className="relative col-span-2">
          <SearchIcon className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.currentTarget.blur(); showPlayers() } }} enterKeyHint="search" placeholder={tr('Buscar jugador o club…')} aria-label={tr('Buscar jugador o club')} className={cx(sel, 'w-full pl-8')} />
        </div>
        <Picker label={tr('Confederación')} title={tr('Confederación')} className={pk} disabled={free} value={conf} onChange={pickReset((v) => { setConf(v); setCountry(''); setLeague(''); setClub(0) })}
          options={[{ value: '', label: tr('Todo el mundo') }, ...Object.entries(CONFEDERATIONS).map(([k, v]) => ({ value: k, label: tr(v) }))]} />
        <Picker label={tr('País')} title={tr('País')} className={pk} disabled={free} value={country} onChange={pickReset((v) => { setCountry(v); setLeague(''); setClub(0) })}
          options={[{ value: '', label: tr('Todos los países') }, ...countries.map((code) => ({ value: code, label: countryName(COUNTRIES[code]), icon: flagIcon(code) }))]} />
        <Picker label={tr('Liga')} title={tr('Liga')} className={pk} disabled={free || !country || !leagues.length} value={league} onChange={pickReset((v) => { setLeague(v); setClub(0) })}
          options={[{ value: '', label: country && !leagues.length ? tr('Sin liga en el juego') : tr('Todas las ligas') }, ...leagues.map((L) => ({ value: L.id, label: L.name, icon: flagIcon(country) }))]} />
        <Picker label="Club" title="Club" className={pk} value={club} onChange={pickReset((v) => setClub(Number(v)))} options={clubOptions} />
        <Picker label={tr('Línea')} title={tr('Línea')} className={pk} value={group} onChange={pickReset((v) => { setGroup(v); setPos('') })}
          options={[{ value: '', label: tr('Todas las líneas') }, ...GROUPS.map((g) => ({ value: g.id, label: tr(g.label) }))]} />
        <Picker label={tr('Posición')} title={tr('Posición')} className={pk} value={pos} onChange={pickReset(setPos)}
          options={[{ value: '', label: tr('Todas las posiciones') }, ...POSITIONS.filter((p) => !group || POS_GROUP[p] === group).map((p) => ({ value: p, label: p, icon: <PosBadge pos={p} size="sm" /> }))]} />
        <Picker label={tr('Edad')} title={tr('Edad')} className={pk} value={age} onChange={pickReset((v) => setAge(Number(v)))}
          options={[99, 30, 27, 25, 23, 21, 19, 17].map((a) => ({ value: a, label: a === 99 ? tr('Cualquier edad') : maxAgeLabel(a) }))} />
        <Picker label={tr('Precio máximo')} title={tr('Precio máximo')} className={pk} value={maxPrice} onChange={pickReset((v) => setMaxPrice(Number(v)))}
          options={PRICES.map((v) => ({ value: v, label: v ? `${tr('Precio')} ≤ ${money(v)}` : tr('Cualquier precio') }))} />
        <Picker label={tr('Media')} title={tr('Media')} className={pk} value={band} onChange={pickReset(setBand)}
          options={OVR_BANDS.map((b) => ({ value: b.value, label: tr(b.label) }))} />
        {/* el número de jugadores alarga el botón: en los móviles más estrechos «Limpiar» pasa debajo (nada se sale) */}
        <div className="col-span-2 md:col-span-4 xl:col-span-6 flex flex-wrap items-center gap-2 pt-1">
          <Button className={cx('flex-1 max-w-full', dirty && 'animate-pulse')} onClick={() => showPlayers()} data-testid="ver-jugadores"><SearchIcon className="w-4 h-4" /><span data-testid="ver-jugadores-n">{playersButton(draftCount)}</span></Button>
          <Button variant="secondary" className="max-[359px]:flex-1" onClick={() => { setQ(''); setGroup(''); setPos(''); setConf(''); setCountry(''); setLeague(''); setClub(0); setAge(99); setMaxPrice(0); setBand('') }}>{tr('Limpiar')}</Button>
        </div>
      </div>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" onClick={() => { const v = free ? 0 : -1; setClub(v); showPlayers({ ...draft, club: v === -1 ? 0 : v, free: v === -1, conf: v === -1 ? '' : conf, country: v === -1 ? '' : country, league: v === -1 ? '' : league }) }} aria-pressed={free} data-testid="agentes-libres"
          className={cx('inline-flex items-center gap-2 h-9 pl-1.5 pr-3.5 rounded-full border text-xs font-semibold transition-colors', free ? 'bg-accent-green/15 border-accent-green/50 text-accent-green' : 'border-border-strong text-text-secondary hover:text-text-primary hover:bg-surface-700')}>
          <FreeAgentCrest className="w-6 h-6" />{tr(FREE_AGENTS)}<span className="tabular-nums text-text-muted font-medium">{nFree.toLocaleString(currentLocale())}</span>
        </button>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-text-muted"><b className="text-text-primary font-semibold whitespace-nowrap" data-testid="total-mercado">{res.total.toLocaleString(currentLocale())} {tr('jugadores')}</b><span className="whitespace-nowrap">· {tr('Ordenar por')}</span>
          <Picker label={tr('Ordenar')} title={tr('Ordenar por')} className={cx(pk, '!w-auto')} valueClassName="whitespace-nowrap" value={sort} onChange={pickReset(setSort)}
            options={[{ value: 'ovr', label: tr('Media (más alta)') }, { value: 'ovrAsc', label: tr('Media (más baja)') }, { value: 'pot', label: tr('Potencial') }, { value: 'value', label: tr('Valor') }, { value: 'age', label: tr('Edad') }, { value: 'name', label: tr('Nombre') }]} />
        </div>
      </div>
      {free && <div className="rounded-2xl border border-accent-green/30 bg-accent-green/5 px-4 py-2.5 text-xs text-text-body">{tr('Los agentes libres no tienen club con el que negociar, pero no salen gratis. Su precio (el de su valor de mercado) es la prima de fichaje, el sueldo y las comisiones, todo junto: lo pagas y el jugador es tuyo.')}</div>}
      <div ref={listRef} data-testid="lista-mercado" className="rounded-3xl border border-border-default bg-surface-800 overflow-x-auto scroll-mt-20">
        {dirty && <div className="px-4 py-2 border-b border-border-default text-[11px] text-accent-gold">{tr('Has cambiado los filtros: pulsa «Ver jugadores» para actualizar la lista.')}</div>}
        <table className="w-full">
          <thead className="border-b border-border-default"><tr className="text-[11px] font-semibold text-text-muted">
            {/* todo cabe en la pantalla del móvil: la edad va bajo el nombre y el precio encima del botón «Fichar» */}
            <th className="pl-4 max-[359px]:pl-3 pr-2 py-2.5 text-left w-12">Pos</th><th className="px-2 py-2.5 text-left">{tr('Jugador')}</th><th className="px-2 py-2.5 text-left hidden md:table-cell">Club</th>
            <th className="px-2 py-2.5 text-center hidden md:table-cell">{tr('Edad')}</th><th className="px-1.5 py-2.5 text-center max-[359px]:hidden">{tr('Media')}</th><th className="px-2 py-2.5 text-center hidden sm:table-cell">Pot.</th>
            <th className="px-2 py-2.5 pr-4 max-[359px]:pr-3 text-right">{tr('Precio')}</th>
          </tr></thead>
          <tbody>
            {list.map((p) => {
              const followed = state.shortlist.includes(p.id)
              const c = p.club ? state.clubs[p.club] : null
              return (
                <tr key={p.id} className="player-row border-t border-border-default">
                  <td className="pl-4 max-[359px]:pl-3 pr-2 max-[359px]:pr-1 py-2"><div className="flex flex-col items-center gap-1"><PosBadge pos={p.pos} /><span className="min-[360px]:hidden"><RatingBadge value={p.ovr} size="sm" /></span></div></td>
                  <td className="px-2 py-2"><button type="button" onClick={() => openPlayer(p.id)} className="flex items-center gap-2 text-left group"><Flag code={p.flag} title={p.nat} /><span className="min-w-0"><span className="block text-sm font-medium leading-tight text-text-primary group-hover:text-accent truncate">{p.name}</span><span className="md:hidden flex items-start gap-1 mt-0.5 text-[11px] leading-tight text-text-muted" data-testid="club-jugador">{c ? <><Crest id={c.id} className="w-3.5 h-3.5 shrink-0" /><span className="truncate">{c.name}</span></> : <><FreeAgentCrest className="w-3.5 h-3.5 shrink-0" /><span>{tr(FREE_AGENTS)}</span></>}</span><span className="md:hidden block mt-0.5 text-[11px] leading-tight text-text-muted">{playerAge(p.age)}</span></span></button></td>
                  <td className="px-2 py-2 hidden md:table-cell">{c ? <span className="flex items-center gap-2 min-w-0"><Crest id={c.id} className="w-5 h-5" /><span className="min-w-0"><span className="block text-xs text-text-body truncate max-w-[150px]">{c.name}</span><span className="block text-[10px] text-text-faint truncate max-w-[150px]">{LEAGUE_BY_ID[c.league]?.short || COUNTRIES[c.country]?.name}</span></span></span> : <span className="flex items-center gap-2 min-w-0"><FreeAgentCrest className="w-5 h-5" /><span className="text-xs text-accent-green font-semibold">{tr(FREE_AGENTS)}</span></span>}</td>
                  <td className="px-2 py-2 text-center text-sm text-text-body tabular-nums hidden md:table-cell">{p.age}</td>
                  <td className="px-1.5 py-2 text-center max-[359px]:hidden"><RatingBadge value={p.ovr} size="sm" /></td>
                  <td className="px-2 py-2 text-center text-xs font-semibold text-text-secondary hidden sm:table-cell">{p.scouted ? (p.pot[0] === p.pot[1] ? p.pot[1] : `${p.pot[0]}-${p.pot[1]}`) : '?'}</td>
                  <td className="px-2 py-2 pr-4 max-[359px]:pr-3">
                    <div className="flex flex-col items-end gap-1">
                      <span className="text-sm font-medium text-text-primary tabular-nums whitespace-nowrap">{money(userPrice(state, p.id))}</span>
                      <div className="flex items-center justify-end gap-1">
                        {/* en las pantallas más estrechas (menos de 360 px), «Seguir» está en la ficha del jugador y la media va bajo la posición */}
                        <button type="button" onClick={() => follow(p.id)} className={cx('w-8 h-8 rounded-md inline-flex items-center justify-center max-[359px]:hidden', followed ? 'text-accent-gold' : 'text-text-muted hover:text-text-primary')} title={tr(followed ? 'Dejar de seguir' : 'Seguir')} aria-label={tr(followed ? 'Dejar de seguir' : 'Seguir')}><StarIcon filled={followed} /></button>
                        <Button size="sm" variant="outline" className="max-[359px]:px-3" onClick={() => setModal({ type: 'negotiate', kind: p.club ? 'buy' : 'free', pid: p.id })}>{tr('Fichar')}</Button>
                      </div>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {list.length === 0 && <Empty>{free ? 'Ahora mismo no hay agentes libres que encajen. Aparecen al final de cada temporada (jugadores que se quedan sin equipo) o cuando un club se queda con la plantilla muy llena.' : tr('Ningún jugador coincide con los filtros.')}</Empty>}
        {res.total > list.length && <div className="p-3 text-center border-t border-border-default"><Button variant="secondary" size="sm" onClick={() => setLimit(limit + 50)}>{tr('Mostrar más')}</Button></div>}
      </div>
    </div>
  )
}

function Scouting() {
  const { state, openPlayer, setModal } = useGame()
  const short = state.shortlist.map((pid) => state.players[pid]).filter(Boolean)
  const active = state.scouting.filter((s) => !s.done)
  const done = state.scouting.filter((s) => s.done)
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
      <Card title={`Lista de seguimiento · ${short.length}`} className="lg:col-span-2" flush>
        {short.length === 0 ? <Empty>Marca jugadores con la estrella en el mercado para seguirlos aquí.</Empty> : (
          <ul className="divide-y divide-border-default">
            {short.map((p) => (
              <li key={p.id} className="flex items-center gap-3 px-4 py-2.5">
                <PosBadge pos={p.pos} />
                <button type="button" onClick={() => openPlayer(p.id)} className="flex items-center gap-2 flex-1 min-w-0 text-left"><Flag code={p.flag} /><span className="text-sm font-medium text-text-primary truncate">{p.name}</span><span className="text-xs text-text-muted">{playerAge(p.age)}</span></button>
                {p.club ? <Crest id={p.club} className="w-5 h-5" /> : <FreeAgentCrest className="w-5 h-5" />}
                <span className="text-sm tabular-nums text-text-body w-16 text-right">{money(userPrice(state, p.id))}</span>
                <RatingBadge value={p.ovr} size="sm" />
                <Button size="sm" variant="outline" onClick={() => setModal({ type: 'negotiate', kind: p.club ? 'buy' : 'free', pid: p.id })}>{tr('Fichar')}</Button>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <div className="space-y-5">
        <Card title="Ojeadores en activo" flush>
          {active.length === 0 ? <Empty>No hay informes en curso. Pulsa «Ojear» en la ficha de un jugador.</Empty> : (
            <ul className="divide-y divide-border-default">{active.map((s) => { const p = state.players[s.pid]; return p ? <li key={s.pid} className="px-4 py-2.5 flex items-center gap-2"><PosBadge pos={p.pos} size="sm" /><span className="text-sm text-text-body flex-1 truncate">{p.name}</span><span className="text-[11px] text-text-muted">listo el {fmtDateShort(s.until)}</span></li> : null })}</ul>
          )}
        </Card>
        <Card title="Informes recientes" flush>
          {done.length === 0 ? <Empty>Sin informes.</Empty> : (
            <ul className="divide-y divide-border-default">{done.map((s) => { const p = state.players[s.pid]; return p ? <li key={s.pid}><button type="button" onClick={() => openPlayer(p.id)} className="w-full px-4 py-2.5 flex items-center gap-2 hover:bg-surface-700/40 text-left"><PosBadge pos={p.pos} size="sm" /><span className="text-sm text-text-body flex-1 truncate">{p.name}</span><span className="text-xs text-text-secondary">Pot. {p.pot[0]}-{p.pot[1]}</span></button></li> : null })}</ul>
          )}
        </Card>
      </div>
    </div>
  )
}

function Offers() {
  const { state, actSync, toast, openPlayer } = useGame()
  const offers = state.offersIn
  const respond = (id, action) => { const r = actSync((s) => answerOffer(s, id, action)); toast(r.text, r.ok ? 'success' : 'info') }
  const statusChip = { pending: ['Pendiente', 'gold'], accepted: ['Aceptada', 'green'], rejected: ['Rechazada', 'gray'], expired: ['Expirada', 'gray'], withdrawn: ['Retirada', 'red'] }
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
      <Card title="Ofertas recibidas" className="lg:col-span-2" flush>
        {offers.length === 0 ? <Empty>No has recibido ofertas. Durante el mercado, algún club puede escribirte por tus jugadores; si quieres vender ya, pulsa «Vender» en la ficha del jugador.</Empty> : (
          <ul className="divide-y divide-border-default">
            {offers.map((o) => {
              const p = state.players[o.pid]
              if (!p) return null
              const [l, c] = statusChip[o.status] || ['—', 'gray']
              return (
                <li key={o.id} className="px-4 py-3 flex flex-wrap items-center gap-3">
                  <Crest id={o.club} className="w-8 h-8" />
                  <div className="flex-1 min-w-[180px]">
                    <div className="text-sm text-text-primary"><b>{state.clubs[o.club].name}</b> ofrece <b className="text-accent-green">{money(o.fee)}</b></div>
                    <button type="button" onClick={() => openPlayer(p.id)} className="text-xs text-text-muted hover:text-accent">por {p.name} · valor {money(p.value)} · {fmtDateShort(o.date)}</button>
                  </div>
                  <Chip color={c}>{l}</Chip>
                  {o.status === 'pending' && (
                    <div className="flex gap-1.5">
                      <Button size="sm" variant="green" disabled={!transferWindowOpen(state)} onClick={() => respond(o.id, 'accept')}>{tr('Aceptar')}</Button>
                      {!o.countered && counterAsk(state, o) > o.fee && <Button size="sm" variant="secondary" onClick={() => respond(o.id, 'counter')}>Pedir {money(counterAsk(state, o))}</Button>}
                      <Button size="sm" variant="ghost" onClick={() => respond(o.id, 'reject')}>{tr('Rechazar')}</Button>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </Card>
      <Card title="Acuerdos pendientes" flush>
        {state.pending.length === 0 ? <Empty>Sin acuerdos pendientes de ejecutar.</Empty> : (
          <ul className="divide-y divide-border-default">{state.pending.map((t) => { const p = state.players[t.pid]; return <li key={t.pid} className="px-4 py-2.5 text-sm flex items-center gap-2.5"><Crest id={t.sale ? t.to : t.from} className="w-7 h-7" /><div className="min-w-0"><div className="text-text-primary font-medium truncate">{p?.name}</div><div className="text-xs text-text-muted">{t.sale ? `Vendido al ${state.clubs[t.to]?.name || ''} · ${money(t.fee)} · se marcha al abrir el mercado` : `${money(t.fee)} · se incorpora al abrir el mercado`}</div></div></li> })}</ul>
        )}
      </Card>
    </div>
  )
}

// ───────────── Últimos traspasos: el mercado mundial, todos los fichajes club a club ─────────────
const normTxt = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
function lastWindowOf(date) {
  const y = Number(date.slice(0, 4))
  return windowAt(date) || [...windowsOfYear(y - 1), ...windowsOfYear(y)].filter((w) => w.to < date).pop()
}

function TransferRow({ t, me, onPlayer, onClub }) {
  const { state } = useGame()
  const p = state.players[t.pid]
  const pos = t.pos || p?.pos, age = t.age ?? p?.age, flag = t.flag || p?.flag
  const F = t.from ? state.clubs[t.from] : null, T = state.clubs[t.to]
  const mine = t.to === me || t.from === me
  const club = (c, id, side) => (c ? (
    <button type="button" onClick={() => onClub(id)} title={c.name} className="flex items-center gap-2 min-w-0 text-left hover:text-accent">
      <Crest id={id} className="w-6 h-6" />
      <span className="min-w-0"><span className="block text-xs text-text-body truncate">{c.name}</span><span className="block text-[10px] text-text-faint truncate">{LEAGUE_BY_ID[c.league]?.short || COUNTRIES[c.country]?.name || ''}</span></span>
    </button>
  ) : side === 'from' ? <span className="flex items-center gap-2 min-w-0"><FreeAgentCrest className="w-6 h-6" /><span className="text-xs font-semibold text-accent-green truncate">{tr(FREE_AGENTS)}</span></span> : <span className="text-xs text-text-faint">—</span>)
  return (
    <li className={cx('px-4 py-2.5 grid items-center gap-x-3 gap-y-1.5 grid-cols-[3rem_minmax(0,1fr)_auto] md:grid-cols-[3.25rem_minmax(0,1.25fr)_minmax(0,1fr)_1rem_minmax(0,1fr)_5.5rem]', mine && 'bg-accent/[0.06]')}>
      <span className="text-[11px] text-text-muted tabular-nums leading-tight">{fmtDateShort(t.date)}</span>
      <button type="button" onClick={() => onPlayer(t.pid)} className="flex items-center gap-2 min-w-0 text-left group">
        {pos && <PosBadge pos={pos} size="sm" />}
        <span className="min-w-0">
          <span className="block text-sm font-medium text-text-primary truncate group-hover:text-accent">{t.name}</span>
          <span className="flex items-center gap-1.5 text-[10px] text-text-muted">{flag && <Flag code={flag} className="w-3.5 h-2.5" />}{age != null && <span>{age} años</span>}{t.ovr != null && <span>· media {t.ovr}</span>}</span>
        </span>
      </button>
      <span className="text-sm font-heading font-bold tabular-nums text-right md:order-last whitespace-nowrap">{t.fee ? <span className="text-text-primary">{money(t.fee)}</span> : <span className="text-accent-green">{tr('Libre')}</span>}</span>
      <span className="col-span-3 md:col-span-1 flex items-center gap-2 min-w-0 md:contents">
        <span className="min-w-0 flex-1 md:flex-none">{club(F, t.from, 'from')}</span>
        <span className="text-text-faint text-xs text-center">→</span>
        <span className="min-w-0 flex-1 md:flex-none">{club(T, t.to, 'to')}</span>
      </span>
    </li>
  )
}

function History() {
  const { state, openPlayer, setModal } = useGame()
  const me = state.clubs[state.clubId]
  const [scope, setScope] = useState('world')
  const [conf, setConf] = useState('')
  const [country, setCountry] = useState('')
  const [league, setLeague] = useState('')
  const [club, setClub] = useState(0)
  const [period, setPeriod] = useState('season')
  const [sort, setSort] = useState('date')
  const [q, setQ] = useState('')
  const [limit, setLimit] = useState(60)
  const W = lastWindowOf(state.date)
  const season = seasonOf(state.date)
  const countries = useMemo(() => {
    const set = new Set(Object.values(state.clubs).filter((c) => c.league).map((c) => c.country))
    return [...set].filter((code) => COUNTRIES[code] && (!conf || COUNTRIES[code].conf === conf)).sort((a, b) => COUNTRIES[a].name.localeCompare(COUNTRIES[b].name, 'es'))
  }, [state, conf])
  const leagues = country ? LEAGUES_BY_COUNTRY[country] || [] : []
  // ¿El club entra en el ámbito elegido?
  const inScope = useMemo(() => {
    const C = state.clubs
    if (scope === 'league') return (id) => !!id && C[id]?.league === me.league
    if (scope === 'country') return (id) => !!id && C[id]?.country === me.country
    if (league) return (id) => !!id && C[id]?.league === league
    if (country) return (id) => !!id && C[id]?.country === country
    if (conf) return (id) => !!id && COUNTRIES[C[id]?.country]?.conf === conf
    return () => true
  }, [state, scope, league, country, conf, me])
  const base = useMemo(() => state.transfers.filter((t) => {
    if (period === 'window' && W && !(t.date >= W.from && t.date <= W.to)) return false
    if (period === 'season' && seasonOf(t.date) !== season) return false
    return inScope(t.from) || inScope(t.to)
  }), [state, period, W, season, inScope])
  const rows = useMemo(() => {
    const qq = normTxt(q.trim())
    const C = state.clubs
    let r = base.filter((t) => (!club || t.from === club || t.to === club) && (!qq || normTxt(t.name).includes(qq) || normTxt(C[t.from]?.name).includes(qq) || normTxt(C[t.to]?.name).includes(qq)))
    if (sort === 'fee') r = [...r].sort((a, b) => b.fee - a.fee || (a.date < b.date ? 1 : -1))
    return r
  }, [state, base, club, q, sort])
  const total = rows.reduce((a, t) => a + t.fee, 0)
  const top = rows.reduce((b, t) => (!b || t.fee > b.fee ? t : b), null)
  const frees = rows.filter((t) => !t.from).length
  // balance por club (altas, bajas, gasto e ingresos) en el ámbito elegido
  const balance = useMemo(() => {
    const m = new Map()
    const get = (id) => { let e = m.get(id); if (!e) { e = { id, inN: 0, outN: 0, spent: 0, got: 0 }; m.set(id, e) } return e }
    for (const t of base) {
      if (t.to && inScope(t.to) && state.clubs[t.to]) { const e = get(t.to); e.inN++; e.spent += t.fee }
      if (t.from && inScope(t.from) && state.clubs[t.from]) { const e = get(t.from); e.outN++; e.got += t.fee }
    }
    return [...m.values()].sort((a, b) => b.spent - a.spent || b.inN - a.inN || b.got - a.got)
  }, [state, base, inScope])
  const sel = 'rounded-lg bg-surface-800 border border-border-strong text-xs text-text-body px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-accent/40 min-w-0'
  const reset = (fn) => (e) => { fn(e); setLimit(60) }
  const scopeName = scope === 'league' ? (LEAGUE_BY_ID[me.league]?.name || 'tu liga') : scope === 'country' ? COUNTRIES[me.country]?.name : league ? LEAGUE_BY_ID[league]?.name : country ? COUNTRIES[country]?.name : conf ? CONFEDERATIONS[conf] : 'todo el mundo'
  const openClub = (id) => { setClub(id === club ? 0 : id); setLimit(60) }
  const periodLabel = period === 'window' ? (W ? `${W.label} ${W.year}` : 'Ventana') : period === 'season' ? `Temporada ${season}` : 'Toda la partida'
  return (
    <div className="space-y-4">
      <div className="rounded-3xl border border-border-default bg-surface-800 p-3 flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Segmented size="sm" value={scope} onChange={(v) => { setScope(v); setClub(0); setLimit(60) }} options={[{ id: 'league', label: 'Tu liga' }, { id: 'country', label: 'Tu país' }, { id: 'world', label: tr('Todo el mundo') }]} />
          <Segmented size="sm" value={period} onChange={(v) => { setPeriod(v); setLimit(60) }} options={[{ id: 'window', label: windowAt(state.date) ? 'Esta ventana' : 'Última ventana' }, { id: 'season', label: 'Temporada' }, { id: 'all', label: 'Todo' }]} />
          <Segmented size="sm" value={sort} onChange={(v) => { setSort(v); setLimit(60) }} options={[{ id: 'date', label: 'Recientes' }, { id: 'fee', label: 'Más caros' }]} />
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          <div className="relative col-span-2 md:col-span-1">
            <SearchIcon className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-text-muted" />
            <input value={q} onChange={reset((e) => setQ(e.target.value))} placeholder={tr('Buscar jugador o club…')} aria-label="Buscar traspaso" className={cx(sel, 'w-full pl-8')} />
          </div>
          {scope === 'world' && <>
            <Picker label={tr('Confederación')} title={tr('Confederación')} className={cx(sel, 'w-full justify-between')} value={conf} onChange={(v) => { setConf(v); setCountry(''); setLeague(''); setClub(0); setLimit(60) }}
              options={[{ value: '', label: 'Todas las confederaciones' }, ...Object.entries(CONFEDERATIONS).map(([k, v]) => ({ value: k, label: tr(v) }))]} />
            <Picker label={tr('País')} title={tr('País')} className={cx(sel, 'w-full justify-between')} value={country} onChange={(v) => { setCountry(v); setLeague(''); setClub(0); setLimit(60) }}
              options={[{ value: '', label: tr('Todos los países') }, ...countries.map((code) => ({ value: code, label: countryName(COUNTRIES[code]), icon: <Flag code={COUNTRIES[code].flag} className="w-5 h-3.5" /> }))]} />
            <Picker label={tr('Liga')} title={tr('Liga')} className={cx(sel, 'w-full justify-between')} disabled={!country || !leagues.length} value={league} onChange={(v) => { setLeague(v); setClub(0); setLimit(60) }}
              options={[{ value: '', label: tr('Todas las ligas') }, ...leagues.map((L) => ({ value: L.id, label: L.name }))]} />
          </>}
        </div>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <SummaryCard label="Operaciones" value={rows.length.toLocaleString(currentLocale())} sub={`${periodLabel} · ${scopeName}`} />
        <SummaryCard label="Dinero movido" value={money(total)} sub={rows.length ? `Media ${money(Math.round(total / Math.max(1, rows.length - frees)))} por traspaso` : '—'} />
        <SummaryCard label="Fichaje más caro" value={top && top.fee ? money(top.fee) : '—'} sub={top && top.fee ? `${top.name} → ${state.clubs[top.to]?.name || ''}` : 'Sin traspasos con precio'} accent="text-accent" />
        <SummaryCard label="Agentes libres" value={frees.toLocaleString(currentLocale())} sub="Fichados sin pagar traspaso" />
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_400px] gap-4 items-start">
        <Card flush title={club ? `Traspasos del ${state.clubs[club]?.name}` : sort === 'fee' ? 'Fichajes más caros' : 'Últimos traspasos'}
          action={club ? <span className="flex gap-2"><Button size="sm" variant="secondary" onClick={() => setModal({ type: 'club', clubId: club })}>Ficha del club</Button><Button size="sm" variant="secondary" onClick={() => setClub(0)}>Quitar filtro ✕</Button></span> : <span className="text-[11px] text-text-muted">{rows.length.toLocaleString(currentLocale())} operaciones</span>}>
          {rows.length === 0 ? (
            <Empty>{state.transfers.length === 0 ? (windowAt(state.date) ? 'El mercado acaba de abrir: los clubes cerrarán sus primeros fichajes en los próximos días.' : 'Todavía no se ha cerrado ningún traspaso en esta partida.') : 'No hay traspasos con estos filtros.'}</Empty>
          ) : (
            <>
              <div className="hidden md:grid grid-cols-[3.25rem_minmax(0,1.25fr)_minmax(0,1fr)_1rem_minmax(0,1fr)_5.5rem] gap-x-3 px-4 py-2 text-[10px] font-semibold uppercase tracking-wide text-text-faint border-b border-border-default">
                <span>{tr('Fecha')}</span><span>{tr('Jugador')}</span><span>{tr('Origen')}</span><span /><span>{tr('Destino')}</span><span className="text-right">{tr('Precio')}</span>
              </div>
              <ul className="divide-y divide-border-default">
                {rows.slice(0, limit).map((t, i) => <TransferRow key={`${t.pid}-${t.date}-${i}`} t={t} me={state.clubId} onPlayer={openPlayer} onClub={openClub} />)}
              </ul>
              {rows.length > limit && <div className="p-3 text-center"><Button variant="secondary" size="sm" onClick={() => setLimit(limit + 60)}>Ver más ({(rows.length - limit).toLocaleString(currentLocale())})</Button></div>}
            </>
          )}
        </Card>
        <Card flush title={`Balance por club · ${scopeName}`}>
          {balance.length === 0 ? <Empty>Sin movimientos todavía.</Empty> : (
            <>
              <div className="grid grid-cols-[minmax(0,1fr)_3.25rem_4.25rem_4.25rem] gap-x-2 px-4 py-2 text-[10px] font-semibold uppercase tracking-wide text-text-faint border-b border-border-default">
                <span>Club</span><span className="text-center" title="Altas · bajas">Alt · Baj</span><span className="text-right">{tr('Gasto')}</span><span className="text-right">{tr('Ingresos')}</span>
              </div>
              <ul className="divide-y divide-border-default">
                {balance.slice(0, 16).map((e) => {
                  const c = state.clubs[e.id]
                  return (
                    <li key={e.id}>
                      <button type="button" onClick={() => openClub(e.id)} className={cx('w-full grid grid-cols-[minmax(0,1fr)_3.25rem_4.25rem_4.25rem] gap-x-2 items-center px-4 py-2 text-left hover:bg-surface-700/40', club === e.id && 'bg-accent/[0.08]', e.id === state.clubId && 'text-accent')}>
                        <span className="flex items-center gap-2 min-w-0" title={c.name}><Crest id={e.id} className="w-5 h-5" /><span className="text-xs text-text-body truncate">{c.name}</span></span>
                        <span className="text-center text-xs tabular-nums"><span className="text-accent-green">{e.inN}</span><span className="text-text-faint"> · </span><span className="text-accent-red">{e.outN}</span></span>
                        <span className="text-right text-xs tabular-nums text-text-primary">{e.spent ? money(e.spent) : '—'}</span>
                        <span className="text-right text-xs tabular-nums text-text-secondary">{e.got ? money(e.got) : '—'}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
              <div className="px-4 py-2 text-[11px] text-text-muted border-t border-border-default">Pulsa un club para ver todas sus altas y bajas.</div>
            </>
          )}
        </Card>
      </div>
    </div>
  )
}

export default function Transfers({ tab }) {
  const { state, navigate } = useGame()
  const c = state.clubs[state.clubId]
  const pendingOffers = state.offersIn.filter((o) => o.status === 'pending').length
  return (
    <div className="max-w-7xl mx-auto px-4 pb-8">
      <PageTitle sub="Mercado mundial: cualquier jugador se puede fichar si pagas lo que pide su club">Fichajes</PageTitle>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
        <div className="md:col-span-1"><SummaryCard label="Presupuesto de fichajes" value={money(c.transferBudget)} accent={c.transferBudget >= 0 ? 'text-accent-green' : 'text-accent-red'} /></div>
        <div className="md:col-span-2 flex"><div className="flex-1"><WindowBanner /></div></div>
      </div>
      <Tabs className="mb-5" value={tab} onChange={(t) => navigate('fichajes/' + t)} tabs={[{ id: 'mercado', label: 'Mercado' }, { id: 'ojeo', label: 'Ojeo', count: state.shortlist.length || null }, { id: 'ofertas', label: 'Ofertas', count: pendingOffers || null }, { id: 'traspasos', label: 'Últimos traspasos' }]} />
      {tab === 'mercado' && <Market />}
      {tab === 'ojeo' && <Scouting />}
      {tab === 'ofertas' && <Offers />}
      {tab === 'traspasos' && <History />}
    </div>
  )
}

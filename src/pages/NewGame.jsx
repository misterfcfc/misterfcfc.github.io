import { tr, countryName, tierName } from '../lib/interfaceTranslations'
import { useMemo, useRef, useState } from 'react'
import { scrollToEl, afterPaint } from '../lib/scroll'
import { useGame } from '../store'
import { OBJECTIVES } from '../game/constants'
import { money, fmtInt } from '../game/utils'
import { COUNTRIES, LEAGUES, LEAGUES_BY_COUNTRY, CLUB_BASE, CONFEDERATIONS, basePlayersOf, PLAYER_COUNT } from '../game/world/data'
import { Crest, RatingBadge, PosBadge, Flag, cx, StarIcon, KitShirt, Segmented, ChevronRight, Picker } from '../components/ui'
import { SaveFilePicker } from '../modals/BackupModal'

const Step = ({ n, children, right, elRef }) => (
  <div ref={elRef} className="mt-10 mb-4 flex flex-wrap items-center justify-between gap-3">
    <div className="flex items-center gap-3">
      <span className="w-8 h-8 rounded-full bg-accent text-on-accent font-heading font-bold text-sm flex items-center justify-center">{n}</span>
      <h2 className="font-heading text-xl md:text-2xl font-bold tracking-tight text-text-primary">{children}</h2>
    </div>
    {right}
  </div>
)

const CLUB_LIST = Object.values(CLUB_BASE).filter((c) => c.league)
const PLAYABLE = Object.entries(COUNTRIES).filter(([code]) => LEAGUES_BY_COUNTRY[code]?.length)
const CONF_ORDER = ['UEFA', 'CONMEBOL', 'CONCACAF', 'AFC', 'CAF', 'OFC']
const tierLabel = tierName

export default function NewGame() {
  const { startCareer, busy, importCareer } = useGame()
  const [conf, setConf] = useState('UEFA')
  const [country, setCountry] = useState('ESP')
  const [league, setLeague] = useState('ESP1')
  const [clubId, setClubId] = useState(1084)
  const [name, setName] = useState('')
  const [sort, setSort] = useState('az')
  const [group, setGroup] = useState('')
  const clubsRef = useRef(null)
  const asideRef = useRef(null)

  const countries = useMemo(() => PLAYABLE.filter(([, c]) => c.conf === conf).sort((a, b) => a[1].name.localeCompare(b[1].name, 'es')), [conf])
  const leagues = LEAGUES_BY_COUNTRY[country] || []
  // ligas de muchos grupos (Tercera Federación, Serie D…): se elige el grupo para no listar cientos de clubes
  const groupNames = (LEAGUES.find((x) => x.id === league)?.stages?.[0]?.groups?.names) || null
  const clubs = useMemo(() => {
    const list = CLUB_LIST.filter((c) => c.league === league && (!group || !groupNames || c.group === group))
    if (sort === 'ovr') return list.sort((a, b) => b.strength - a.strength)
    return list.sort((a, b) => a.name.localeCompare(b.name, 'es'))
  }, [league, sort, group, groupNames])
  const club = CLUB_BASE[clubId] || clubs[0]
  const squad = useMemo(() => basePlayersOf(club.id).sort((a, b) => b.ovr - a.ovr), [club.id])
  const stars = squad.slice(0, 5)
  const L = LEAGUES.find((x) => x.id === club.league)

  const pickConf = (cf) => {
    setConf(cf)
    const first = PLAYABLE.filter(([, c]) => c.conf === cf).sort((a, b) => a[1].name.localeCompare(b[1].name, 'es'))[0]
    if (first) pickCountry(first[0])
  }
  const pickCountry = (code) => {
    setCountry(code)
    const lg = (LEAGUES_BY_COUNTRY[code] || [])[0]
    if (lg) pickLeague(lg.id)
  }
  const pickLeague = (lid) => {
    setLeague(lid)
    const gn = LEAGUES.find((x) => x.id === lid)?.stages?.[0]?.groups?.names
    const many = gn && gn.length > 2
    const g0 = many ? (CLUB_BASE[clubId]?.league === lid ? CLUB_BASE[clubId].group : gn[0]) : ''
    setGroup(g0 || '')
    const first = CLUB_LIST.filter((c) => c.league === lid && (!g0 || c.group === g0)).sort((a, b) => b.strength - a.strength)[0]
    if (first && CLUB_BASE[clubId]?.league !== lid) setClubId(first.id)
  }
  const pickGroup = (g) => {
    setGroup(g)
    const first = CLUB_LIST.filter((c) => c.league === league && (!g || c.group === g)).sort((a, b) => b.strength - a.strength)[0]
    if (first && g && CLUB_BASE[clubId]?.group !== g) setClubId(first.id)
  }

  const submit = (e) => {
    e?.preventDefault?.()
    if (busy) return
    startCareer({ clubId: club.id, managerName: name.trim() || 'Míster' })
  }

  return (
    <div className="max-w-7xl mx-auto px-4 lg:px-8 pb-32 lg:pb-12">
      <section className="relative mt-2 rounded-[28px] overflow-hidden border border-border-default bg-surface-800 px-6 max-[359px]:px-5 py-9 md:px-10 md:py-12">
        <svg className="absolute -right-24 -top-24 w-[520px] h-[520px] text-text-primary opacity-[0.05] pointer-events-none" viewBox="0 0 200 200" fill="none" stroke="currentColor" strokeWidth="1.2" aria-hidden="true">
          <circle cx="100" cy="100" r="40" /><circle cx="100" cy="100" r="2.5" fill="currentColor" /><path d="M0 100h200M30 0v200M170 0v200" /><rect x="60" y="0" width="80" height="34" /><rect x="60" y="166" width="80" height="34" />
        </svg>
        <div className="absolute -left-20 -bottom-28 w-[420px] h-[420px] rounded-full bg-accent opacity-[0.10] blur-3xl pointer-events-none" />
        <div className="relative grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[1fr_auto] gap-8 items-end">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-2 rounded-[14px] bg-accent/12 text-accent text-xs font-bold leading-tight px-3 py-1.5 min-h-7"><span className="w-1.5 h-1.5 rounded-full bg-accent shrink-0" />{tr('Modo Mundo · Temporada 2026/27 · desde el 20 de julio')}</span>
            <h1 className="font-heading text-[40px] max-[359px]:text-[34px] leading-[0.98] md:text-[64px] font-bold tracking-tight text-text-primary mt-5">{tr('El fútbol mundial,')}<br />{tr('en tu banquillo.')}</h1>
            <p className="text-text-secondary mt-4 max-w-xl text-[15px] leading-relaxed">{tr('Ligas de cinco continentes con su formato real: play-offs, descensos, Apertura y Clausura, Champions, Libertadores… y coeficientes que reparten las plazas europeas.')}</p>
            <SaveFilePicker onFile={(f) => importCareer(f)} className="mt-4 inline-flex items-center gap-1.5 text-left text-[13px] font-semibold text-accent underline underline-offset-4">{tr('¿Tienes una copia de tu partida? Cárgala aquí')}</SaveFilePicker>
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-3 lg:gap-9">
            {[[LEAGUES.length, tr('ligas')], [CLUB_LIST.length, tr('clubes')], [fmtInt(PLAYER_COUNT), tr('jugadores')]].map(([n, l]) => (
              <div key={l}><div className="font-heading text-[28px] max-[359px]:text-[26px] md:text-5xl font-bold tracking-tight text-text-primary tabular-nums">{n}</div><div className="text-xs text-text-muted mt-1">{l}</div></div>
            ))}
          </div>
        </div>
      </section>

      <Step n={1}>{tr('Elige país y liga')}</Step>
      <div className="flex flex-wrap gap-2 mb-3" role="tablist" aria-label="Confederación">
        {CONF_ORDER.map((cf) => (
          <button key={cf} type="button" role="tab" aria-selected={conf === cf} onClick={() => pickConf(cf)}
            className={cx('h-9 px-4 rounded-full text-[13px] font-semibold border transition-colors', conf === cf ? 'bg-accent text-on-accent border-accent' : 'bg-surface-800 border-border-default text-text-secondary hover:text-text-primary')}>
            {tr(CONFEDERATIONS[cf])} <span className="opacity-70 font-normal">· {cf}</span>
          </button>
        ))}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-[1fr_1.2fr] gap-3">
        <div className="rounded-3xl border border-border-default bg-surface-800 p-2 max-h-[340px] overflow-y-auto" aria-label="Países">
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-2 gap-1">
            {countries.map(([code, c]) => (
              <button key={code} type="button" onClick={() => pickCountry(code)} aria-pressed={country === code}
                className={cx('flex items-center gap-2 px-3 h-10 rounded-xl text-left text-[13px] font-semibold transition-colors', country === code ? 'bg-accent/12 text-text-primary ring-1 ring-inset ring-accent/60' : 'text-text-secondary hover:bg-surface-700/60 hover:text-text-primary')}>
                <Flag code={c.flag} className="w-5 h-3.5" /><span className="truncate flex-1">{countryName(c)}</span>
                <span className="text-[10px] text-text-faint">{LEAGUES_BY_COUNTRY[code].length}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 content-start" aria-label="Ligas">
          {leagues.map((lg) => {
            const n = CLUB_LIST.filter((c) => c.league === lg.id).length
            const on = league === lg.id
            return (
              <button key={lg.id} type="button" onClick={() => { pickLeague(lg.id); afterPaint(() => scrollToEl(clubsRef.current)) }} aria-pressed={on}
                className={cx('rounded-2xl border p-4 text-left transition-all', on ? 'border-accent bg-accent/[0.07] shadow-[0_0_0_1px_var(--accent)]' : 'border-border-default bg-surface-800 hover:border-border-strong')}>
                <div className="flex items-center gap-2"><Flag code={COUNTRIES[lg.country].flag} className="w-5 h-3.5" /><span className="text-[11px] font-semibold text-text-muted">{tierLabel(lg.tier)}</span></div>
                <div className="font-heading font-bold text-[16px] text-text-primary mt-1.5 leading-tight">{lg.name}</div>
                <div className="text-[11px] text-text-muted mt-1">{n} {tr('clubes')}{lg.stages?.[0]?.groups?.names ? ` · ${lg.stages[0].groups.names.length} ${tr('grupos')}` : lg.phases ? ` · ${lg.phases.map((p) => p.name).join(' y ')}` : lg.stages?.some((s) => s.type === 'split') ? ` · ${tr('con segunda fase')}` : lg.stages?.some((s) => s.type === 'ko') ? ` · ${tr('con play-offs')}` : ''}</div>
              </button>
            )
          })}
        </div>
      </div>

      <Step n={2} elRef={clubsRef} right={
        <div className="flex flex-wrap items-center justify-end gap-2">
          {groupNames && groupNames.length > 2 && (
            <div className="inline-flex items-center gap-2 rounded-full border border-border-strong bg-surface-800 pl-3 pr-2 h-9 max-w-full">
              <span className="text-[11px] font-semibold text-text-muted">{tr('Grupo')}</span>
              {/* un grupo cada vez: con «todos» eran cientos de clubes en una página (en Tercera Federación, 324) */}
              <Picker value={group} onChange={pickGroup} label="Elegir grupo" title="Grupo"
                options={groupNames.map((g) => ({ value: g, label: g }))}
                valueClassName="text-[13px] font-semibold leading-tight text-text-primary max-w-[46vw] sm:max-w-[220px]" />
            </div>
          )}
          <Segmented size="sm" value={sort} onChange={setSort} options={[{ id: 'az', label: 'A-Z' }, { id: 'ovr', label: tr('Por media') }]} />
        </div>
      }>{tr('Elige tu club')}</Step>
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-6">
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3 content-start" data-testid="lista-clubes">
          {clubs.map((c) => {
            const sel = c.id === club.id
            return (
              <button key={c.id} type="button" onClick={() => setClubId(c.id)} aria-pressed={sel}
                className={cx('group relative rounded-3xl border p-4 pt-5 flex flex-col items-center text-center transition-all', sel ? 'border-accent bg-accent/[0.07] shadow-[0_0_0_1px_var(--accent)]' : 'border-border-default bg-surface-800 hover:border-border-strong hover:-translate-y-0.5')}>
                <span className="absolute top-3 right-3"><RatingBadge value={Math.round(c.strength)} size="xs" /></span>
                {c.promoted && <span className="absolute top-3 left-3 text-[10px] font-bold text-accent-green bg-accent-green/12 rounded-full px-1.5 h-5 inline-flex items-center" title={tr('Recién ascendido')}>↑ {tr('Ascenso')}</span>}
                <Crest id={c.id} className="w-14 h-14 md:w-16 md:h-16 mt-3 drop-shadow-[0_6px_12px_rgba(0,0,0,0.3)] group-hover:scale-105 transition-transform" />
                <span className="mt-3 font-heading font-bold text-[15px] leading-tight text-text-primary line-clamp-2" title={c.name}>{c.name}</span>
                <span className="text-[11px] text-text-muted mt-1">{tr(OBJECTIVES[c.objective]?.short || '—')}</span>
              </button>
            )
          })}
        </div>

        <aside ref={asideRef} className="rounded-3xl border border-border-default bg-surface-800 overflow-hidden self-start lg:sticky lg:top-4 scroll-mt-4">
          <div className="relative px-5 pt-5 pb-5" style={{ background: `linear-gradient(135deg, ${club.kit.primary}55, ${club.kit.secondary}22 70%, transparent)` }}>
            <div className="flex items-center gap-4">
              <Crest id={club.id} className="w-[72px] h-[72px] drop-shadow-[0_8px_16px_rgba(0,0,0,0.35)]" />
              <div className="min-w-0 flex-1">
                <h3 className="font-heading text-2xl font-bold tracking-tight text-text-primary leading-tight">{club.name}</h3>
                <p className="text-xs text-text-secondary mt-0.5 flex items-center gap-1.5"><Flag code={COUNTRIES[club.country].flag} />{L?.name}</p>
                <div className="flex items-center gap-0.5 mt-1.5 text-accent-gold" title={`${tr('Reputación')} ${club.rep}/5`}>{[1, 2, 3, 4, 5].map((i) => <StarIcon key={i} filled={i <= club.rep} className="w-3.5 h-3.5" />)}</div>
              </div>
              <KitShirt kit={club.kit} number={stars[0]?.num || 10} size={58} className="hidden sm:inline-flex" />
            </div>
          </div>
          <dl className="px-5 py-2 divide-y divide-border-default">
            {[
              [tr('Media del once'), <RatingBadge key="r" value={Math.round(club.strength)} size="sm" />],
              [tr('Objetivo de la directiva'), tr(OBJECTIVES[club.objective]?.label || '—')],
              [tr('Presupuesto de fichajes'), money(club.budget)],
              [tr('Estadio'), `${club.stadium || '—'}${club.capacity ? ' · ' + fmtInt(club.capacity) : ''}`],
              [tr('Plantilla'), `${squad.length} ${tr('jugadores')}`],
            ].map(([k, v]) => (
              <div key={k} className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-xs text-text-muted">{k}</dt>
                <dd className="text-[13px] font-semibold text-text-primary text-right truncate">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="px-5 pt-3 pb-4 border-t border-border-default">
            <div className="text-xs font-semibold text-text-secondary mb-2">{tr('Jugadores clave')}</div>
            <ul className="space-y-2">
              {stars.map((p) => (
                <li key={p.id} className="flex items-center gap-2.5">
                  <PosBadge pos={p.pos} size="sm" />
                  <Flag code={p.flag} title={p.nat} />
                  <span className="text-sm font-medium text-text-body truncate flex-1">{p.name}</span>
                  <RatingBadge value={p.ovr} size="xs" />
                </li>
              ))}
            </ul>
          </div>
          <div className="px-5 py-5 border-t border-border-default space-y-3 bg-surface-700/30">
            <label className="block">
              <span className="text-xs font-semibold text-text-secondary">{tr('Tu nombre')}</span>
              <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') submit(e) }} maxLength={28} placeholder="Míster"
                className="mt-1.5 w-full rounded-full bg-surface-800 border border-border-strong px-4 h-11 text-sm text-text-primary placeholder:text-text-faint focus:outline-none focus:ring-2 focus:ring-accent/50" />
            </label>
            <button type="button" onClick={submit} disabled={!!busy} className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-accent hover:bg-accent-strong text-on-accent font-bold text-[15px] h-12 transition-colors disabled:opacity-60 shadow-[0_10px_30px_-12px_var(--accent)]">
              {busy && <span className="w-4 h-4 border-2 border-current/30 border-t-current rounded-full animate-spin" />}
              {tr('Iniciar partida')} <ChevronRight className="w-4 h-4" />
            </button>
            <p className="text-[11px] text-text-faint text-center">{tr('Crear el mundo tarda un par de segundos.')}</p>
          </div>
        </aside>
      </div>

      {/* móvil: el club elegido y «Iniciar partida» siempre a la vista (la ficha completa queda debajo de la lista) */}
      <div className="lg:hidden fixed z-40 inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+12px)] rounded-[22px] border border-border-strong bg-surface-800/95 glass shadow-[0_12px_40px_-12px_rgba(0,0,0,0.7)] p-2 pl-3 flex items-center gap-3" data-testid="barra-club">
        <button type="button" onClick={() => scrollToEl(asideRef.current)} className="flex items-center gap-2.5 min-w-0 flex-1 text-left" aria-label={`Ver la ficha de ${club.name}`}>
          <Crest id={club.id} className="w-9 h-9" />
          <span className="min-w-0">
            <span className="block text-[14px] font-bold text-text-primary truncate leading-tight">{club.name}</span>
            <span className="block text-[11px] text-text-muted truncate">{tr('Media')} {Math.round(club.strength)} · {tr(OBJECTIVES[club.objective]?.short || L?.short || '')} · <span className="text-accent">{tr('Ver ficha')}</span></span>
          </span>
        </button>
        <button type="button" onClick={submit} disabled={!!busy} className="shrink-0 inline-flex items-center gap-1.5 rounded-full bg-accent text-on-accent font-bold text-[14px] h-11 px-4 disabled:opacity-60" data-testid="barra-iniciar">
          {busy && <span className="w-4 h-4 border-2 border-current/30 border-t-current rounded-full animate-spin" />}
          {tr('Iniciar partida')} <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  )
}

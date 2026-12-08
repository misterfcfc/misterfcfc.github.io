import { RedCards, expulsions } from '../components/RedCards'
import { useGame } from '../store'
import { PageTitle, Crest, cx, Chip } from '../components/ui'
import { clubFixtures, compName, roundLabel } from '../game/career'
import { scoreNote } from '../components/widgets'
import { MONTHS } from '../game/constants'
import { parseISO, fmtWeekday, capitalize, windowsForSeason } from '../game/utils'
import { CompLogo } from '../components/CompLogo'

export default function Calendar() {
  const { state, setModal, derived } = useGame()
  const fx = clubFixtures(state, state.clubId)
  const next = derived.next
  const groups = []
  for (const f of fx) {
    const d = parseISO(f.date)
    const key = `${d.getUTCFullYear()}-${d.getUTCMonth()}`
    let g = groups.find((x) => x.key === key)
    if (!g) { g = { key, label: `${capitalize(MONTHS[d.getUTCMonth()])} ${d.getUTCFullYear()}`, items: [] }; groups.push(g) }
    g.items.push(f)
  }
  // récord y goles: solo partidos oficiales (los amistosos de pretemporada no cuentan)
  const rec = fx.filter((f) => f.r && state.comps[f.comp]?.kind !== 'friendly').reduce((a, f) => {
    const home = f.h === state.clubId
    const gf = home ? f.r.hs : f.r.as, ga = home ? f.r.as : f.r.hs
    a[gf > ga ? 'w' : gf === ga ? 'd' : 'l']++
    a.gf += gf; a.ga += ga
    return a
  }, { w: 0, d: 0, l: 0, gf: 0, ga: 0 })

  return (
    <div className="max-w-5xl mx-auto px-4 pb-8">
      <PageTitle sub={`${fx.filter((f) => f.r).length} de ${fx.length} partidos programados disputados · ${rec.w}V ${rec.d}E ${rec.l}D · ${rec.gf}-${rec.ga} en goles`}>Calendario</PageTitle>
      <div className="flex flex-wrap gap-2 mb-5">
        {windowsForSeason(state.seasonYear).map((w) => (
          <Chip key={w.from} color={state.date >= w.from && state.date <= w.to ? 'green' : state.date > w.to ? 'gray' : 'blue'}>{w.label} {w.year}: {parseISO(w.from).getUTCDate()} {MONTHS[parseISO(w.from).getUTCMonth()].slice(0, 3)} – {parseISO(w.to).getUTCDate()} {MONTHS[parseISO(w.to).getUTCMonth()].slice(0, 3)}{state.date >= w.from && state.date <= w.to ? ' · abierto' : state.date > w.to ? ' · cerrado' : ''}</Chip>
        ))}
      </div>
      <div className="space-y-6">
        {groups.map((g) => (
          <section key={g.key}>
            <h3 className="font-heading text-sm font-semibold text-text-secondary mb-2">{g.label}</h3>
            <div className="rounded-3xl border border-border-default bg-surface-800 divide-y divide-border-default overflow-hidden">
              {g.items.map((f) => {
                const home = f.h === state.clubId
                const opp = home ? f.a : f.h
                const d = parseISO(f.date)
                let res = null, gf, ga
                if (f.r) { gf = home ? f.r.hs : f.r.as; ga = home ? f.r.as : f.r.hs; res = gf > ga ? 'V' : gf === ga ? (f.r.pens ? (f.r.pens[home ? 0 : 1] > f.r.pens[home ? 1 : 0] ? 'V' : 'D') : 'E') : 'D' }
                const cont = state.comps[f.comp]?.kind !== 'league'
                const isNext = next && next.id === f.id
                return (
                  <button key={f.id} type="button" onClick={() => f.r ? setModal({ type: 'report', fixtureId: f.id }) : setModal({ type: 'club', clubId: opp })}
                    className={cx('w-full flex items-center gap-2.5 px-3.5 py-3 text-left hover:bg-surface-700/40', isNext && 'bg-accent/[0.07] border-l-2 border-l-accent')}>
                    <div className="w-10 text-center shrink-0">
                      <div className="text-[10px] text-text-muted">{fmtWeekday(f.date)}</div>
                      <div className="font-heading text-xl font-bold text-text-primary leading-none">{d.getUTCDate()}</div>
                    </div>
                    <span className={cx('w-6 h-6 rounded text-[10px] font-bold flex items-center justify-center shrink-0', f.neutral ? 'bg-surface-600 text-text-secondary' : home ? 'bg-accent/15 text-accent' : 'bg-surface-600 text-text-secondary')} title={f.neutral ? 'Campo neutral' : home ? 'Local' : 'Visitante'}>{f.neutral ? 'N' : home ? 'L' : 'V'}</span>
                    <Crest id={opp} className="w-8 h-8 shrink-0" /><RedCards cards={expulsions(f, home ? 1 : 0)} players={state.players} team={state.clubs[opp]?.name} />
                    {/* nombre completo del rival y la competición (bajan de línea si no caben; antes se cortaban con «…») */}
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium leading-tight text-text-primary">{state.clubs[opp].name}</div>
                      <div className={cx('text-[11px] leading-tight mt-0.5 flex items-start gap-1.5', cont ? 'text-accent-sky' : 'text-text-muted')}>
                        {state.comps[f.comp] && state.comps[f.comp].kind !== 'friendly' && <CompLogo comp={state.comps[f.comp]} className="w-4 h-4 mt-[-1px]" />}
                        <span className="min-w-0">{compName(state, f.comp, true)} · {roundLabel(state, f)}{scoreNote(f) ? ` · ${scoreNote(f)}` : ''}</span>
                      </div>
                    </div>
                    <RedCards cards={expulsions(f, home ? 0 : 1)} players={state.players} team={state.clubs[state.clubId]?.name} />
                    {f.r ? (
                      <span title={res === 'V' ? 'Victoria' : res === 'E' ? 'Empate' : 'Derrota'} className={cx('shrink-0 min-w-[48px] h-8 px-2 rounded-lg inline-flex items-center justify-center font-heading text-base font-bold tabular-nums', res === 'V' ? 'bg-accent-green text-[#04230f]' : res === 'E' ? 'bg-surface-600 text-text-body' : 'bg-accent-red text-white')}>{f.r.hs}-{f.r.as}</span>
                    ) : isNext ? <Chip color="blue">Próximo</Chip> : <span className="text-xs text-text-faint shrink-0">—</span>}
                  </button>
                )
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}

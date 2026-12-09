import { playerKit } from '../game/world/goalkeeperKit'
import { useState } from 'react'
import { useGame } from '../store'
import { Modal, IconButton, XIcon, PosBadge, Flag, Crest, KitDot, StatBar, Chip, Button, RatingBadge, StarIcon, cx, FreeAgentCrest, FREE_AGENTS, InjuryCard } from '../components/ui'
import { POS_LABEL } from '../game/constants'
import { PlayerAwards } from '../components/Awards'
import { money, fmtDateLong, devStatus, DEV_LABEL, moraleInfo, nextWindow, injuryLeft } from '../game/utils'
import { avgRating, startScouting, saleOffer, sellPlayer, canSell, userPrice, transferWindowOpen, compName, LEAGUE_BY_ID, COUNTRIES, seasonLabel } from '../game/career'

const ATTR = [['ATA', 'Ataque'], ['TEC', 'Técnica'], ['TAC', 'Táctica'], ['DEF', 'Defensa'], ['CRE', 'Creatividad']]

export default function PlayerModal({ pid, onClose }) {
  const { state, actSync, toast, setModal } = useGame()
  const [sale, setSale] = useState(null) // oferta de venta a la vista (club comprador y precio)
  const p = state.players[pid]
  if (!p) return null
  const mine = p.club === state.clubId
  const free = p.club === 0
  const club = p.club ? state.clubs[p.club] : null
  const known = mine || p.scouted
  const dev = devStatus(p, p.age)
  const mor = moraleInfo(p.morale)
  const scouting = state.scouting.find((s) => s.pid === pid && !s.done)
  const followed = state.shortlist.includes(pid)
  const kit = club ? playerKit(club.kit, p) : { pattern: 'solid', primary: '#334155', secondary: '#334155', number: '#fff' }
  const ar = avgRating(p)
  const byComp = Object.entries(state.pstats || {}).map(([cid, m]) => [cid, m[pid]]).filter(([, e]) => e && e[0] > 0)

  const chips = []
  if (p.injury) chips.push(<Chip key="i" color="red">Lesionado · {injuryLeft(p.injury).toLowerCase()}</Chip>)
  if (p.susp > 0) chips.push(<Chip key="s" color="red">Sancionado{p.suspDetail ? ` por ${p.suspDetail}` : ''} · {p.susp} partido{p.susp > 1 ? 's' : ''}</Chip>)
  if (mine && p.sold) chips.push(<Chip key="l" color="gold">Vendido · {state.clubs[p.sold.club]?.name}</Chip>)
  if (free) chips.push(<Chip key="f" color="green">{FREE_AGENTS}</Chip>)
  if (p.joined) chips.push(<Chip key="j" color="blue">Fichado {fmtDateLong(p.joined)}</Chip>)
  if (p.gen && p.gen === state.seasonYear && !mine) chips.push(<Chip key="g" color="green">Nuevo talento</Chip>)

  // Vender: un club paga su valor (a veces algo más, nunca más de 10 M) y se va en el acto
  const sellChk = mine ? canSell(state, pid) : null
  const askSale = () => setSale(actSync((s) => saleOffer(s, pid)))
  const doSell = () => {
    const r = actSync((s) => sellPlayer(s, pid))
    if (!r?.ok) { toast(r?.text || 'No se ha podido cerrar la venta.', 'warn'); setSale(null); return }
    const buyer = state.clubs[r.club]?.name
    toast(r.pending ? `Venta cerrada: ${p.name} al ${buyer} por ${money(r.fee)}. Se marchará cuando abra el mercado.` : `${p.name} vendido al ${buyer} por ${money(r.fee)}.`, 'success')
    onClose()
  }
  const opens = nextWindow(state.date)
  const scout = () => {
    const d = actSync((s) => startScouting(s, pid))
    toast(`Ojeadores asignados a ${p.name}. Informe en ${d} días.`, 'success')
  }
  const follow = () => actSync((s) => { s.shortlist = followed ? s.shortlist.filter((x) => x !== pid) : [...s.shortlist, pid] })

  return (
    <Modal onClose={onClose} maxWidth="max-w-4xl">
      <div className="px-5 py-4 border-b border-border-default flex items-center justify-between sticky top-0 bg-surface-800 z-10">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-1 shrink-0"><PosBadge pos={p.pos} />{p.sec?.slice(0, 2).map((s) => <PosBadge key={s} pos={s} className="opacity-60" />)}</div>
          <h3 className="font-heading text-lg font-semibold text-text-primary truncate">{p.name}</h3>
          <span className="text-sm text-text-muted font-medium">#{p.num}</span>
        </div>
        <IconButton onClick={onClose} aria-label="Cerrar"><XIcon /></IconButton>
      </div>

      {/* Banner */}
      <div className="relative px-5 py-5 border-b border-border-default overflow-hidden">
        <div className="absolute inset-0 opacity-[0.08]" style={{ background: `linear-gradient(120deg, ${kit.primary}, ${kit.secondary} 60%, transparent)` }} />
        <div className="relative flex flex-col sm:flex-row gap-5">
          <div className="flex items-center gap-4">
            <div className="relative">
              <KitDot kit={kit} number={p.num} size={84} />
              <span className="absolute -bottom-1 -right-1"><RatingBadge value={p.ovr} size="sm" /></span>
            </div>
            <div className="min-w-0">
              <div className="text-xs text-text-muted">{POS_LABEL[p.pos]}</div>
              <div className="font-heading text-2xl font-bold text-text-primary leading-tight">{p.name}</div>
              <div className="flex items-center gap-2 mt-1">
                {club ? <><Crest id={club.id} className="w-5 h-5" /><button type="button" className="text-sm text-text-body hover:text-accent" onClick={() => setModal({ type: 'club', clubId: club.id })}>{club.name}</button><span className="text-xs text-text-muted">· {LEAGUE_BY_ID[club.league]?.short || COUNTRIES[club.country]?.name}</span></> : <><FreeAgentCrest className="w-5 h-5" /><span className="text-sm font-semibold text-accent-green">{FREE_AGENTS}</span>{p.exClub && <span className="text-xs text-text-muted truncate">· último club: {p.exClub}</span>}</>}
              </div>
              <div className="flex flex-wrap gap-1.5 mt-2">{chips}</div>
            </div>
          </div>
          {p.injury && <InjuryCard p={p} today={state.date} />}
          <dl className="sm:ml-auto grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-2 text-sm">
            <Info k="Nacionalidad" v={<span className="inline-flex items-center gap-1.5"><Flag code={p.flag} />{p.nat}{p.flag2 && <><Flag code={p.flag2} className="w-4 h-3 ml-1" /></>}</span>} />
            <Info k="Edad" v={`${p.age} años`} sub={fmtDateLong(p.birth)} />
            <Info k="Altura / Pie" v={`${p.height ? (p.height / 100).toFixed(2).replace('.', ',') + ' m' : '—'} · ${p.foot}`} />
            <Info k="Valor" v={money(p.value)} />
            {p.last && <Info k={p.last.season === '2026/2027' ? 'Real 26/27 (a J12)' : `Temp. ${p.last.season}`} v={`${p.last.apps} PJ · ${p.last.goals} G · ${p.last.assists} A`} sub={p.last.comp === 'LaLiga' ? 'LaLiga · datos reales' : p.last.comp} />}
          </dl>
        </div>
      </div>

      <PlayerAwards p={p} />

      <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-border-default">
        <div className="p-5">
          <h4 className="font-heading text-xs font-semibold text-text-secondary mb-4">Habilidades</h4>
          <div className="space-y-3">
            <StatBar label="Media" value={p.ovr} />
            <StatBar label="Energía" value={p.fitness} max={100} />
            <StatBar label="Moral" value={p.morale} max={100} color={mor.color} right={`${mor.label} · ${Math.round(p.morale)}`} />
            <div className="flex items-center justify-between pt-3 border-t border-border-default">
              <span className="text-[11px] text-text-muted">Proyección</span>
              <span className={cx('text-xs font-semibold', dev === 'growing' ? 'text-accent-green' : dev === 'peak' ? 'text-accent' : 'text-accent-orange')}>{dev === 'growing' ? '▲' : dev === 'peak' ? '●' : '▼'} {DEV_LABEL[dev]}</span>
            </div>
            {dev !== 'declining' && (
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-text-muted">Potencial</span>
                <span className="text-xs font-semibold text-text-primary">{known ? (p.pot[0] === p.pot[1] ? p.pot[1] : `${p.pot[0]} - ${p.pot[1]}`) : scouting ? 'Ojeando…' : '? (ojéalo)'}</span>
              </div>
            )}
          </div>
        </div>
        <div className="p-5">
          <h4 className="font-heading text-xs font-semibold text-text-secondary mb-4">Atributos</h4>
          <div className="space-y-3">{ATTR.map(([k, l]) => <StatBar key={k} label={l} value={p.attrs[k]} />)}</div>
        </div>
        <div className="p-5">
          <h4 className="font-heading text-xs font-semibold text-text-secondary mb-4">Temporada {seasonLabel(state.seasonYear)} · total</h4>
          <div className="grid grid-cols-3 gap-2">
            <Stat n={p.stats.apps} l="Partidos" />
            <Stat n={p.pos === 'PO' ? p.stats.cs : p.stats.goals} l={p.pos === 'PO' ? 'Imbatido' : 'Goles'} />
            <Stat n={p.pos === 'PO' ? p.stats.ga : p.stats.assists} l={p.pos === 'PO' ? 'Encajados' : 'Asist.'} />
            <Stat n={p.stats.mins} l="Minutos" />
            <Stat n={ar ? ar.toFixed(2).replace('.', ',') : '—'} l="Nota" />
            <Stat n={p.stats.motm} l="MVP" />
          </div>
          <div className="mt-3 flex items-center gap-3 text-xs text-text-muted">
            <span className="inline-flex items-center gap-1"><span className="w-2 h-3 rounded-[1px] bg-accent-gold inline-block" />{p.stats.yel}</span>
            <span className="inline-flex items-center gap-1"><span className="w-2 h-3 rounded-[1px] bg-accent-red inline-block" />{p.stats.red}</span>
            {mine && <span>Amarillas acumuladas: {p.yAcc}/5</span>}
          </div>
          {byComp.length > 0 && (
            <div className="mt-4 pt-3 border-t border-border-default">
              <div className="text-[11px] text-text-muted mb-1.5">Por competición</div>
              <ul className="space-y-1">
                {byComp.map(([cid, e]) => <li key={cid} className="flex items-center justify-between gap-2 text-xs"><span className="text-text-body truncate">{compName(state, cid, true)}</span><span className="text-text-primary font-semibold tabular-nums whitespace-nowrap">{e[0]} PJ · {e[1]} G · {e[2]} A</span></li>)}
              </ul>
            </div>
          )}
        </div>
      </div>

      <div className="px-5 py-4 border-t border-border-default flex flex-wrap items-center justify-end gap-2 sticky bottom-0 bg-surface-800">
        {mine && p.sold && (
          <span className="text-xs text-text-body mr-auto flex items-center gap-2"><Crest id={p.sold.club} className="w-6 h-6" />Vendido al {state.clubs[p.sold.club]?.name} por <b className="text-accent-green">{money(p.sold.fee)}</b>{p.sold.date ? ` · se marcha el ${fmtDateLong(p.sold.date)}` : ''}</span>
        )}
        {mine && !p.sold && !sale && <>
          {!sellChk.ok && <span className="text-[11px] text-text-muted mr-auto">{sellChk.why}</span>}
          <Button variant="secondary" size="sm" disabled={!sellChk.ok} onClick={askSale} data-testid="vender">Vender · {money(userPrice(state, pid))}</Button>
        </>}
        {mine && !p.sold && sale && (
          <div data-testid="venta" className="w-full flex flex-wrap items-center justify-end gap-2">
            <div className="mr-auto flex items-center gap-2.5 min-w-0">
              <Crest id={sale.club} className="w-9 h-9" />
              <div className="min-w-0 text-xs text-text-body">
                <div>El <b className="text-text-primary">{state.clubs[sale.club]?.name}</b> paga <b className="text-accent-green text-sm">{money(sale.price)}</b></div>
                <div className="text-[11px] text-text-muted">{sale.extra ? `Valor ${money(sale.base)} + ${money(sale.extra)} más` : 'Su valor de mercado'}{transferWindowOpen(state) ? '' : ` · mercado cerrado: cobras ya y se marcha${opens ? ` el ${fmtDateLong(opens.from)}` : ' al abrir el mercado'}`}</div>
              </div>
            </div>
            <Button variant="secondary" size="sm" onClick={() => setSale(null)}>Cancelar</Button>
            <Button variant="danger" size="sm" onClick={doSell} data-testid="confirmar-venta">Vender</Button>
          </div>
        )}
        {!mine && <>
          <Button variant="ghost" size="sm" onClick={follow}><StarIcon filled={followed} className="w-4 h-4" />{followed ? 'Siguiendo' : 'Seguir'}</Button>
          {!known && <Button variant="secondary" size="sm" disabled={!!scouting} onClick={scout}>{scouting ? 'Ojeando…' : 'Ojear'}</Button>}
          <Button size="sm" onClick={() => setModal({ type: 'negotiate', kind: free ? 'free' : 'buy', pid })}>{`Fichar · ${money(userPrice(state, pid))}`}</Button>
        </>}
      </div>
      {!mine && !transferWindowOpen(state) && <div className="px-5 pb-4 -mt-2 text-[11px] text-text-muted text-right">Mercado cerrado: los acuerdos se harán efectivos cuando abra la ventana.</div>}
    </Modal>
  )
}

function Info({ k, v, sub }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] text-text-muted">{k}</dt>
      <dd className="text-sm font-semibold text-text-primary truncate">{v}</dd>
      {sub && <dd className="text-[10px] text-text-muted truncate">{sub}</dd>}
    </div>
  )
}
function Stat({ n, l }) {
  return (
    <div className="rounded-lg bg-surface-700/60 py-2 text-center">
      <div className="font-heading text-lg font-bold text-text-primary tabular-nums leading-tight">{n}</div>
      <div className="text-[10px] text-text-muted">{l}</div>
    </div>
  )
}

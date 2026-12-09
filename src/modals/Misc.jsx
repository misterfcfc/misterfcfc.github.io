import { eventInSeason } from '../game/randomEvents'
import { playerKit } from '../game/world/goalkeeperKit'
import { RedCards, expulsions } from '../components/RedCards'
import { useEffect, useMemo, useRef } from 'react'
import { useGame } from '../store'
import { Modal, ModalHeader, Button, Crest, RatingBadge, PosBadge, Flag, FormChips, StarIcon, Chip, cx, AbsenceNote, KitShirt } from '../components/ui'
import { InboxList } from '../pages/Dashboard'
import { PalmaresButton } from '../components/Palmares'
import { squadOf, teamStrength, clubFixtures, answerOffer, leagueRow, objectiveInfo, compName, COUNTRIES, compLeaders } from '../game/career'
import { FORMATIONS, MENTALITIES, STYLES, PRESSING, DEFLINES, GROUPS, POS_GROUP } from '../game/constants'
import { fmtDateLong, fmtDateShort, money, fmtInt, seasonOf } from '../game/utils'
import { CONFEDERATIONS } from '../game/world/data'
import { Stars } from '../pages/Facilities'

export function InboxModal({ onClose }) {
  return (
    <Modal onClose={onClose} maxWidth="max-w-lg">
      <ModalHeader onClose={onClose}>Bandeja de entrada</ModalHeader>
      <InboxList limit={60} />
    </Modal>
  )
}

export function MessageModal({ id, onClose }) {
  const { state, act, navigate, setModal, actSync, toast } = useGame()
  const m = state.inbox.find((x) => x.id === id)
  useEffect(() => { if (m && !m.read) act((s) => { const x = s.inbox.find((y) => y.id === id); if (x) x.read = true }) }, [id]) // eslint-disable-line
  if (!m) return null
  const offer = m.offerId && state.offersIn.find((o) => o.id === m.offerId)
  const go = () => {
    const l = m.link
    if (!l) return
    if (l.page === 'player') { setModal({ type: 'player', pid: l.pid }); return }
    if (l.pid && l.page === 'plantilla') { setModal({ type: 'player', pid: l.pid }); return }
    onClose()
    navigate(l.page === 'fichajes' ? `fichajes/${l.tab || 'mercado'}` : l.page)
  }
  const respond = (action) => {
    const r = actSync((s) => answerOffer(s, offer.id, action))
    toast(r.text, r.ok ? 'success' : 'info')
  }
  return (
    <Modal onClose={onClose} maxWidth="max-w-lg">
      <ModalHeader onClose={onClose} sub={`${m.from} · ${fmtDateLong(m.date)}`}>{m.subject}</ModalHeader>
      <div className="p-5 text-sm text-text-body leading-relaxed whitespace-pre-line">{m.body}</div>
      {offer && offer.status === 'pending' && (
        <div className="px-5 pb-4">
          <div className="rounded-lg border border-accent-gold/30 bg-accent-gold/5 p-3 flex items-center gap-3">
            <Crest id={offer.club} className="w-8 h-8" />
            <div className="flex-1 text-sm"><div className="font-semibold text-text-primary">{money(offer.fee)}</div><div className="text-xs text-text-muted">por {state.players[offer.pid]?.name}</div></div>
            <div className="flex gap-1.5">
              <Button size="sm" variant="green" onClick={() => respond('accept')}>Aceptar</Button>
              {!offer.countered && <Button size="sm" variant="secondary" onClick={() => respond('counter')}>+20%</Button>}
              <Button size="sm" variant="ghost" onClick={() => respond('reject')}>Rechazar</Button>
            </div>
          </div>
        </div>
      )}
      <div className="px-5 py-4 border-t border-border-default flex justify-end gap-2">
        {m.link && <Button variant="secondary" size="sm" onClick={go}>Ver detalle</Button>}
        <Button size="sm" onClick={onClose}>Cerrar</Button>
      </div>
    </Modal>
  )
}

export function ConfirmResetModal({ onClose }) {
  const { deleteCareer } = useGame()
  return (
    <Modal onClose={onClose} maxWidth="max-w-md">
      <ModalHeader onClose={onClose}>¿Empezar una nueva partida?</ModalHeader>
      <div className="p-5 text-sm text-text-body">Se borrará tu carrera actual guardada en este navegador. Esta acción no se puede deshacer.</div>
      <div className="px-5 py-4 border-t border-border-default flex justify-end gap-2">
        <Button variant="secondary" size="sm" onClick={onClose}>Cancelar</Button>
        <Button variant="danger" size="sm" onClick={() => { onClose(); deleteCareer() }}>Borrar y empezar</Button>
      </div>
    </Modal>
  )
}

// Ficha de club / estudio del rival
// Altas y bajas del club en la temporada (registro del mercado mundial)
function ClubTransfers({ clubId, openPlayer }) {
  const { state } = useGame()
  const season = seasonOf(state.date)
  const T = state.transfers.filter((t) => (t.to === clubId || t.from === clubId) && seasonOf(t.date) === season)
  if (!T.length) return null
  const ins = T.filter((t) => t.to === clubId), outs = T.filter((t) => t.from === clubId)
  const sum = (a) => a.reduce((x, t) => x + t.fee, 0)
  const row = (t, other) => (
    <li key={`${t.pid}-${t.date}`}>
      <button type="button" onClick={() => openPlayer(t.pid)} className="w-full flex items-center gap-2 rounded-md px-1.5 py-1 hover:bg-surface-700/50 text-left">
        {t.pos && <PosBadge pos={t.pos} size="sm" />}
        <span className="text-sm text-text-body truncate flex-1">{t.name}</span>
        {other ? <Crest id={other} className="w-4 h-4" title={state.clubs[other]?.name} /> : <span className="text-[10px] font-bold text-accent-green">LIBRE</span>}
        <span className="text-xs tabular-nums text-text-secondary w-16 text-right">{t.fee ? money(t.fee) : 'Libre'}</span>
      </button>
    </li>
  )
  return (
    <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-3">
      <div>
        <div className="text-[11px] font-semibold mb-1.5 text-accent-green">Altas {season} · {ins.length}{sum(ins) ? ` · ${money(sum(ins))}` : ''}</div>
        {ins.length ? <ul className="space-y-0.5">{ins.slice(0, 8).map((t) => row(t, t.from))}</ul> : <div className="text-xs text-text-muted">Ninguna</div>}
      </div>
      <div>
        <div className="text-[11px] font-semibold mb-1.5 text-accent-red">Bajas {season} · {outs.length}{sum(outs) ? ` · ${money(sum(outs))}` : ''}</div>
        {outs.length ? <ul className="space-y-0.5">{outs.slice(0, 8).map((t) => row(t, t.to))}</ul> : <div className="text-xs text-text-muted">Ninguna</div>}
      </div>
    </div>
  )
}

// Ficha de una selección nacional: convocatoria actual (sus 26 mejores), palmarés y últimos partidos
function NationModal({ id, onClose, scroll }) {
  const { state, setModal } = useGame()
  const bodyRef = useRef(null)
  const openPlayer = (pid) => setModal({ type: 'player', pid, back: { type: 'club', clubId: id, scroll: bodyRef.current?.scrollTop || 0 } })
  const n = state.clubs[id]
  const squad = (state.ntSquads?.[id] || []).map((pid) => state.players[pid]).filter(Boolean)
  const ORDER = { GK: 0, DF: 1, MF: 2, FW: 3 }
  squad.sort((a, b) => (ORDER[POS_GROUP[a.pos]] ?? 2) - (ORDER[POS_GROUP[b.pos]] ?? 2) || b.ovr - a.ovr)
  const fx = clubFixtures(state, id)
  const played = fx.filter((f) => f.r).slice(-6).reverse()
  const next = fx.find((f) => !f.r)
  return (
    <Modal onClose={onClose} maxWidth="max-w-3xl" bodyRef={bodyRef} initialScroll={scroll}>
      <ModalHeader onClose={onClose} sub={`Selección nacional · ${CONFEDERATIONS[n.conf] || n.conf} · ${n.abbr}`}>{n.name}</ModalHeader>
      <div className="p-5 space-y-5" data-testid="seleccion">
        <div className="flex items-center gap-4">
          <Crest id={id} className="w-20 h-16" />
          <div className="flex-1 min-w-0">
            <div className="font-heading text-2xl font-bold text-text-primary leading-tight">{n.name}</div>
            <div className="text-xs text-text-muted mt-0.5">Media de la convocatoria: <b className="text-text-primary">{Math.round(teamStrength(state, id))}</b>{next ? ` · Próximo: ${compName(state, next.comp, true)} ante ${state.clubs[next.h === id ? next.a : next.h]?.name} (${fmtDateShort(next.date)})` : ''}</div>
          </div>
        </div>
        <PalmaresButton clubId={id} onClick={() => setModal({ type: 'palmares', clubId: id, from: 'club' })} />
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wide text-text-muted mb-2">Convocatoria · {squad.length} jugadores</div>
          <ul className="grid sm:grid-cols-2 gap-x-4 divide-y divide-border-default sm:divide-y-0">
            {squad.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => openPlayer(p.id)} className="w-full flex items-center gap-2 py-1.5 text-left hover:bg-surface-700/40 rounded-lg px-1">
                  <PosBadge pos={p.pos} size="sm" />
                  <span className="flex-1 min-w-0 text-sm text-text-body truncate">{p.name}</span>
                  {p.club ? <Crest id={p.club} className="w-5 h-5" /> : null}
                  <RatingBadge value={p.ovr} size="xs" />
                </button>
              </li>
            ))}
          </ul>
        </div>
        {played.length > 0 && (
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wide text-text-muted mb-2">Últimos partidos</div>
            <ul className="space-y-1">
              {played.map((f) => (
                <li key={f.id}><button type="button" onClick={() => setModal({ type: 'report', fixtureId: f.id })} className="w-full grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-sm hover:bg-surface-700/40 rounded-lg px-2 py-1">
                  <span className="flex items-center justify-end gap-1.5 min-w-0"><span className="truncate text-text-body">{state.clubs[f.h]?.name}</span><RedCards cards={expulsions(f, 0)} players={state.players} team={state.clubs[f.h]?.name} /><Crest id={f.h} className="w-5 h-5" /></span>
                  <span className="font-heading font-bold tabular-nums text-text-primary">{f.r.hs}-{f.r.as}{f.r.pens ? '*' : ''}</span>
                  <span className="flex items-center gap-1.5 min-w-0"><Crest id={f.a} className="w-5 h-5" /><RedCards cards={expulsions(f, 1)} players={state.players} team={state.clubs[f.a]?.name} /><span className="truncate text-text-body">{state.clubs[f.a]?.name}</span></span>
                </button></li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Modal>
  )
}

export function ClubModal({ clubId, onClose, scroll }) {
  if (clubId >= 30_000_000 && clubId < 31_000_000) return <NationModal id={clubId} onClose={onClose} scroll={scroll} />
  return <ClubSheet clubId={clubId} onClose={onClose} scroll={scroll} />
}
function ClubSheet({ clubId, onClose, scroll }) {
  const { state, derived, setModal } = useGame()
  const bodyRef = useRef(null)
  const openPlayer = (pid) => setModal({ type: 'player', pid, back: { type: 'club', clubId, scroll: bodyRef.current?.scrollTop || 0 } })
  const c = state.clubs[clubId]
  const row = leagueRow(state, clubId)
  const squad = useMemo(() => squadOf(state, clubId).sort((a, b) => b.ovr - a.ovr), [state, clubId])
  const fx = clubFixtures(state, clubId).filter((f) => f.r).slice(-5).reverse()
  const scorers = squad.filter((p) => p.stats.goals > 0).sort((a, b) => b.stats.goals - a.stats.goals).slice(0, 3)
  const obj = objectiveInfo(state, clubId)
  void derived
  const isUser = clubId === state.clubId
  const seasonEvents = (c.randomEvents || []).filter(e => eventInSeason(e, state.seasonYear))
  return (
    <Modal onClose={onClose} maxWidth="max-w-3xl" bodyRef={bodyRef} initialScroll={scroll}>
      <ModalHeader onClose={onClose} sub={`${c.league ? compName(state, c.league) : COUNTRIES[c.country]?.name || ''} · ${c.stadium} · ${fmtInt(c.capacity)} espectadores`}>{isUser ? c.name : `Estudiar rival · ${c.name}`}</ModalHeader>
      <div className="p-5 grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <Crest id={clubId} className="w-16 h-16" />
            <div>
              <div className="font-heading text-xl font-bold text-text-primary leading-tight">{c.name}</div>
              <div className="flex text-accent-gold mt-0.5">{[1, 2, 3, 4, 5].map((i) => <StarIcon key={i} filled={i <= c.rep} className="w-3.5 h-3.5" />)}</div>
              <div className="text-xs text-text-muted mt-1">{row ? `${row.pos}.º en ${compName(state, c.league, true)} · ${row.pts} pts` : `Club invitado · ${COUNTRIES[c.country]?.name || ''}`}</div>
            </div>
          </div>
          <PalmaresButton clubId={clubId} onClick={() => setModal({ type: 'palmares', clubId, from: 'club' })} />
          <div className="grid grid-cols-2 gap-2 text-center">
            <div className="rounded-lg bg-surface-700/60 py-2"><RatingBadge value={Math.round(teamStrength(state, clubId))} size="sm" /><div className="text-[11px] text-text-muted mt-1">Media XI</div></div>
            <div className="rounded-lg bg-surface-700/60 py-2"><div className="font-heading text-lg font-bold text-text-primary">{c.formation}</div><div className="text-[11px] text-text-muted">Sistema</div></div>
          </div>
          {c.fac && (
            <div className="rounded-lg bg-surface-700/60 px-3 py-2 space-y-1" data-testid="instalaciones-club">
              <div className="flex items-center justify-between gap-2 text-[11px] text-text-muted"><span>Entrenamiento</span><Stars n={c.fac.train} size="w-3 h-3" /></div>
              <div className="flex items-center justify-between gap-2 text-[11px] text-text-muted"><span>Cantera</span><Stars n={c.fac.youth} size="w-3 h-3" /></div>
            </div>
          )}
          <div>
            <div className="text-[11px] text-text-muted mb-1.5">Forma</div>
            <FormChips form={row?.form || []} />
          </div>
          <div className="text-xs space-y-1 text-text-body">
            <div className="flex justify-between"><span className="text-text-muted">Mentalidad</span><span>{MENTALITIES[c.tactics.mentality].label}</span></div>
            <div className="flex justify-between"><span className="text-text-muted">Estilo</span><span>{STYLES[c.tactics.style].label}</span></div>
            <div className="flex justify-between"><span className="text-text-muted">Presión</span><span>{PRESSING[c.tactics.pressing].label}</span></div>
            <div className="flex justify-between"><span className="text-text-muted">Línea</span><span>{DEFLINES[c.tactics.defLine].label}</span></div>
            <div className="flex justify-between"><span className="text-text-muted">Objetivo</span><span>{obj.short}</span></div>
          </div>
          {fx.length > 0 && (
            <div>
              <div className="text-[11px] text-text-muted mb-1.5">Últimos resultados</div>
              <ul className="space-y-1">
                {fx.map((f) => {
                  const home = f.h === clubId
                  const opp = home ? f.a : f.h
                  const gf = home ? f.r.hs : f.r.as, ga = home ? f.r.as : f.r.hs
                  return <li key={f.id} className="flex items-center gap-2 text-xs" title={compName(state, f.comp)}><span className="w-4 text-text-muted">{f.neutral ? 'N' : home ? 'L' : 'V'}</span><Crest id={opp} className="w-4 h-4" /><span className="flex-1 truncate text-text-body">{state.clubs[opp].name}</span><span className={cx('font-heading font-bold tabular-nums', gf > ga ? 'text-accent-green' : gf < ga ? 'text-accent-red' : 'text-text-secondary')}>{gf}-{ga}</span></li>
                })}
              </ul>
            </div>
          )}
        </div>
        <div className="md:col-span-2">
          {scorers.length > 0 && (
            <div className="mb-4 flex flex-wrap gap-2">
              {scorers.map((p) => <Chip key={p.id} color="green">{p.name} · {p.stats.goals} gol{p.stats.goals === 1 ? '' : 'es'}</Chip>)}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-4">
            {GROUPS.map((g) => (
              <div key={g.id}>
                <div className={cx('text-[11px] font-semibold mb-1.5', g.text)}>{g.label}</div>
                <ul className="space-y-1">
                  {squad.filter((p) => POS_GROUP[p.pos] === g.id).slice(0, 8).map((p) => (
                    <li key={p.id}>
                      <button type="button" onClick={() => openPlayer(p.id)} className="w-full flex items-center gap-2 rounded-md px-1.5 py-1 hover:bg-surface-700/50 text-left">
                        <KitShirt kit={playerKit(state.clubs[clubId]?.kit, p)} number={p.num} size={30} />
                        <PosBadge pos={p.pos} size="sm" />
                        <Flag code={p.flag} />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm text-text-body truncate">{p.name}</span>
                          <AbsenceNote p={p} className="!text-[10px]" />
                        </span>
                        <RatingBadge value={p.ovr} size="xs" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          {!FORMATIONS[c.formation] && null}
          {seasonEvents.length > 0 && <div className="mt-5" data-testid="sucesos-club">
            <div className="text-[11px] font-bold uppercase tracking-wide text-text-muted mb-2">Sucesos de esta temporada</div>
            <ul className="space-y-2">{seasonEvents.map((e, i) => <li key={`${e.date}-${i}`} className="rounded-lg bg-surface-700/50 p-2.5 text-xs"><div className="font-semibold text-text-primary">{e.title} · {fmtDateShort(e.date)}</div><div className="text-text-muted mt-0.5">{e.body}</div></li>)}</ul>
          </div>}
          <ClubTransfers clubId={clubId} openPlayer={openPlayer} />
        </div>
      </div>
    </Modal>
  )
}

// Instalaciones: Entrenamiento y Cantera (1–10 estrellas cada una, se mejoran por separado con dinero) y la cantera del
// club con los canteranos que se pueden subir al primer equipo.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useGame } from '../store'
import { PageTitle, Card, Button, PosBadge, Flag, RatingBadge, Empty, cx } from '../components/ui'
import { FAC_MAX, FAC_LABEL, FAC_COST, RELEGATION_LOSS, upgradeCost, academyIntake } from '../game/facilities'
import { upgradeUserFacility, promoteProspect, ensureAcademy, squadOf, ACADEMY_MAX_SQUAD, academyFee, COUNTRIES } from '../game/career'
import { money } from '../game/utils'
import { ratingValue } from '../game/world/squads'
import { academyOutlook } from '../game/academy'

const STAR = 'M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5L2.6 9.4l6.5-.9z'
export function Stars({ n, max = FAC_MAX, size = 'w-4 h-4', className }) {
  return (
    <span className={cx('inline-flex items-center gap-0.5', className)} aria-label={`${n} de ${max} estrellas`} role="img">
      {Array.from({ length: max }, (_, i) => (
        <svg key={i} viewBox="0 0 24 24" className={cx(size, i < n ? 'text-accent-gold' : 'text-surface-600')} fill="currentColor" aria-hidden="true"><path d={STAR} /></svg>
      ))}
    </span>
  )
}

const ICON = {
  train: <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M6.5 6.5v11M17.5 6.5v11M3 9v6M21 9v6M6.5 12h11" /></svg>,
  youth: <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="7.5" r="3.2" /><path d="M5.5 20c.9-3.6 3.5-5.6 6.5-5.6s5.6 2 6.5 5.6" /><path d="M17.5 4.5l1.2-1.2M19.5 7.5h1.6" /></svg>,
}
const EFFECT = {
  train: (n) => `Los jugadores progresan al ${Math.round((0.7 + 0.06 * n) * 100)} % del ritmo normal${n >= 8 ? ' y los veteranos pierden nivel más despacio' : ''}.`,
  youth: (n) => `${academyIntake(n)} canteranos nuevos cada temporada (la cantera se renueva entera cada año), con más calidad y potencial cuantas más estrellas.`,
}
// Lo que suele llegar a tu cantera con estas estrellas y con la siguiente (sin contar las joyas): academy.js
function YouthOutlook({ base, stars }) {
  const now = academyOutlook(base, stars)
  const next = stars < FAC_MAX ? academyOutlook(base, stars + 1) : null
  return (
    <div data-testid="cantera-previsto" className="rounded-2xl bg-surface-900/60 border border-border-default px-3 py-2 text-[12px] leading-snug text-text-secondary">
      <div>Suelen llegar con <b className="text-text-primary whitespace-nowrap">potencial {now.pot[0]}-{now.pot[1]}</b> y <b className="text-text-primary whitespace-nowrap">media {now.ovr[0]}-{now.ovr[1]}</b>, y de vez en cuando una joya.</div>
      {next && <div className="text-text-muted mt-0.5">Con {stars + 1} estrellas: <span className="whitespace-nowrap">potencial {next.pot[0]}-{next.pot[1]}</span>.</div>}
    </div>
  )
}

// Lo que cuesta cada estrella, en columna (el mismo precio para todos los clubes)
function PriceList() {
  return (
    <div data-testid="precios-estrellas" className="mt-4 rounded-3xl border border-border-default bg-surface-800 overflow-hidden">
      <div className="px-4 pt-3.5 pb-2.5 border-b border-border-default">
        <div className="font-heading text-base font-bold text-text-primary">Precio de cada estrella</div>
        <div className="text-xs text-text-muted mt-0.5">El mismo para todos los clubes. Las tres últimas son para los grandes.</div>
      </div>
      <ul className="divide-y divide-border-default">
        {FAC_COST.map((v, n) => (n < 2 ? null : (
          <li key={n} data-testid={`precio-estrella-${n}`} className={cx('flex items-center gap-2.5 px-4 py-2', n >= 8 && 'bg-accent-gold/[0.07]')}>
            <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0 text-accent-gold" fill="currentColor" aria-hidden="true"><path d={STAR} /></svg>
            <span className="text-sm text-text-primary"><b className="tabular-nums">{n}.ª</b> estrella</span>
            <span className={cx('ml-auto font-heading font-bold tabular-nums', n >= 8 ? 'text-accent-gold' : 'text-text-primary')}>{money(v)}</span>
          </li>
        )))}
      </ul>
    </div>
  )
}

function FacilityCard({ k, stars, budget, cost, onUpgrade, base }) {
  const maxed = stars >= FAC_MAX
  const afford = budget >= cost
  return (
    <div data-testid={`fac-${k}`} className="rounded-3xl border border-border-default bg-surface-800 p-4 flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <span className="w-11 h-11 rounded-2xl bg-accent/12 text-accent inline-flex items-center justify-center shrink-0">{ICON[k]}</span>
        <div className="min-w-0 flex-1">
          <div className="font-heading text-lg font-bold text-text-primary leading-tight">{FAC_LABEL[k]}</div>
          <div className="text-xs text-text-muted"><b className="text-text-primary tabular-nums" data-testid={`fac-${k}-n`}>{stars}</b> de {FAC_MAX} estrellas</div>
        </div>
      </div>
      <Stars n={stars} size="w-[22px] h-[22px]" className="justify-between" />
      <p className="text-[12.5px] text-text-secondary leading-snug">{EFFECT[k](stars)}</p>
      {k === 'youth' && base != null && <YouthOutlook base={base} stars={stars} />}
      {maxed ? (
        <div className="rounded-2xl bg-accent-gold/10 text-accent-gold text-sm font-semibold text-center py-2.5">¡Al máximo!</div>
      ) : (
        <Button disabled={!afford} onClick={onUpgrade} data-testid={`mejorar-${k}`}>Mejorar a {stars + 1} estrellas · {money(cost)}</Button>
      )}
      {!maxed && !afford && <div className="text-[11px] text-accent-red -mt-1 text-center">No te llega el presupuesto ({money(budget)}).</div>}
    </div>
  )
}

export default function Facilities() {
  const { state, actSync, toast, openPlayer } = useGame()
  const c = state.clubs[state.clubId]
  // partidas antiguas o recién llegado a un club: la cantera se crea al entrar
  useMemo(() => { if (!state.academy || state.academy.club !== c.id || state.academy.season !== state.seasonYear) actSync((s) => ensureAcademy(s)) }, [c.id, state.seasonYear]) // eslint-disable-line react-hooks/exhaustive-deps
  const fac = c.fac || { train: 1, youth: 1 }
  const [confirm, setConfirm] = useState(null)
  const [asking, setAsking] = useState(null) // canterano que se va a subir (confirmación con el precio)
  // la confirmación que se abre se coloca a la vista (en el móvil podía quedar debajo de la barra de abajo)
  const askRef = useRef(null)
  const confirmRef = useRef(null)
  useEffect(() => { if (asking) askRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [asking])
  useEffect(() => { if (confirm) confirmRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [confirm])
  const list = (state.academy?.club === c.id ? state.academy.list : []).slice().sort((a, b) => b.pot[1] - a.pot[1] || b.ovr - a.ovr)
  const squadN = squadOf(state, c.id).length
  const clubBase = Math.round(ratingValue(state, c.id))
  const upgrade = (k) => {
    const r = actSync((s) => upgradeUserFacility(s, k))
    setConfirm(null)
    toast(r.ok ? `${FAC_LABEL[k]} mejorado: ahora tiene ${r.stars} estrellas.` : r.text, r.ok ? 'success' : 'warn')
  }
  const promote = (p) => {
    const r = actSync((s) => promoteProspect(s, p.id))
    setAsking(null)
    toast(r.ok ? `${p.name} sube al primer equipo${r.fee ? ` por ${money(r.fee)}` : ''}.` : r.text, r.ok ? 'success' : 'warn')
  }
  const country = COUNTRIES[c.country]?.name
  return (
    <div className="max-w-5xl mx-auto px-4 pb-8">
      <PageTitle sub={`${c.name} · presupuesto de fichajes ${money(c.transferBudget)}`}>Instalaciones</PageTitle>
      <div className="grid sm:grid-cols-2 gap-4">
        {['train', 'youth'].map((k) => <FacilityCard key={k} k={k} stars={fac[k]} budget={c.transferBudget} cost={upgradeCost(fac[k], state, c.id)} onUpgrade={() => setConfirm(k)} base={clubBase} />)}
      </div>
      {confirm && (
        <div ref={confirmRef} data-testid="confirmar-mejora" className="scroll-mb-28 scroll-mt-20 mt-4 rounded-3xl border border-accent/40 bg-accent/[0.06] p-4 flex flex-wrap items-center gap-3">
          <p className="text-sm text-text-body flex-1 min-w-[220px]">¿Mejorar <b className="text-text-primary">{FAC_LABEL[confirm].toLowerCase()}</b> a {fac[confirm] + 1} estrellas por <b className="text-text-primary">{money(upgradeCost(fac[confirm], state, c.id))}</b>? Se paga del presupuesto de fichajes.</p>
          <Button variant="secondary" size="sm" onClick={() => setConfirm(null)}>Cancelar</Button>
          <Button size="sm" onClick={() => upgrade(confirm)} data-testid="confirmar-mejora-si">Mejorar</Button>
        </div>
      )}
      <p className="mt-3 text-[11.5px] text-text-muted">Cada club empieza con las estrellas que le corresponden por su categoría y su nivel, y los rivales también invierten cuando les sobra dinero y no necesitan fichar. Si desciendes, cada instalación pierde {RELEGATION_LOSS} estrellas.</p>
      <PriceList />

      <Card className="mt-6" flush title={<span className="flex items-center gap-2">Cantera <span className="text-xs font-normal text-text-muted">· {list.length} canteranos</span></span>}
        action={<span className="text-[11px] text-text-muted">Plantilla: {squadN}/{ACADEMY_MAX_SQUAD}</span>}>
        {state.seasonOver && list.length > 0 && (
          <div className="px-4 py-2.5 border-b border-border-default text-[12px] text-accent-gold">La temporada ha terminado: los canteranos que no subas ahora se marcharán cuando empiece la siguiente y llegarán otros nuevos.</div>
        )}
        {list.length === 0 ? <Empty>No hay canteranos ahora mismo. Al empezar la próxima temporada llegarán {academyIntake(fac.youth)} nuevos (más cuantas más estrellas tenga la cantera).</Empty> : (
          <ul className="divide-y divide-border-default" data-testid="cantera">
            {list.map((p) => {
              const fee = academyFee(p, state)
              const afford = (c.transferBudget || 0) >= fee
              const full = squadN >= ACADEMY_MAX_SQUAD
              const open = asking === p.id
              return (
                <li key={p.id} className={cx('px-4 py-2.5', open && 'bg-accent/[0.05]')} data-testid="canterano">
                  <div className="flex items-center gap-3">
                    <PosBadge pos={p.pos} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0"><Flag code={p.flag} /><span className="text-sm font-semibold text-text-primary truncate">{p.name}</span></div>
                      <div className="text-[11px] text-text-muted">{p.age} años · potencial <b className="text-text-secondary">{p.pot[0] === p.pot[1] ? p.pot[1] : `${p.pot[0]}-${p.pot[1]}`}</b> · <b className={afford ? 'text-text-primary' : 'text-accent-red'} data-testid="precio-canterano">{money(fee)}</b></div>
                    </div>
                    <RatingBadge value={p.ovr} size="sm" />
                    <Button size="sm" variant="outline" disabled={full || !afford} onClick={() => setAsking(open ? null : p.id)} data-testid="subir">Subir</Button>
                  </div>
                  {open && (
                    <div ref={askRef} className="scroll-mb-28 scroll-mt-20 mt-2.5 flex flex-wrap items-center gap-2" data-testid="confirmar-subida">
                      <p className="text-[12.5px] text-text-body flex-1 min-w-[200px]">¿Subir a <b className="text-text-primary">{p.name}</b> al primer equipo por <b className="text-text-primary">{money(fee)}</b>? Se paga del presupuesto de fichajes ({money(c.transferBudget)}).</p>
                      <Button variant="secondary" size="sm" onClick={() => setAsking(null)}>Cancelar</Button>
                      <Button size="sm" onClick={() => promote(p)} data-testid="confirmar-subida-si">Subir por {money(fee)}</Button>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
        <div className="px-4 py-2.5 border-t border-border-default text-[11px] text-text-muted">Cada temporada llega una hornada nueva de canteranos y se marchan los que no has subido. Subir a uno al primer equipo cuesta dinero (más cuanto mejor es su media y, sobre todo, su potencial) y sale del presupuesto de fichajes. La mayoría son {country ? `de ${country}` : 'del país del club'}, pero alguno viene de fuera. Si te quedas con menos de 16 jugadores, suben solos y gratis los mejores.</div>
      </Card>
      {void openPlayer}
    </div>
  )
}

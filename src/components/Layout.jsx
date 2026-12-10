import { useState } from 'react'
import { useBackLayer } from '../lib/backstack'
import { useGame } from '../store'
import { tr } from '../lib/interfaceTranslations'
import { LEAGUES } from '../game/world/data'
import { Crest, Wordmark, BrandMark, cx, CalIcon, ChevronRight, ChevronDown, SunIcon, MoonIcon, BellIcon, MenuIcon, FastIcon, HomeIcon, UsersIcon, PitchIcon, TrophyIcon, XIcon, SwapIcon, ShieldIcon, ChartIcon, CoinIcon, SearchIcon, InboxIcon, BallIcon } from './ui'
import { fmtDateLong, fmtDateShort, fmtWeekday, capitalize } from '../game/utils'
import { transferWindowOpen, compName, roundLabel } from '../game/career'
import { fixtureTag } from './widgets'
import { CompLogo, useActiveCompKey } from './CompLogo'

const seasonLabel = (st) => (st ? `${st.seasonYear}/${String((st.seasonYear + 1) % 100).padStart(2, '0')}` : '2026/27')

export const NAV = [
  { id: 'inicio', label: 'Inicio', icon: HomeIcon },
  { id: 'plantilla', label: 'Plantilla', icon: UsersIcon },
  { id: 'alineacion', label: 'Alineación', icon: PitchIcon },
  { id: 'fichajes', label: 'Fichajes', icon: SwapIcon, items: [['fichajes/mercado', 'Mercado mundial'], ['fichajes/ojeo', 'Ojeo y seguimiento'], ['fichajes/ofertas', 'Ofertas'], ['fichajes/traspasos', 'Últimos traspasos']] },
  { id: 'competiciones', label: 'Competiciones', icon: TrophyIcon, items: [['competiciones/clasificacion', 'Clasificación'], ['competiciones/resultados', 'Jornadas'], ['competiciones/goleadores', 'Goleadores'], ['competiciones/estadisticas', 'Estadísticas'], ['competiciones/mundo', 'Todas las competiciones'], ['competiciones/coeficientes', 'Coeficientes UEFA']] },
  { id: 'calendario', label: 'Calendario', icon: CalIcon },
  { id: 'resultados', label: 'Resultados', icon: BallIcon },
  { id: 'instalaciones', label: 'Instalaciones', icon: ShieldIcon },
  { id: 'temporada', label: 'Temporada', icon: ChartIcon },
]

function ThemeToggle({ className }) {
  const { theme, toggleTheme } = useGame()
  return (
    <button type="button" onClick={toggleTheme} className={cx('w-9 h-9 inline-flex items-center justify-center rounded-full text-text-secondary hover:text-text-primary hover:bg-surface-700 transition-colors', className)} aria-label="Cambiar tema" title={theme === 'dark' ? 'Modo claro' : 'Modo oscuro'}>
      {theme === 'dark' ? <SunIcon className="w-[18px] h-[18px]" /> : <MoonIcon className="w-[18px] h-[18px]" />}
    </button>
  )
}

// Barra simple para la pantalla de nueva partida
export function AppBar() {
  const { state, navigate } = useGame()
  return (
    <div className="pt-[var(--top-inset)]"><div className="max-w-7xl mx-auto px-4 lg:px-8 h-16 flex items-center justify-between">
      <Wordmark size="sm" onClick={() => navigate(state ? 'inicio' : 'nueva')} />
      <div className="flex items-center gap-2">
        <span className="hidden md:inline-flex items-center gap-2 text-xs font-semibold text-text-secondary rounded-full border border-border-default px-3 h-8">Mundo · {LEAGUES.length} ligas · {seasonLabel(state)}</span>
        <ThemeToggle />
      </div>
    </div></div>
  )
}

// ───────────── Menú lateral (escritorio) ─────────────
export function Sidebar() {
  const { state, route, navigate, setModal, goSlots } = useGame()
  const [menu, setMenu] = useState(false)
  const club = state.clubs[state.clubId]
  const [top, sub] = route.path.split('/')
  const unread = state.inbox.filter((m) => !m.read).length
  const pendingOffers = (state.offersIn || []).filter((o) => !o.status || o.status === 'pending').length
  return (
    <aside className="hidden lg:flex fixed inset-y-0 left-0 z-40 w-[248px] flex-col bg-surface-800/70 glass border-r border-border-default">
      <div className="px-5 h-16 flex items-center"><Wordmark size="sm" onClick={() => navigate('inicio')} /></div>
      <button type="button" onClick={() => setModal({ type: 'club', clubId: club.id })} className="mx-3 rounded-2xl p-3 flex items-center gap-3 bg-surface-700/60 hover:bg-surface-700 border border-border-default text-left transition-colors">
        <Crest id={club.id} className="w-10 h-10" />
        <div className="min-w-0">
          <div className="font-heading font-bold text-[15px] text-text-primary leading-tight truncate">{club.name}</div>
          <div className="text-[11px] text-text-muted mt-0.5">Temporada {seasonLabel(state)}</div>
        </div>
      </button>
      <nav className="mt-4 px-3 flex-1 overflow-y-auto space-y-0.5 scrollbar-hide">
        {NAV.map((n) => {
          const active = top === n.id
          const Icon = n.icon
          const badge = n.id === 'fichajes' && pendingOffers > 0 ? pendingOffers : null
          return (
            <div key={n.id}>
              <button type="button" onClick={() => navigate(n.items ? n.items[0][0] : n.id)}
                className={cx('w-full flex items-center gap-3 px-3 h-10 rounded-xl text-[13.5px] font-semibold transition-colors',
                  active ? 'bg-accent/12 text-text-primary' : 'text-text-secondary hover:text-text-primary hover:bg-surface-700/70')}>
                <Icon className={cx('w-[18px] h-[18px]', active ? 'text-accent' : '')} />
                <span className="flex-1 text-left">{tr(n.label)}</span>
                {badge && <span className="min-w-5 h-5 px-1.5 rounded-full bg-accent-gold text-[#2b1b00] text-[10px] font-bold flex items-center justify-center">{badge}</span>}
                {n.items && <ChevronDown className={cx('w-3.5 h-3.5 transition-transform', active ? 'rotate-0 text-text-muted' : '-rotate-90 text-text-faint')} />}
              </button>
              {n.items && active && (
                <div className="ml-[22px] pl-4 border-l border-border-strong my-1 space-y-0.5">
                  {n.items.map(([id, label], i) => {
                    const on = (sub ? `${top}/${sub}` : i === 0 ? id : null) === id
                    return (
                      <button key={id} type="button" onClick={() => navigate(id)}
                        className={cx('w-full text-left px-3 h-8 rounded-lg text-[13px] transition-colors', on ? 'text-accent font-bold' : 'text-text-muted hover:text-text-primary font-medium')}>
                        {tr(label)}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
      </nav>
      <div className="p-3 border-t border-border-default space-y-1">
        <button type="button" onClick={() => setModal({ type: 'inbox' })} className="w-full flex items-center gap-3 px-3 h-10 rounded-xl text-[13.5px] font-semibold text-text-secondary hover:text-text-primary hover:bg-surface-700/70">
          <InboxIcon className="w-[18px] h-[18px]" /><span className="flex-1 text-left">{tr('Bandeja de entrada')}</span>
          {unread > 0 && <span className="min-w-5 h-5 px-1.5 rounded-full bg-accent text-on-accent text-[10px] font-bold flex items-center justify-center">{unread > 99 ? '99+' : unread}</span>}
        </button>
        <div className="relative flex items-center gap-1">
          <button type="button" onClick={() => setMenu((m) => !m)} className="flex-1 min-w-0 flex items-center gap-2.5 px-2 h-11 rounded-xl hover:bg-surface-700/70">
            <span className="w-8 h-8 rounded-full bg-surface-600 text-text-primary text-[11px] font-bold flex items-center justify-center shrink-0">{state.manager.name.slice(0, 2).toUpperCase()}</span>
            <span className="min-w-0 text-left">
              <span className="block text-[13px] font-semibold text-text-primary truncate">{state.manager.name}</span>
              <span className="block text-[11px] text-text-muted">{state.record.w}V · {state.record.d}E · {state.record.l}D</span>
            </span>
          </button>
          <ThemeToggle />
          {menu && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setMenu(false)} />
              <div className="absolute bottom-full left-0 right-0 z-50 mb-2 rounded-2xl shadow-2xl bg-surface-800 border border-border-strong p-1.5 animate-slide-up">
                <button type="button" className="block w-full text-left px-3 py-2 rounded-xl text-sm text-text-body hover:bg-surface-700" onClick={() => { setMenu(false); navigate('temporada') }}>{tr('Historial y temporada')}</button>
                <button type="button" className="block w-full text-left px-3 py-2 rounded-xl text-sm text-text-body hover:bg-surface-700" onClick={() => { setMenu(false); goSlots() }}>{tr('Cambiar de carrera')}</button>
                <button type="button" className="block w-full text-left px-3 py-2 rounded-xl text-sm text-accent-red hover:bg-surface-700" onClick={() => { setMenu(false); setModal({ type: 'confirmReset' }) }}>{tr('Nueva partida…')}</button>
              </div>
            </>
          )}
        </div>
      </div>
    </aside>
  )
}

// ───────────── Barra superior (fecha + siguiente partido) ─────────────
export function TopBar() {
  const { state, navigate, derived, continueGame, kickOff, setModal } = useGame()
  const club = state.clubs[state.clubId]
  const next = derived.next
  const unread = state.inbox.filter((m) => !m.read).length
  const lg = state.comps[club.league]
  const today = next && state.date >= next.date
  const windowOpen = transferWindowOpen(state)
  const activeKey = useActiveCompKey()
  return (
    <header className="sticky top-0 z-30 bg-surface-900/80 glass border-b border-border-default pt-[var(--top-inset)]">
      <div className="max-w-7xl mx-auto px-4 lg:px-8 h-16 flex items-center gap-3">
        <button type="button" onClick={() => navigate('inicio')} className="lg:hidden flex items-center gap-2.5 min-w-0" aria-label="Inicio">
          {/* escudo con el logo de la competición cuyos colores lleva ahora la interfaz (tu liga, la Champions…) */}
          <span className="relative shrink-0">
            <Crest id={club.id} className="w-8 h-8" />
            {activeKey && <CompLogo k={activeKey} className="absolute -bottom-1.5 -right-2 w-[18px] h-[18px]" />}
          </span>
          <span className="min-w-0 text-left">
            <span className="block font-heading font-bold text-[15px] max-[359px]:text-[14px] text-text-primary leading-tight truncate">{club.name}</span>
            <span className="block text-[11px] text-text-muted">{capitalize(fmtWeekday(state.date))} {fmtDateShort(state.date)}</span>
          </span>
        </button>
        <div className="hidden lg:flex items-center gap-3 min-w-0">
          <span className="inline-flex items-center gap-2 rounded-full bg-surface-800 border border-border-default pl-1.5 pr-3.5 h-9">
            <span className="w-6 h-6 rounded-full bg-accent/15 text-accent flex items-center justify-center"><CalIcon className="w-3.5 h-3.5" /></span>
            <span className="text-[13px] font-semibold text-text-primary whitespace-nowrap">{capitalize(fmtWeekday(state.date, false))}, {fmtDateLong(state.date)}</span>
          </span>
          <span className="inline-flex items-center gap-2 text-xs text-text-muted whitespace-nowrap truncate max-w-[260px]">{activeKey && <CompLogo k={activeKey} className="w-6 h-6" />}{lg ? lg.name : ''}</span>
          {windowOpen && <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-accent rounded-full bg-accent/10 px-2.5 h-6 whitespace-nowrap"><span className="w-1.5 h-1.5 rounded-full bg-accent animate-pulse" />Mercado abierto</span>}
        </div>
        <div className="ml-auto flex items-center gap-2 shrink-0">
          <button type="button" onClick={() => setModal({ type: 'inbox' })} className="lg:hidden relative w-10 h-10 inline-flex items-center justify-center rounded-full text-text-secondary hover:text-text-primary hover:bg-surface-700" aria-label="Bandeja de entrada">
            <BellIcon />
            {unread > 0 && <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-accent text-on-accent text-[9px] font-bold flex items-center justify-center">{unread > 9 ? '9+' : unread}</span>}
          </button>
          {next ? (
            <>
              <button type="button" onClick={() => setModal({ type: 'club', clubId: next.h === state.clubId ? next.a : next.h })} className="hidden md:inline-flex items-center gap-2 h-10 pl-1.5 pr-3.5 rounded-full bg-surface-800 border border-border-default hover:border-border-strong" title={`${compName(state, next.comp)} · ${roundLabel(state, next)}: ${state.clubs[next.h].name} – ${state.clubs[next.a].name}`}>
                <Crest id={next.h} className="w-7 h-7" />
                <span className="text-[11px] font-bold text-text-faint">–</span>
                <Crest id={next.a} className="w-7 h-7" />
                <span className="text-xs font-semibold text-text-secondary ml-1 whitespace-nowrap">{fixtureTag(state, next)} · {today ? 'Hoy' : fmtDateShort(next.date)}</span>
              </button>
              <button type="button" title="Simular partido" aria-label="Simular partido" onClick={() => { if (state.date < next.date) continueGame(); else kickOff('sim') }} className="hidden sm:inline-flex w-10 h-10 items-center justify-center rounded-full border border-border-strong bg-surface-800 text-text-secondary hover:text-text-primary">
                <FastIcon className="w-4 h-4" />
              </button>
              <button type="button" onClick={continueGame} className="inline-flex items-center gap-2 h-10 pl-4 pr-1.5 max-[359px]:pl-3.5 max-[359px]:pr-3.5 rounded-full bg-accent hover:bg-accent-strong text-on-accent font-bold text-[13px] whitespace-nowrap shadow-[0_8px_24px_-10px_var(--accent)] transition-colors">
                {today ? 'Jugar partido' : 'Continuar'}
                <span className="w-7 h-7 rounded-full bg-black/10 flex items-center justify-center max-[359px]:hidden"><ChevronRight className="w-4 h-4" /></span>
              </button>
            </>
          ) : !state.seasonOver ? (
            <button type="button" onClick={continueGame} title="Sin partidos a la vista: el resto de competiciones sigue en juego" className="inline-flex items-center gap-2 h-10 pl-4 pr-1.5 max-[359px]:pl-3.5 max-[359px]:pr-3.5 whitespace-nowrap rounded-full bg-accent hover:bg-accent-strong text-on-accent font-bold text-[13px] shadow-[0_8px_24px_-10px_var(--accent)] transition-colors">
              Continuar
              <span className="w-7 h-7 rounded-full bg-black/10 flex items-center justify-center max-[359px]:hidden"><ChevronRight className="w-4 h-4" /></span>
            </button>
          ) : (
            <button type="button" onClick={() => navigate('temporada')} className="inline-flex items-center h-10 px-4 max-[359px]:px-3 whitespace-nowrap rounded-full bg-accent-gold text-[#2b1b00] font-bold text-[13px] leading-tight text-center"><span>Resumen<span className="max-[379px]:hidden"> de temporada</span></span></button>
          )}
        </div>
      </div>
    </header>
  )
}

// ───────────── Navegación inferior (móvil) ─────────────
export function BottomNav() {
  const { route, navigate, setModal } = useGame()
  const top = route.path.split('/')[0]
  const items = [
    { id: 'inicio', label: 'Inicio', icon: HomeIcon },
    { id: 'plantilla', label: 'Plantilla', icon: UsersIcon },
    { id: 'alineacion', label: 'Once', icon: PitchIcon },
    { id: 'fichajes/mercado', key: 'fichajes', label: 'Fichajes', icon: SwapIcon },
    { id: 'competiciones/clasificacion', key: 'competiciones', label: 'Ligas', icon: TrophyIcon },
  ]
  return (
    <nav className="lg:hidden fixed bottom-3 inset-x-3 z-50 rounded-[22px] bg-surface-800/90 glass border border-border-strong shadow-[0_12px_40px_-12px_rgba(0,0,0,0.6)] mb-[env(safe-area-inset-bottom)]">
      <div className="grid grid-cols-6 px-1 py-1.5">
        {items.map((it) => {
          const active = top === (it.key || it.id)
          const Icon = it.icon
          return (
            <button key={it.id} type="button" onClick={() => navigate(it.id)} className="flex flex-col items-center gap-1 py-1 text-[10px] font-semibold">
              <span className={cx('h-7 w-12 max-[319px]:w-10 rounded-full flex items-center justify-center transition-colors', active ? 'bg-accent text-on-accent' : 'text-text-muted')}><Icon className="w-[18px] h-[18px]" /></span>
              <span className={active ? 'text-text-primary' : 'text-text-muted'}>{tr(it.label)}</span>
            </button>
          )
        })}
        <button type="button" onClick={() => setModal({ type: 'more' })} className="flex flex-col items-center gap-1 py-1 text-[10px] font-semibold text-text-muted">
          <span className="h-7 w-12 max-[319px]:w-10 rounded-full flex items-center justify-center"><MenuIcon className="w-[18px] h-[18px]" /></span>{tr('Más')}
        </button>
      </div>
    </nav>
  )
}

export function MoreSheet({ onClose }) {
  const { navigate, setModal, state, goSlots } = useGame()
  useBackLayer(true, onClose) // botón «atrás» del móvil: cierra el menú
  const go = (p) => { onClose(); navigate(p) }
  const links = [
    ['resultados', 'Resultados', BallIcon], ['instalaciones', 'Instalaciones', ShieldIcon], ['calendario', 'Calendario', CalIcon],
    ['fichajes/ojeo', 'Ojeo', SearchIcon], ['fichajes/ofertas', 'Ofertas', SwapIcon], ['competiciones/resultados', 'Jornadas', TrophyIcon], ['fichajes/traspasos', 'Traspasos', SwapIcon], ['competiciones/goleadores', 'Goleadores', ChartIcon], ['competiciones/mundo', 'Competiciones', TrophyIcon], ['competiciones/coeficientes', 'Coeficientes', ChartIcon], ['temporada', 'Temporada', ChartIcon],
  ]
  return (
    <div className="fixed inset-0 z-[70] lg:hidden">
      <div className="absolute inset-0 bg-overlay" onClick={onClose} />
      <div className="absolute bottom-0 inset-x-0 bg-surface-800 border-t border-border-strong rounded-t-3xl p-4 pb-8 animate-slide-up">
        <div className="mx-auto w-10 h-1 rounded-full bg-surface-600 mb-4" />
        <div className="flex items-center justify-between mb-3 px-1">
          <span className="font-heading text-base font-bold text-text-primary">{tr('Más opciones')}</span>
          <div className="flex items-center gap-1"><ThemeToggle /><button type="button" onClick={onClose} className="w-9 h-9 inline-flex items-center justify-center rounded-full text-text-muted hover:bg-surface-700" aria-label="Cerrar"><XIcon /></button></div>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {links.map(([p, l, Icon]) => (
            <button key={p} type="button" onClick={() => go(p)} className="rounded-2xl border border-border-default bg-surface-700/50 py-3 flex flex-col items-center gap-1.5 text-xs font-semibold text-text-body">
              <Icon className="w-5 h-5 text-text-secondary" />{tr(l)}
            </button>
          ))}
          <button type="button" onClick={() => { onClose(); setModal({ type: 'inbox' }) }} className="rounded-2xl border border-border-default bg-surface-700/50 py-3 flex flex-col items-center gap-1.5 text-xs font-semibold text-text-body"><InboxIcon className="w-5 h-5 text-text-secondary" />Bandeja</button>
          <button type="button" onClick={() => { onClose(); setModal({ type: 'backup' }) }} className="col-span-3 rounded-2xl border border-border-default bg-surface-700/50 py-3 text-xs font-semibold text-text-body" data-testid="more-backup">{tr('Copia de seguridad y ayuda')}</button>
          <button type="button" onClick={() => { onClose(); goSlots() }} className="col-span-3 rounded-2xl border border-border-default bg-surface-700/50 py-3 text-xs font-semibold text-text-body">{tr('Cambiar de carrera')}</button>
          <button type="button" onClick={() => { onClose(); setModal({ type: 'confirmReset' }) }} className="col-span-3 rounded-2xl border border-border-default bg-surface-700/50 py-3 text-xs font-semibold text-accent-red">Nueva partida…{state ? '' : ''}</button>
        </div>
      </div>
    </div>
  )
}

export function Toasts() {
  const { toasts } = useGame()
  return (
    <div className="fixed z-[90] bottom-24 lg:bottom-6 right-4 left-4 sm:left-auto flex flex-col gap-2 items-end pointer-events-none">
      {toasts.map((t) => (
        <div key={t.id} className="pointer-events-auto max-w-sm w-full sm:w-auto rounded-2xl border border-border-strong px-4 py-3 text-sm shadow-2xl animate-slide-up bg-surface-800 text-text-primary">
          <div className="flex gap-2.5 items-start">
            <span className={cx('mt-1 w-2 h-2 rounded-full shrink-0', t.kind === 'success' ? 'bg-accent-green' : t.kind === 'error' ? 'bg-accent-red' : t.kind === 'warn' ? 'bg-accent-gold' : 'bg-accent')} />
            <span>{t.text}</span>
          </div>
        </div>
      ))}
    </div>
  )
}

export function Footer() { return null }

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { fmtDateLong } from './game/utils'
import { useGame } from './store'
import Cover from './components/Cover'
import { AppBar, Sidebar, TopBar, BottomNav, Toasts, Footer, MoreSheet } from './components/Layout'
import NewGame from './pages/NewGame'
import Dashboard from './pages/Dashboard'
import Squad from './pages/Squad'
import Lineup from './pages/Lineup'
import LiveMatch from './pages/LiveMatch'
import Transfers from './pages/Transfers'
import Calendar from './pages/Calendar'
import Results from './pages/Results'
import Facilities from './pages/Facilities'
import Competition from './pages/Competition'
import Season from './pages/Season'
import PlayerModal from './modals/PlayerModal'
import PreMatchModal from './modals/PreMatchModal'
import MatchReportModal from './modals/MatchReportModal'
import TieModal from './modals/TieModal'
import NegotiationModal from './modals/NegotiationModal'
import { InboxModal, MessageModal, ConfirmResetModal, ClubModal } from './modals/Misc'
import { PalmaresModal } from './modals/PalmaresModal'
import BackupModal from './modals/BackupModal'
import UpdateBanner from './components/UpdateBanner'
import { ThemeController } from './components/CompLogo'
import { crashedBefore } from './lib/diag'
import SafeBoundary from './components/SafeBoundary'
import { seasonLabel } from './game/career'

function Modals() {
  const { modal, setModal } = useGame()
  if (!modal) return null
  const close = () => setModal(modal.back || null)
  switch (modal.type) {
    case 'player': return <PlayerModal pid={modal.pid} onClose={close} />
    case 'prematch': return <PreMatchModal fixtureId={modal.fixtureId} onClose={close} />
    case 'report': return <MatchReportModal key={`${modal.fixtureId}-${modal.tab || ''}`} fixtureId={modal.fixtureId} fresh={modal.fresh} back={modal.back} tab={modal.tab} scroll={modal.scroll} onClose={close} />
    case 'tie': return <TieModal key={modal.tieId} tieId={modal.tieId} back={modal.back} scroll={modal.scroll} onClose={close} />
    case 'negotiate': return <NegotiationModal {...modal} onClose={close} />
    case 'inbox': return <InboxModal onClose={close} />
    case 'message': return <MessageModal id={modal.id} onClose={close} />
    case 'confirmReset': return <ConfirmResetModal onClose={close} />
    case 'club': return <ClubModal clubId={modal.clubId} scroll={modal.scroll} onClose={close} />
    case 'palmares': return <PalmaresModal clubId={modal.clubId} onClose={close} onBack={modal.from === 'club' ? () => setModal({ type: 'club', clubId: modal.clubId }) : null} />
    case 'more': return <MoreSheet onClose={close} />
    case 'backup': return <BackupModal onClose={close} />
    default: return null
  }
}

// El aviso no desaparece hasta confirmar un guardado correcto, para que nadie cierre pensando que está a salvo.
function SaveWarning() {
  const { saveProblem, saveNow } = useGame()
  if (!saveProblem) return null
  return <div role="alert" data-testid="error-guardado" className="fixed z-[95] inset-x-3 top-3 rounded-2xl border border-accent-red bg-surface-800 px-4 py-3 shadow-2xl text-sm text-text-primary">
    <strong>No se ha podido guardar la partida.</strong> No cierres el juego. Comprueba el espacio y permisos del navegador o descarga una copia en Más → Copia de seguridad.
    <button type="button" className="ml-2 underline font-bold" onClick={() => saveNow()}>Reintentar</button>
  </div>
}

// Una pantalla que falla al dibujarse: aviso dentro de la página (la barra de arriba y el menú siguen funcionando) y, si la
// temporada ha terminado, el botón para empezar la siguiente (nunca te quedas sin poder avanzar)
function PageFallback({ error, retry }) {
  const { state, navigate, nextSeason, continueGame, busy } = useGame()
  const over = !!state?.seasonOver
  const next = state?.nextClub && state.clubs[state.nextClub]
  return (
    <div className="max-w-xl mx-auto px-4 py-10 text-center" data-testid="pantalla-reserva">
      <div className="text-3xl">⚠️</div>
      <h1 className="font-heading text-xl font-bold text-text-primary mt-2">Esta pantalla no se ha podido mostrar</h1>
      <p className="text-sm text-text-muted mt-1">Tu partida está guardada y puedes seguir jugando.</p>
      <p className="text-[11px] text-text-faint mt-2 break-words">{String(error?.message || error).slice(0, 160)}</p>
      <div className="mt-5 flex flex-col items-center gap-2.5">
        {over && (
          <button type="button" disabled={!!busy} onClick={nextSeason} data-testid="comenzar-temporada" className="h-11 px-6 rounded-full font-bold text-[14px] bg-accent-gold text-[#2b1b00] disabled:opacity-50">
            {next ? `Empezar en el ${next.name}` : `Comenzar temporada ${seasonLabel((state?.seasonYear || 2026) + 1)}`}
          </button>
        )}
        {!over && <button type="button" disabled={!!busy} onClick={continueGame} className="h-11 px-6 rounded-full font-bold text-[14px] bg-accent text-on-accent disabled:opacity-50">Continuar</button>}
        <button type="button" onClick={() => { retry(); navigate('inicio') }} className="h-10 px-5 rounded-full font-semibold text-[13px] bg-surface-700 text-text-primary border border-border-strong">Volver al inicio</button>
      </div>
    </div>
  )
}

// Si la pantalla del partido en directo falla, el partido se termina simulado (y se ve el resultado): nunca te quedas
// atascado en un partido
function LiveFallback() {
  const { finishLive, toast } = useGame()
  useEffect(() => {
    toast('El partido en directo ha fallado: se ha terminado simulado.', 'warn')
    const t = setTimeout(() => finishLive(), 50)
    return () => clearTimeout(t)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="min-h-dvh-safe flex items-center justify-center text-sm text-text-muted">Terminando el partido…</div>
}

// Cada suceso propio espera su turno y no se cierra solo: se conserva incluso si se vuelve a abrir la partida.
function ClubEventNotice() {
  const { state, actSync, saveNow, busy } = useGame()
  const [closing, setClosing] = useState(false)
  const event = state?.pendingClubEvents?.[0]
  if (!event || busy) return null
  const acknowledge = async () => {
    if (closing) return
    setClosing(true)
    try {
      actSync(s => { if (s.pendingClubEvents?.length) s.pendingClubEvents.shift() })
      await saveNow()
    } finally { setClosing(false) }
  }
  const node = <div className="fixed inset-0 z-[85] flex items-center justify-center bg-black/80 px-4" data-testid="aviso-suceso">
    <section role="dialog" aria-modal="true" aria-labelledby="suceso-titulo" className="w-full max-w-md rounded-3xl border border-border-strong bg-surface-800 p-6 shadow-2xl text-text-primary">
      <div className="text-xs font-bold uppercase tracking-widest text-accent">Actualidad de tu equipo</div>
      <div className="mt-2 text-xs text-text-muted">{fmtDateLong(event.date)} · {state.clubs[state.clubId]?.name}</div>
      <h2 id="suceso-titulo" className="mt-4 text-2xl font-heading font-bold">{event.title}</h2>
      <p className="mt-3 text-sm leading-relaxed text-text-body">{event.body}</p>
      <p className="mt-4 text-xs text-text-muted">Suceso ficticio de la partida. También puedes consultarlo en la bandeja de entrada.</p>
      <button type="button" disabled={closing} onClick={acknowledge} className="mt-6 w-full rounded-full bg-accent px-5 py-3 font-bold text-on-accent disabled:opacity-50">{closing ? 'Guardando…' : 'Entendido'}</button>
    </section>
  </div>
  const layer = typeof document !== 'undefined' && document.getElementById('mfc-layer')
  return layer ? createPortal(node, layer) : node
}

// Capa de espera mientras el motor trabaja (crear el mundo, simular jornadas, nueva temporada)
function BusyOverlay() {
  const { busy } = useGame()
  if (!busy) return null
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-surface-900/80" role="status" aria-live="polite">
      <div className="mx-6 max-w-sm rounded-2xl border border-border-strong bg-surface-800 px-6 py-5 text-center shadow-2xl">
        <div className="mx-auto mb-3 h-9 w-9 animate-spin rounded-full border-[3px] border-surface-600 border-t-accent" />
        <div className="font-heading text-sm font-semibold text-text-primary">{busy}</div>
      </div>
    </div>
  )
}

// Si Safari cerró la página de golpe (falta de memoria) y la ha vuelto a abrir, se avisa una vez de que la partida
// sigue desde el último guardado
function CrashNotice() {
  const { loaded, toast } = useGame()
  useEffect(() => {
    if (!loaded || !crashedBefore) return
    toast('El juego se cerró de golpe (el navegador se quedó sin memoria). Sigues desde el último guardado. Si pasa a menudo, cierra otras pestañas.', 'info')
  }, [loaded]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

const initialScreen = (() => { try { return sessionStorage.getItem('misterfc:screen') || 'cover' } catch { return 'cover' } })()
export default function App() {
  const { state, loaded, loadError, route, live, navigate } = useGame()
  useEffect(() => {
    if (!loaded || loadError) return
    if (!state && route.path !== 'nueva') navigate('nueva')
    if (state && route.path === 'nueva') navigate('inicio')
    if (route.path === 'partido' && !live && state) navigate('inicio')
  }, [state, loaded, route.path, live, navigate])

  if (!loaded) return (
    <div className="min-h-dvh-safe flex items-center justify-center">
      <div className="text-center"><div className="mx-auto mb-3 h-9 w-9 animate-spin rounded-full border-[3px] border-surface-600 border-t-accent" /><div className="text-sm text-text-muted">Cargando partida…</div></div>
    </div>
  )
  if (loadError) return <main role="alert" className="min-h-dvh-safe flex flex-col items-center justify-center px-6 text-center text-text-primary gap-4"><h1 className="text-xl font-bold">No se ha podido leer tu partida</h1><p className="max-w-md text-sm text-text-muted">No se ha borrado ninguna carrera. Comprueba los permisos de almacenamiento y vuelve a abrir el juego.</p><button className="rounded-full bg-accent text-on-accent px-6 py-3 font-bold" onClick={() => window.location.reload()}>Reintentar</button></main>
  if (initialScreen !== 'play') return <Cover initial={initialScreen === 'slots' ? 'slots' : 'cover'} />
  if (!state) return (<><ThemeController /><AppBar /><NewGame /><Footer /><Modals /><Toasts /><BusyOverlay /><ClubEventNotice /><SaveWarning /><UpdateBanner /><CrashNotice /></>)
  if (route.path === 'partido' && live) return (<><ThemeController /><SafeBoundary name="partido en directo" fallback={() => <LiveFallback />}><LiveMatch /></SafeBoundary><Modals /><Toasts /><BusyOverlay /><ClubEventNotice /><SaveWarning /></>)

  const [top, sub] = route.path.split('/')
  let page
  switch (top) {
    case 'plantilla': page = <Squad />; break
    case 'alineacion': page = <Lineup />; break
    case 'fichajes': page = <Transfers tab={sub || 'mercado'} />; break
    case 'calendario': page = <Calendar />; break
    case 'resultados': page = <Results />; break
    case 'instalaciones': page = <Facilities />; break
    case 'competiciones': page = <Competition tab={sub || 'clasificacion'} />; break
    case 'temporada': page = <Season />; break
    default: page = <Dashboard />
  }
  return (
    <div className="min-h-dvh-safe pb-[calc(6rem+env(safe-area-inset-bottom))] lg:pb-0 lg:pl-[248px]">
      <ThemeController />
      <Sidebar />
      <TopBar />
      <main className="text-text-body lg:[&>div]:px-8">
        <SafeBoundary resetKey={`${route.path}|${state.seasonYear}|${state.seasonOver ? 1 : 0}`} name={route.path} fallback={(err, retry) => <PageFallback error={err} retry={retry} />}>{page}</SafeBoundary>
      </main>
      <Footer />
      <BottomNav />
      <Modals />
      <Toasts />
      <BusyOverlay />
      <ClubEventNotice />
      <SaveWarning />
      <UpdateBanner />
      <CrashNotice />
    </div>
  )
}

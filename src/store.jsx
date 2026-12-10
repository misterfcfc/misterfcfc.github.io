import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import {
  SAVE_KEY, refreshBaseNames, fixPlayerBirths, addFreeAgents, ensureAcademy, newCareer, standings, currentTable, nextUserFixture, advanceUntilEvent, fixLineup, simulateFixture, createLiveMatch,
  playUserDay, startNextSeason, sameDayFixtures, leaguePos, ensureSeasonPrizes, ensurePreseason, unstickUserFixture, repairSeasonEnd,
  markExtraTimeGoals, capValues, upgradeAcademy,
} from './game/career'
import { simulateToEnd, matchResult } from './game/engine'
import { removeItem, setItem, getItem } from './lib/storage'
import { logEvent } from './lib/diag'
import { onGameIssue } from './game/issues'
import { idbGet, idbSet, idbDel, idbReadChecked, packState, unpackState } from './lib/save'
import { createSaveQueue } from './lib/saveQueue'
import { selectedSlot, selectSlot, slotKey } from './lib/slots'
import { pruneSeasonEvents } from './game/randomEvents'
import { exportSaveBlob, downloadBlob, saveFileName, readSaveFile } from './lib/backup'
import { onLayerEntry } from './lib/backstack'

// última vez que el jugador tocó la pantalla, pulsó una tecla o se desplazó (para no guardar justo entonces)
const lastInput = { t: 0 }
if (typeof window !== 'undefined') {
  const mark = () => { lastInput.t = Date.now() }
  for (const ev of ['pointerdown', 'touchstart', 'keydown', 'wheel', 'scroll']) window.addEventListener(ev, mark, { passive: true, capture: true })
}
import { ensureFacilities } from './game/facilities'
import { ensureNations } from './game/world/nations'
import { repairReserveLinks } from './game/world/reserveLinks'
import { repairKits } from './game/world/kitFixes'
import { repairPlayerNames } from './game/world/playerNameFixes'
import { addMissingSeasonComps, upgradeSeasonCups } from './game/world/season'
import { LEAGUES, CLUB_BASE, PLAYER_COUNT, releaseBasePlayers, basePlayersReleased } from './game/world/data'

const Ctx = createContext(null)

// pasos del juego que han fallado y se han saltado (para que la partida siga): quedan en el informe de errores
onGameIssue((label, e) => logEvent('aviso', `${label}: ${e?.message || e}`, { stack: e?.stack ? String(e.stack).slice(0, 600) : undefined }))
const errInfo = (e) => ({ stack: e?.stack ? String(e.stack).slice(0, 700) : undefined })

// Pone al día una partida guardada (de esta versión o de una anterior): así las actualizaciones del juego no rompen
// las partidas de nadie
function prepareSave(raw) {
  const s = unpackState(raw)
  if (!s || s.v !== 2) return null
  try { pruneSeasonEvents(s) } catch (e) { console.warn('Sucesos de temporada', e) }
  s.gameOver = null // ya no hay destituciones: las partidas en las que te habían echado siguen adelante
  try { repairKits(s) } catch (e) { console.warn('Equipaciones', e) }
  try { repairReserveLinks(s) } catch (e) { console.warn('Filiales', e) }
  try { refreshBaseNames(s) } catch { /* si algo falla, la partida se carga igual con los nombres guardados */ }
  try { repairPlayerNames(s) } catch (e) { console.warn('Nombres de jugadores', e) }
  try { fixPlayerBirths(s) } catch (e) { console.warn('Edades', e) }
  try { addFreeAgents(s) } catch { /* sin agentes libres nuevos: la partida se carga igual */ }
  try { ensureFacilities(s); ensureAcademy(s) } catch (e) { console.warn('Instalaciones', e) }
  // canteranos de este año hechos con la fórmula de antes (en los clubes modestos salían muy flojos): academy.js
  try { upgradeAcademy(s) } catch (e) { console.warn('Cantera', e) }
  try { ensureNations(s); addMissingSeasonComps(s) } catch (e) { console.warn('Selecciones y copas', e) }
  try { upgradeSeasonCups(s) } catch (e) { console.warn('Formato de las copas', e) }
  try { repairSeasonEnd(s) } catch (e) { console.warn('Cierre de temporada', e) }
  try { ensureSeasonPrizes(s) } catch (e) { console.warn('Premios de la temporada', e) }
  try { ensurePreseason(s) } catch (e) { console.warn('Pretemporada', e) }
  try { markExtraTimeGoals(s) } catch (e) { console.warn('Goles en la prórroga', e) }
  // precios de mercado: las partidas de antes tenían estrellas y jóvenes de 200 a 1.255 M (value.js)
  try { capValues(s) } catch (e) { console.warn('Valores de mercado', e) }
  return s
}
async function loadSave(key = SAVE_KEY) {
  try {
    removeItem('misterfc:career:v1') // partidas antiguas (solo LaLiga): incompatibles
    const raw = await idbGet(key)
    if (!raw) return null
    return prepareSave(raw)
  } catch (e) {
    try { logEvent('error', `Cargar la partida: ${e?.message || e}`, { stack: e?.stack ? String(e.stack).slice(0, 700) : undefined }) } catch { /* nada */ }
    return null
  }
}
// La primera vez que se guarda, se pide al navegador que no borre los datos del juego si le falta espacio
function askPersistence() {
  try {
    if (getItem('misterfc:persist')) return
    setItem('misterfc:persist', '1')
    navigator.storage?.persist?.().catch(() => {})
  } catch { /* navegador sin esta opción */ }
}

// ───────────── Router por hash ─────────────
function readHash() {
  let h = ''
  try { h = window.location.hash.replace(/^#\/?/, '') } catch { h = '' }
  const [path, q] = h.split('?')
  const params = Object.fromEntries(new URLSearchParams(q || ''))
  return { path: path || 'inicio', params }
}
const sameRoute = (a, b) => a.path === b.path && JSON.stringify(a.params) === JSON.stringify(b.params)
// Ejecuta fn en el siguiente hueco (para que antes se pinte la capa de espera). Si fn falla, la promesa falla también
// (antes se quedaba sin resolver y la pantalla de «Preparando…» no se quitaba nunca)
const later = (fn, ms = 30) => new Promise((resolve, reject) => setTimeout(() => { try { resolve(fn()) } catch (e) { reject(e) } }, ms))

export function GameProvider({ children }) {
  const [state, setState] = useState(null)
  const [screen, setScreen] = useState(() => { try { return sessionStorage.getItem('misterfc:screen') || 'cover' } catch { return 'cover' } })
  const [loaded, setLoaded] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [busy, setBusy] = useState(null)
  const [route, setRoute] = useState(readHash)
  const [theme, setTheme] = useState(() => (document.documentElement.classList.contains('light') ? 'light' : 'dark'))
  const [modal, setModal] = useState(null)
  const [toasts, setToasts] = useState([])
  const [live, setLive] = useState(null)
  const saveTimer = useRef(null)
  const [saveProblem, setSaveProblem] = useState(false)
  const [switchSaving, setSwitchSaving] = useState(false)
  const switchInFlight = useRef(false)
  const activeSlot = useRef(selectedSlot())
  const currentKey = () => slotKey(activeSlot.current)
  const saveQueue = useRef(null)
  if (!saveQueue.current) saveQueue.current = createSaveQueue(async (snapshot) => snapshot === null ? idbDel(currentKey()) : idbSet(currentKey(), snapshot))
  const stateRef = useRef(state)

  useEffect(() => {
    let alive = true
    // Portada y selector no necesitan reconstruir una carrera completa. Se carga solo después de elegir ranura.
    let screen = 'cover'
    try { screen = sessionStorage.getItem('misterfc:screen') || 'cover' } catch { /* portada */ }
    if (screen !== 'play') { setLoaded(true); return () => { alive = false } }
    idbReadChecked(currentKey()).then(({ ok, value }) => {
      if (!alive) return
      if (!ok) { setLoadError(true); setLoaded(true); return }
      try {
        const s = value ? prepareSave(value) : null
        if (value && !s) throw new Error('partida incompatible')
        if (s) { stateRef.current = s; setState({ ...s }); releaseBasePlayers() }
      } catch (e) { logEvent('error', `No se ha podido abrir la ranura: ${e?.message || e}`, errInfo(e)); setLoadError(true) }
      setLoaded(true)
    }).catch(() => { if (alive) { setLoadError(true); setLoaded(true) } })
    return () => { alive = false }
  }, [])

  useEffect(() => {
    const onHash = () => { const r = readHash(); setRoute((cur) => (sameRoute(cur, r) ? cur : r)) }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const pendingSave = useRef(undefined) // undefined = nada pendiente; null = borrar; objeto = estado a guardar
  // Si no se puede guardar (le falta espacio al aparato, el navegador no lo permite…) se avisa (una vez) y queda en el
  // informe de errores. Antes fallaba en silencio: al volver a abrir el juego se había perdido lo jugado y, por ejemplo,
  // se volvía una y otra vez al resumen de la temporada anterior
  const saveFail = useRef(false)
  const noteSave = (ok, where) => {
    setSaveProblem(!ok)
    if (ok) { saveFail.current = false; return }
    try { logEvent('error', `No se ha podido guardar la partida (${where})`) } catch { /* nada */ }
    if (saveFail.current) return
    saveFail.current = true
    try { toast('No se ha podido guardar. Comprueba el espacio y los permisos del navegador, y haz una copia en Más → Copia de seguridad.', 'error') } catch { /* nada */ }
  }
  const writeSave = useCallback((s) => {
    let snapshot
    try { snapshot = s ? structuredClone(packState(s)) : null }
    catch (e) { console.warn('No se pudo preparar el guardado', e); noteSave(false, `preparar: ${e?.message || e}`); return Promise.resolve(false) }
    return saveQueue.current(snapshot).then((ok) => {
      // No borrar la marca hasta que IndexedDB confirme la transacción; el estado puede haber cambiado mientras tanto.
      if (ok && pendingSave.current === s) pendingSave.current = undefined
      if (ok && s) askPersistence()
      noteSave(ok, 'guardado automático')
      return ok
    })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  // Se espera a la confirmación real de IndexedDB. Una escritura anterior se termina primero y no pisa esta copia.
  const saveNow = useCallback(async () => {
    clearTimeout(saveTimer.current)
    const pending = pendingSave.current
    const s = pending !== undefined ? pending : stateRef.current
    if (pending === undefined && !s) return true
    const ok = await writeSave(s)
    // Si falla, conservar el estado pendiente para volver a intentarlo, nunca darlo por guardado.
    if (!ok && pendingSave.current === undefined) pendingSave.current = stateRef.current || s
    return ok
  }, [writeSave])
  const persist = useCallback((s, delay = 2500) => {
    clearTimeout(saveTimer.current)
    pendingSave.current = s
    const t0 = Date.now()
    const arm = (ms) => {
      saveTimer.current = setTimeout(() => {
        if (pendingSave.current !== s) return
        if (Date.now() - lastInput.t < 1500 && Date.now() - t0 < 20000) { arm(700); return }
        const run = () => {
          if (pendingSave.current !== s) return
          writeSave(s).then((ok) => { if (!ok && pendingSave.current === s) arm(5000) })
        }
        if (typeof window !== 'undefined' && window.requestIdleCallback) window.requestIdleCallback(run, { timeout: 4000 })
        else run()
      }, ms)
    }
    arm(delay)
  }, [writeSave])
  // Protección adicional al salir; los puntos críticos ya se confirman antes de devolver el control al usuario.
  useEffect(() => {
    const flush = () => {
      if (pendingSave.current === undefined) return
      clearTimeout(saveTimer.current)
      writeSave(pendingSave.current)
    }
    const onVis = () => { if (document.visibilityState === 'hidden') flush() }
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('pagehide', flush)
    window.addEventListener('beforeunload', flush)
    return () => { document.removeEventListener('visibilitychange', onVis); window.removeEventListener('pagehide', flush); window.removeEventListener('beforeunload', flush) }
  }, [writeSave])

  const navigate = useCallback((path, params) => {
    const q = params ? '?' + new URLSearchParams(params).toString() : ''
    const next = { path: path || 'inicio', params: params ? Object.fromEntries(new URLSearchParams(params)) : {} }
    setRoute((cur) => (sameRoute(cur, next) ? cur : next))
    try {
      if (window.location.hash !== '#/' + path + q) {
        if (onLayerEntry()) window.history.replaceState(null, '', '#/' + path + q)
        else window.location.hash = '/' + path + q
      }
    } catch { /* entorno sin hash */ }
    try { window.scrollTo({ top: 0 }); document.getElementById('app-scroll')?.scrollTo({ top: 0 }) } catch { /* nada */ }
  }, [])

  const toast = useCallback((text, kind = 'info') => {
    const id = Math.random().toString(36).slice(2)
    setToasts((t) => [...t, { id, text, kind }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200)
  }, [])

  // Las mutaciones se aplican sobre el estado actual (sin clonar decenas de miles de jugadores en cada acción);
  // React recibe una copia superficial para volver a renderizar. Devuelve el resultado de fn.
  const actSync = useCallback((fn) => {
    const cur = stateRef.current
    if (!cur) return undefined
    const out = fn(cur)
    const next = { ...cur }
    stateRef.current = next
    setState(next)
    persist(next)
    return out
  }, [persist])
  const act = actSync

  const startCareer = useCallback(async (opts) => {
    setBusy(`Creando el mundo: ${LEAGUES.length} ligas, ${Object.values(CLUB_BASE).filter((c) => c.league).length.toLocaleString('es-ES')} clubes y ${PLAYER_COUNT.toLocaleString('es-ES')} jugadores…`)
    const s = await later(() => newCareer(opts), 60)
    releaseBasePlayers()
    stateRef.current = s
    setState({ ...s })
    persist(s)
    setBusy('Guardando tu nueva partida…')
    await saveNow()
    setBusy(null)
    navigate('inicio')
  }, [navigate, persist, saveNow])

  const deleteCareer = useCallback(async () => {
    setBusy('Borrando la partida…')
    clearTimeout(saveTimer.current)
    const ok = await writeSave(null)
    if (!ok) { setBusy(null); toast('No se ha podido borrar la partida. Vuelve a intentarlo.', 'error'); return }
    pendingSave.current = undefined
    stateRef.current = null
    if (basePlayersReleased()) { window.location.hash = '#/nueva'; window.location.reload(); return }
    setState(null)
    setLive(null)
    setModal(null)
    setBusy(null)
    navigate('nueva')
  }, [navigate, toast, writeSave])

  // Copia de seguridad: descarga la partida en un archivo .mfc / carga una partida desde un archivo
  const exportCareer = useCallback(async () => {
    const st = stateRef.current
    if (!st) return false
    setBusy('Preparando la copia de seguridad de tu partida…')
    try {
      const blob = await later(() => exportSaveBlob(st), 60)
      const name = saveFileName(st)
      downloadBlob(blob, name)
      toast(`Copia descargada: ${name} (${(blob.size / 1e6).toFixed(1).replace('.', ',')} MB)`, 'success')
      return true
    } catch (e) {
      toast(`No se ha podido crear la copia: ${e?.message || e}`, 'error')
      return false
    } finally { setBusy(null) }
  }, [toast])
  const importCareer = useCallback(async (file) => {
    if (!file) return false
    setBusy('Cargando la partida del archivo…')
    try {
      const raw = await readSaveFile(file)
      const s = await later(() => prepareSave(raw), 60)
      if (!s) throw new Error('la partida no es compatible con esta versión')
      clearTimeout(saveTimer.current)
      pendingSave.current = undefined
      stateRef.current = s
      setState({ ...s })
      setLive(null)
      setModal(null)
      pendingSave.current = s
      const saved = await saveNow()
      if (!saved) throw new Error('el navegador no ha podido guardar la copia importada; no cierres la página')
      releaseBasePlayers()
      navigate('inicio')
      toast(`Partida cargada: ${s.clubs[s.clubId]?.name || ''} · ${s.date.split('-').reverse().join('/')}`, 'success')
      return true
    } catch (e) {
      toast(`No se ha podido cargar la partida: ${e?.message || e}`, 'error')
      return false
    } finally { setBusy(null) }
  }, [navigate, toast, saveNow])

  const toggleTheme = useCallback(() => {
    const next = theme === 'dark' ? 'light' : 'dark'
    document.documentElement.classList.toggle('light', next === 'light')
    setItem('misterfc:theme', next)
    setTheme(next)
  }, [theme])

  // ───── Flujo de partido ─────
  const progressLock = useRef(false)
  const continueGame = useCallback(async () => {
    let st = stateRef.current
    if (!st || busy || progressLock.current) return
    if (st.seasonOver) { navigate('temporada'); return }
    progressLock.current = true
    try {
      // tu próximo partido con la fecha ya pasada sin jugar (antes «Continuar» no hacía nada): se pasa a hoy o al primer
      // día libre y se juega con normalidad
      const fx = nextUserFixture(st)
      if (fx && fx.date < st.date) actSync((s) => unstickUserFixture(s))
      st = stateRef.current
      const f0 = nextUserFixture(st)
      if (!f0 || st.date < f0.date) {
        setBusy('Simulando la jornada en todo el mundo…')
        // sin partidos tuyos a la vista se sigue hasta el final de la temporada (antes, como mucho 150 días por pulsación)
        for (let k = 0; k < 4; k++) {
          await later(() => actSync((s) => advanceUntilEvent(s)))
          const s2 = stateRef.current
          if (!s2 || s2.seasonOver || nextUserFixture(s2)) break
        }
      }
    } catch (e) {
      logEvent('error', `Continuar: ${e?.message || e}`, errInfo(e))
      toast('Algo ha fallado al simular los días. Vuelve a pulsar «Continuar».', 'error')
    } finally {
      if (pendingSave.current !== undefined) { setBusy('Guardando el progreso…'); await saveNow() }
      setBusy(null)
      progressLock.current = false
    }
    st = stateRef.current
    if (!st) return
    if (st.seasonOver) { navigate('temporada'); return }
    const f = nextUserFixture(st)
    if (f && f.date === st.date) setModal({ type: 'prematch', fixtureId: f.id })
  }, [actSync, navigate, busy, toast, saveNow])

  // Plan B si el partido no se puede jugar con el motor completo (un caso raro): se simula de forma sencilla y la partida
  // sigue (antes «Jugar» no hacía nada y no había manera de pasar de ese partido)
  const playFallback = useCallback(async (fixtureId, e) => {
    logEvent('error', `Jugar el partido: ${e?.message || e}`, errInfo(e))
    try { actSync((s) => playUserDay(s, fixtureId, undefined, {})) } catch (e2) { logEvent('error', `Plan B del partido: ${e2?.message || e2}`, errInfo(e2)) }
    if (pendingSave.current !== undefined) { setBusy('Guardando el resultado…'); await saveNow() }
    const f = stateRef.current?.fixtures.find((x) => x.id === fixtureId)
    if (f?.r) { toast('El partido se ha simulado de forma rápida.', 'warn'); setModal({ type: 'report', fixtureId, fresh: true }) }
    else if (stateRef.current?.seasonOver) navigate('temporada')
  }, [actSync, navigate, toast, saveNow])

  const kickOff = useCallback(async (mode) => {
    if (progressLock.current) return
    progressLock.current = true
    let fid = null
    try {
      const changes = actSync((s) => fixLineup(s))
      if (changes && changes.length) toast(`Alineación corregida: ${changes.join(', ')}`, 'warn')
      const st = stateRef.current
      const f = nextUserFixture(st)
      if (!f) return
      fid = f.id
      const others = {}
      for (const o of sameDayFixtures(st, f)) { try { others[o.id] = simulateFixture(st, o) } catch { /* ese partido se simula aparte */ } }
      const m = createLiveMatch(st, f)
      setModal(null)
      if (mode === 'sim') {
        m.sides[m.userSide].auto = true
        simulateToEnd(m)
        const res = matchResult(m)
        res.attendance = m.attendance
        actSync((s) => playUserDay(s, f.id, res, others))
        setBusy('Guardando el resultado…')
        await saveNow()
        setModal({ type: 'report', fixtureId: f.id, fresh: true })
        return
      }
      setLive({ m, fixtureId: f.id, others, startedAt: Date.now() })
      navigate('partido')
    } catch (e) {
      setModal(null)
      if (fid != null) await playFallback(fid, e)
      else { logEvent('error', `Jugar el partido: ${e?.message || e}`, errInfo(e)); toast('No se ha podido empezar el partido. Vuelve a intentarlo.', 'error') }
    } finally { setBusy(null); progressLock.current = false }
  }, [actSync, navigate, toast, playFallback, saveNow])

  const finishLive = useCallback(async () => {
    if (!live || progressLock.current) return
    progressLock.current = true
    const { m, others, fixtureId } = live
    try {
      if (!m.finished) { m.sides[m.userSide].auto = true; simulateToEnd(m) }
      const res = matchResult(m)
      res.attendance = m.attendance
      actSync((s) => playUserDay(s, fixtureId, res, others))
      setBusy('Guardando el resultado…')
      await saveNow()
    } catch (e) {
      setLive(null)
      navigate('inicio')
      await playFallback(fixtureId, e)
      setBusy(null); progressLock.current = false
      return
    }
    setBusy(null); progressLock.current = false
    setLive(null)
    const st = stateRef.current
    const f = st.fixtures.find((x) => x.id === fixtureId)
    navigate('inicio')
    // tras el partido: resultados de la jornada de su competición (el informe se abre en la pestaña «Jornada»;
    // al cerrarlo, si la temporada ha terminado, se pasa al resumen de la temporada)
    if (f?.r) setModal({ type: 'report', fixtureId, fresh: true })
    else if (st.seasonOver) navigate('temporada')
  }, [live, actSync, navigate, playFallback, saveNow])

  // Pasar a la temporada siguiente: tiene que funcionar SIEMPRE. Antes se guarda la partida tal cual está (punto de vuelta
  // seguro); si aun así algo fallara, se vuelve a esa partida guardada y se intenta otra vez
  const seasonLock = useRef(false)
  const nextSeason = useCallback(async () => {
    if (seasonLock.current || !stateRef.current?.seasonOver) return
    seasonLock.current = true
    setBusy('Preparando la nueva temporada: ascensos, descensos y sorteos… En algunos móviles tarda hasta un minuto.')
    let ok = false
    const year = stateRef.current.seasonYear
    // la partida guardada justo antes de pulsar (si es la misma temporada terminada)
    const restorePoint = async () => { const s = await loadSave(currentKey()); return s?.seasonOver && s.seasonYear === year ? s : null }
    try {
      // si quedaba algo por guardar (p. ej. el club elegido), se guarda ya: es el punto de vuelta si algo fallara
      if (pendingSave.current !== undefined && !(await saveNow())) { toast('No se ha podido guardar antes del cambio de temporada. Reinténtalo o haz una copia de seguridad.', 'error'); return }
      await later(() => actSync((s) => startNextSeason(s)), 60)
      ok = !!stateRef.current && !stateRef.current.seasonOver
    } catch (e) {
      logEvent('error', `Nueva temporada: ${e?.message || e}`, errInfo(e))
      // vuelta a la partida guardada y segundo intento; si tampoco sale, te quedas en el resumen con la partida guardada
      try {
        const s = await restorePoint()
        if (s) {
          stateRef.current = s
          try {
            await later(() => actSync((x) => startNextSeason(x)), 60)
            ok = !stateRef.current.seasonOver
          } catch (e2) {
            logEvent('error', `Nueva temporada (2.º intento): ${e2?.message || e2}`, errInfo(e2))
            const s2 = await restorePoint()
            if (s2) { stateRef.current = s2; setState({ ...s2 }) }
          }
        }
      } catch (e3) {
        logEvent('error', `Nueva temporada (vuelta atrás): ${e3?.message || e3}`, errInfo(e3))
      }
    } finally {
      // la temporada nueva se guarda en el acto: si se cierra la app justo después, al volver sigue en la nueva (antes se
      // guardaba unos segundos más tarde y, si daba tiempo a cerrarla, se volvía al resumen de la temporada anterior)
      if (ok) { try { setBusy('Guardando la nueva temporada…'); await saveNow() } catch { /* se guardará después, como siempre */ } }
      setBusy(null)
      seasonLock.current = false
    }
    if (ok) { navigate('inicio'); return }
    toast('No se ha podido preparar la nueva temporada. Tu partida está guardada: vuelve a pulsar el botón. Si se repite, copia el informe en «Más → Copia de seguridad» y mándaselo al creador del juego.', 'error')
  }, [actSync, navigate, saveNow, toast])

  // (cada dato por separado: si uno no se puede calcular con una partida concreta, la app sigue funcionando)
  const derived = useMemo(() => {
    if (!state) return null
    const tryOr = (label, fn, fb) => { try { return fn() } catch (e) { logEvent('aviso', `${label}: ${e?.message || e}`, errInfo(e)); return fb } }
    return {
      table: tryOr('clasificación', () => standings(state), []) || [],
      current: tryOr('clasificación actual', () => currentTable(state), null),
      next: tryOr('próximo partido', () => nextUserFixture(state), null),
      posOf: (id) => tryOr('puesto', () => leaguePos(state, id), null),
    }
  }, [state])

  // Al entrar desde una carrera, primero se confirma su guardado; nunca se cambia la clave con escrituras pendientes.
  const openSlot = async (n) => {
    if (n < 1 || n > 3 || !Number.isInteger(n) || switchInFlight.current) return false
    if (stateRef.current) {
      if (pendingSave.current !== undefined) return false
      if (!selectSlot(n)) return false
      if (n === activeSlot.current) { setScreen('play'); return true }
      // Al cambiar de mundo hay que recuperar la base de jugadores liberada para no mezclar carreras.
      window.location.hash = '#/inicio'
      window.location.reload()
      return true
    }
    try {
      const { ok, value } = await idbReadChecked(slotKey(n))
      if (!ok) return false
      const s = value ? await later(() => prepareSave(value), 20) : null
      if (value && !s) return false
      if (!selectSlot(n)) return false
      activeSlot.current = n
      if (s) { stateRef.current = s; setState({ ...s }); releaseBasePlayers() }
      navigate(s ? 'inicio' : 'nueva')
      setScreen('play')
      return true
    } catch (e) { logEvent('error', `Abrir carrera: ${e?.message || e}`, errInfo(e)); return false }
  }
  const goSlots = async () => {
    if (busy || switchInFlight.current) return
    try {
      // Verificar primero que el navegador permite recordar el cambio, sin abandonar aún la carrera.
      const test = sessionStorage.getItem('misterfc:screen')
      sessionStorage.setItem('misterfc:screen', test || 'play')
    } catch { toast('No se pueden cambiar las ranuras en este navegador.', 'error'); return }
    const dirty = pendingSave.current !== undefined
    switchInFlight.current = dirty
    setSwitchSaving(dirty)
    setScreen('slots') // mostrar el selector sin recargar ni reconstruir el mundo
    if (dirty) {
      // Dar tiempo a pintar el aviso antes de empaquetar la partida; ninguna ranura se puede abrir hasta confirmar.
      await later(() => null, 40)
      const ok = await saveNow()
      switchInFlight.current = false
      setSwitchSaving(false)
      if (!ok) {
        setScreen('play')
        toast('No se ha podido guardar la carrera. No se ha cambiado de partida; revisa el aviso de guardado.', 'error')
        return
      }
    }
    try { sessionStorage.setItem('misterfc:screen', 'slots') } catch {
      setScreen('play'); toast('No se pueden cambiar las ranuras en este navegador.', 'error')
    }
  }
  const value = {
    activeSlot: activeSlot.current, screen, openSlot, goSlots, switchSaving, state, loaded, loadError, busy, saveProblem, act, actSync, startCareer, deleteCareer, route, navigate, theme, toggleTheme,
    modal, setModal, openPlayer: (pid) => setModal({ type: 'player', pid }), toast, toasts,
    continueGame, kickOff, live, setLive, finishLive, derived, nextSeason, saveNow, exportCareer, importCareer,
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export const useGame = () => useContext(Ctx)

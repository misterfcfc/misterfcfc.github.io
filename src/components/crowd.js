// ───────────── Sonido de la afición del partido en directo ─────────────
// Grabaciones reales con licencia CC0 (estadio Millerntor del FC St. Pauli y una grada grabada para la GSC 2024; ver
// scripts/build_sounds.py). Los MP3 van dentro del juego, así que funciona sin conexión. Todo gira alrededor de la
// afición del equipo de CASA:
//   · ambiente de estadio en bucle durante el partido (murmullo en el descanso)
//   · gol del local → la grada lo celebra · ocasión clara del local que se va cerca → «¡uyyy!»
//   · ocasión clara del visitante → silbidos · gol del visitante → la grada enmudece
//
// Para que se oiga en cualquier sitio:
//   · los MP3 se decodifican a mano desde el data URI (el index.html los lleva dentro): sin fetch(), que en vistas
//     previas sin red o con una CSP estricta falla y deja el partido en silencio;
//   · el audio se desbloquea dentro de un toque (los navegadores no dejan sonar nada antes) y, si el contexto se queda
//     parado, el partido muestra «Toca para activar el sonido»;
//   · iPhone/iPad: el audio web se calla con el interruptor de silencio. Con navigator.audioSession = 'playback'
//     (iOS 17+) y un <audio> silencioso en bucle la página pasa a reproducir «multimedia» y suena igualmente;
//   · navegadores sin Web Audio (o que no decodifican los MP3): elementos <audio>.
import ambUrl from '../assets/sound/amb.mp3'
import goal1Url from '../assets/sound/goal1.mp3'
import goal2Url from '../assets/sound/goal2.mp3'
import ooh1Url from '../assets/sound/ooh1.mp3'
import ooh2Url from '../assets/sound/ooh2.mp3'
import ooh3Url from '../assets/sound/ooh3.mp3'
import riseUrl from '../assets/sound/rise.mp3'
import whistleUrl from '../assets/sound/whistle.mp3'
import refstartUrl from '../assets/sound/refstart.mp3'
import refhalfUrl from '../assets/sound/refhalf.mp3'
import refendUrl from '../assets/sound/refend.mp3'
import endwinUrl from '../assets/sound/endwin.mp3'
import META from '../assets/sound/sounds.json'

const URLS = { amb: ambUrl, goal1: goal1Url, goal2: goal2Url, ooh1: ooh1Url, ooh2: ooh2Url, ooh3: ooh3Url, rise: riseUrl, whistle: whistleUrl, refstart: refstartUrl, refhalf: refhalfUrl, refend: refendUrl, endwin: endwinUrl }
const AMB = 0.8        // ambiente durante el juego
const AMB_HALF = 0.3   // descanso: murmullo
const AMB_DUCK = 0.3   // por debajo de la celebración de un gol
const AMB_HUSH = 0.12  // gol del visitante: la grada se queda callada
const BOOST = 1.7      // ganancia general (con compresor: suena fuerte sin saturar en el altavoz del móvil)

const W = typeof window !== 'undefined' ? window : null
const IOS = !!W && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))

let ctx = null, master = null, ambBus = null, fxBus = null, ambSrc = null, cur = null, analyser = null
let mode = 'webaudio'  // 'element' si no hay Web Audio o no decodifica los MP3
let enabled = true     // sonido activado por el usuario
let held = false       // partido en pausa: el audio queda suspendido
let live = false       // hay un partido en directo abierto
let matchEpoch = 0     // invalida sonidos pendientes al cerrar el partido
let level = AMB        // nivel del ambiente según la fase (al que se vuelve tras un gol)
let loading = null, loadErr = 0
const buf = {}
const bufLoads = {}

// registro de reacciones (lo leen las pruebas automáticas)
export const crowdLog = []
const log = (s, home) => { crowdLog.push({ s, home, t: Date.now() }); if (crowdLog.length > 400) crowdLog.shift() }

// ── bytes de cada sonido ──
function dataUriBytes(u) {
  const i = u.indexOf(',')
  const head = u.slice(5, i), body = u.slice(i + 1)
  if (!/;base64/i.test(head)) return new TextEncoder().encode(decodeURIComponent(body)).buffer
  const bin = atob(body)
  const out = new Uint8Array(bin.length)
  for (let k = 0; k < bin.length; k++) out[k] = bin.charCodeAt(k)
  return out.buffer
}
function xhrBytes(u) {
  return new Promise((res, rej) => {
    const x = new XMLHttpRequest()
    x.open('GET', u)
    x.responseType = 'arraybuffer'
    x.onload = () => (x.status && x.status >= 400 ? rej(new Error('HTTP ' + x.status)) : res(x.response))
    x.onerror = () => rej(new Error('xhr'))
    x.send()
  })
}
async function bytes(u) {
  if (u.startsWith('data:')) return dataUriBytes(u)
  try {
    const r = await fetch(u)
    if (!r.ok) throw new Error('HTTP ' + r.status)
    return await r.arrayBuffer()
  } catch {
    return xhrBytes(u)
  }
}

// ── iPhone/iPad: que el interruptor de silencio no calle el partido ──
let silentEl = null
function silentWav() {
  const n = 1600 // 0,2 s de silencio (8 kHz, 8 bits)
  const b = new Uint8Array(44 + n), v = new DataView(b.buffer)
  const s = (o, t) => { for (let i = 0; i < t.length; i++) b[o + i] = t.charCodeAt(i) }
  s(0, 'RIFF'); v.setUint32(4, 36 + n, true); s(8, 'WAVE'); s(12, 'fmt ')
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true)
  v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); s(36, 'data'); v.setUint32(40, n, true)
  b.fill(128, 44)
  let bin = ''
  for (let i = 0; i < b.length; i++) bin += String.fromCharCode(b[i])
  return 'data:audio/wav;base64,' + btoa(bin)
}
function mediaSession(on) {
  if (!W) return
  try { if (on && navigator.audioSession) navigator.audioSession.type = 'playback' } catch { /* no disponible */ }
  if (!IOS) return
  if (!on) { if (silentEl) silentEl.pause(); return }
  if (!silentEl) {
    silentEl = document.createElement('audio')
    silentEl.src = silentWav()
    silentEl.loop = true
    silentEl.preload = 'auto'
    silentEl.setAttribute('playsinline', '')
    silentEl.setAttribute('x-webkit-airplay', 'deny')
    silentEl.disableRemotePlayback = true
  }
  if (silentEl.paused) silentEl.play().catch(() => {})
}

// ── Web Audio ──
function ac() {
  if (ctx) return ctx
  const AC = W && (W.AudioContext || W.webkitAudioContext)
  if (!AC) return null
  // 'interactive': la menor latencia posible, para que la grada reaccione en el mismo instante que el tiro (con 'playback'
  // algunos Android añaden medio segundo de retraso)
  try { ctx = new AC({ latencyHint: 'interactive' }) } catch { try { ctx = new AC() } catch { return null } }
  const comp = ctx.createDynamicsCompressor()
  comp.threshold.value = -14; comp.knee.value = 8; comp.ratio.value = 5; comp.attack.value = 0.008; comp.release.value = 0.3
  comp.connect(ctx.destination)
  master = ctx.createGain(); master.gain.value = enabled ? BOOST : 0; master.connect(comp)
  ambBus = ctx.createGain(); ambBus.gain.value = 0; ambBus.connect(master)
  fxBus = ctx.createGain(); fxBus.gain.value = 1; fxBus.connect(master)
  ctx.onstatechange = notify
  return ctx
}
// decodeAudioData con promesa o con callbacks (Safari antiguo)
function decode(ab) {
  return new Promise((res, rej) => {
    const p = ctx.decodeAudioData(ab, res, rej)
    if (p && typeof p.then === 'function') p.then(res, rej)
  })
}
function load() {
  if (mode === 'element') return Promise.resolve()
  if (loading || !ac()) return loading || Promise.resolve()
  loading = Promise.all(Object.entries(URLS).map(([k, u]) => {
    const task = bytes(u).then(decode).then((b) => { buf[k] = b }).catch(() => { loadErr++ })
    bufLoads[k] = task
    return task
  }))
    .then(() => { if (!buf.amb) switchToElements(); notify() })
  return loading
}
function resume() {
  if (!ctx || held) return
  if (ctx.state !== 'running') ctx.resume().then(notify, () => {})
}
// los navegadores solo dejan sonar el audio tras un toque o una tecla: se crea y se reanuda en el primero que llegue
export function unlockCrowd() {
  if (!W) return
  mediaSession(true)
  if (mode === 'element') { if (live && !held && enabled && EL.amb && EL.amb.paused) EL.amb.play().then(notify, () => {}); return }
  const c = ac()
  if (!c) { switchToElements(); return }
  if (c.state !== 'running' && !held) {
    c.resume().then(notify, () => {})
    // iOS antiguos: además hay que arrancar un sonido dentro del propio toque
    try { const s = c.createBufferSource(); s.buffer = c.createBuffer(1, 1, 22050); s.connect(c.destination); s.start(0) } catch { /* nada */ }
  }
  load()
}
if (W) {
  const onGesture = () => { if (live && enabled) unlockCrowd() }
  for (const ev of ['pointerdown', 'touchend', 'mousedown', 'click', 'keydown']) W.addEventListener(ev, onGesture, { passive: true, capture: true })
  // al volver a la app (iOS deja el contexto «interrumpido»): se intenta seguir; si no se puede, aviso para tocar
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && live && enabled && !held) resume(); notify() })
}

function ramp(param, v, t) {
  const now = ctx.currentTime
  param.cancelScheduledValues(now)
  param.setValueAtTime(param.value, now)
  param.linearRampToValueAtTime(v, now + Math.max(0.02, t))
}

// ── reserva sin Web Audio: elementos <audio> (sin fundidos finos) ──
const EL = { amb: null, cur: null, timer: null }
const vol = (v) => Math.max(0, Math.min(1, v))
function switchToElements() {
  if (mode === 'element') return
  mode = 'element'
  if (ambSrc) { try { ambSrc.stop() } catch { /* ya parado */ } ambSrc = null }
  if (live) elStartAmb()
  notify()
}
function elStartAmb() {
  if (EL.amb) return
  const a = new Audio(URLS.amb)
  a.loop = true
  a.volume = vol(level * 0.9)
  a.muted = !enabled
  a.onplaying = notify
  a.onpause = notify
  a.play().catch(() => {})
  EL.amb = a
}
function elPlay(name, gain) {
  if (!enabled) return
  if (EL.cur) EL.cur.pause()
  const a = new Audio(URLS[name])
  a.volume = vol(gain)
  try { a.currentTime = START[name] || 0 } catch { /* algunos navegadores no dejan saltar antes de cargar */ }
  a.play().catch(() => {})
  EL.cur = a
}
function elDip(to, hold) {
  if (!EL.amb) return
  clearTimeout(EL.timer)
  EL.amb.volume = vol(to * 0.9)
  EL.timer = setTimeout(() => { if (EL.amb) EL.amb.volume = vol(level * 0.9) }, hold * 1000)
}

function setAmb(v, t = 1) {
  level = v
  if (mode === 'element') { if (EL.amb) EL.amb.volume = vol(v * 0.9) } else if (ctx) ramp(ambBus.gain, v, t)
}
async function startAmb() {
  if (mode === 'element') { elStartAmb(); return }
  await load()
  if (mode === 'element') { elStartAmb(); return }
  if (!ctx || ambSrc || !buf.amb || !live) return
  const s = ctx.createBufferSource()
  s.buffer = buf.amb
  s.loop = true
  s.loopStart = META.loopStart
  s.loopEnd = META.loopEnd
  s.connect(ambBus)
  s.start(0, META.loopStart + Math.random() * (META.loopEnd - META.loopStart - 1)) // cada partido empieza en otro punto
  ambSrc = s
}
function stopCur(t = 0.25) {
  if (mode === 'element') { if (EL.cur) { EL.cur.pause(); EL.cur = null } return }
  if (!cur || !ctx) return
  const it = cur
  cur = null
  ramp(it.g.gain, 0, t)
  try { it.src.stop(ctx.currentTime + t + 0.05) } catch { /* ya parado */ }
}
// Dónde empieza de verdad cada reacción (s). Las grabaciones arrancan con silencio o con la grada creciendo poco a poco:
// el gol llegaba a medio volumen ~1 s después del tiro y el «uyyy» casi 2 s después. Se reproducen desde el punto en que
// ya suenan a -8 dB de su máximo (medido con decodeAudioData), así la grada responde en el instante del resultado.
// La subida de la grada en una ocasión del local se adelanta para que llegue a lo más alto justo cuando se tira.
const START = { goal1: 0.68, goal2: 0.48, ooh1: 1.76, ooh2: 0.92, ooh3: 0.68, whistle: 0.18, rise: 1.65 }
// una reacción cada vez: la nueva funde la anterior
function play(name, gain, fade = 0.25) {
  if (!enabled) return
  if (mode === 'element') { elPlay(name, gain); return }
  if (!ctx || !buf[name]) return
  stopCur(fade)
  const src = ctx.createBufferSource()
  src.buffer = buf[name]
  const g = ctx.createGain()
  const now = ctx.currentTime
  g.gain.setValueAtTime(0, now)
  g.gain.linearRampToValueAtTime(gain, now + 0.04) // entrada de 40 ms: sin chasquido al empezar a mitad de la grabación
  src.connect(g)
  g.connect(fxBus)
  src.start(now, Math.min(START[name] || 0, Math.max(0, src.buffer.duration - 0.5)))
  const it = { src, g, name }
  cur = it
  src.onended = () => { if (cur === it) cur = null }
}
const pick = (...names) => names[Math.floor(Math.random() * names.length)]
// la grada baja el ambiente mientras celebra (o se queda callada) y luego vuelve poco a poco
function dip(to, hold, back) {
  if (mode === 'element') { elDip(to, hold + back / 2); return }
  if (!ctx) return
  const g = ambBus.gain, now = ctx.currentTime
  g.cancelScheduledValues(now)
  g.setValueAtTime(g.value, now)
  g.linearRampToValueAtTime(to, now + 0.3)
  g.setValueAtTime(to, now + hold)
  g.linearRampToValueAtTime(level, now + hold + back)
}

// ── estado para la interfaz: 'on' suena · 'locked' hace falta un toque · 'off' silenciado por el usuario ──
const subs = new Set()
export function crowdStatus() {
  if (!enabled) return 'off'
  if (mode === 'element') return EL.amb && EL.amb.paused && live && !held ? 'locked' : 'on'
  if (!live || held) return 'on' // sin partido en directo (o en pausa) no hay nada que desbloquear
  if (!ctx) return 'locked'
  return ctx.state === 'running' ? 'on' : 'locked'
}
function notify() { const s = crowdStatus(); subs.forEach((f) => f(s)) }
export function onCrowdStatus(f) { subs.add(f); f(crowdStatus()); return () => subs.delete(f) }

export const crowd = {
  // al abrir el directo: el ambiente sube poco a poco
  start() {
    live = true
    held = false
    level = AMB
    if (enabled) unlockCrowd()
    startAmb().then(() => { if (level === AMB) setAmb(AMB, 2.5); notify() })
    notify()
  },
  // al salir del directo: todo fuera y el audio en reposo (ahorra batería)
  stop() {
    live = false
    matchEpoch++
    if (mode === 'element') {
      stopCur()
      if (EL.amb) { EL.amb.pause(); EL.amb = null }
    } else if (ctx) {
      stopCur(0.5)
      setAmb(0, 0.6)
      const s = ambSrc
      ambSrc = null
      if (s) { try { s.stop(ctx.currentTime + 0.7) } catch { /* ya parado */ } }
      const c = ctx
      setTimeout(() => { if (!live && c.state === 'running') c.suspend().catch(() => {}) }, 900)
    }
    mediaSession(false)
    notify()
  },
  enable(v) {
    enabled = v
    if (mode === 'element') {
      if (EL.amb) EL.amb.muted = !v
      if (!v) stopCur()
    } else if (ctx) {
      if (!v) stopCur(0.2)
      ramp(master.gain, v ? BOOST : 0, 0.25)
    }
    if (v && live) unlockCrowd()
    notify()
  },
  // pausa del partido: todo el audio se detiene donde está
  hold(v) {
    held = v
    if (mode === 'element') {
      if (v) { if (EL.amb) EL.amb.pause(); if (EL.cur) EL.cur.pause() } else if (live && enabled) { if (EL.amb) EL.amb.play().catch(() => {}); if (EL.cur) EL.cur.play().catch(() => {}) }
    } else if (ctx) {
      if (v) ctx.suspend().then(notify, () => {})
      else ctx.resume().then(notify, () => {})
    }
    notify()
  },
  // Un único pitido del árbitro al saque inicial; nunca se recupera tarde al reactivar el sonido.
  kickoff() {
    if (!live || !enabled || held) return
    const epoch = matchEpoch, at = Date.now()
    const sound = () => {
      if (!live || !enabled || held || epoch !== matchEpoch || Date.now() - at > 1500) return
      if (mode !== 'element' && (!ctx || ctx.state !== 'running' || !buf.refstart)) return
      log('ref-start', null)
      play('refstart', 0.9, 0.1)
    }
    if (mode === 'element' || buf.refstart) sound()
    else { load(); (bufLoads.refstart || Promise.resolve()).then(sound) }
  },
  // fase del partido: 'play' (en juego) · 'half' (descanso)
  phase(p) {
    if (p === 'half') { log('ref-half', null); play('refhalf', 0.9, 0.2); setAmb(AMB_HALF, 3) } else setAmb(AMB, 2)
  },
  // empieza una ocasión clara: la grada se levanta si es del local; si es del visitante, silba
  chance(home) {
    log(home ? 'rise' : 'whistle', home)
    if (home) play('rise', 0.95, 0.15)
    else play('whistle', 0.95, 0.2)
  },
  goal(home) {
    log(home ? 'goal' : 'hush', home)
    if (home) { play(pick('goal1', 'goal2'), 1.65, 0.12); dip(AMB_DUCK, 7.5, 2.5) } else { stopCur(0.35); dip(AMB_HUSH, 3.5, 8) }
  },
  // la ocasión se va fuera, al palo o la para el portero
  miss(home) {
    log(home ? 'ooh' : 'calm', home)
    if (home) { play(pick('ooh1', 'ooh2', 'ooh3'), 1.65, 0.12); dip(0.42, 3.5, 2) }
    else stopCur(0.9)
  },
  // el VAR anula un gol: pitada si era del local, celebración si era del visitante
  annulled(homeGoal) {
    log(homeGoal ? 'whistle' : 'goal', homeGoal)
    if (homeGoal) play('whistle', 1, 0.2)
    else { play(pick('goal1', 'goal2'), 0.9, 0.2); dip(AMB_DUCK, 5, 2.5) }
  },
  // final: tres pitidos; después aplausos de una grada numerosa solo si gana el local
  fullTime(res) {
    log('end-' + res, null)
    play(res === 'win' ? 'endwin' : 'refend', 1.0, 0.3)
    setAmb(0, 7)
  },
}

// ganchos para las pruebas automáticas
if (W) {
  W.__crowdLog = crowdLog
  W.__crowdInfo = () => ({
    mode, state: ctx ? ctx.state : 'none', status: crowdStatus(), loaded: Object.keys(buf).sort(), loadErr, amb: mode === 'element' ? !!EL.amb : !!ambSrc,
    enabled, held, live, ios: IOS, session: (navigator.audioSession && navigator.audioSession.type) || null, ambGain: ambBus ? ambBus.gain.value : 0, playing: cur ? cur.name : null,
  })
  // simula un navegador que aún no ha dejado sonar el audio (para probar el aviso «Toca para activar el sonido»)
  W.__crowdSuspend = () => (ctx ? ctx.suspend().then(() => { notify(); return ctx.state }) : Promise.resolve('none'))
  // nivel real a la salida (RMS en dBFS durante ms milisegundos): demuestra que suena algo
  W.__crowdLevel = (ms = 1000) => new Promise((res) => {
    if (!ctx || !master) { res(null); return }
    if (!analyser) { analyser = ctx.createAnalyser(); analyser.fftSize = 2048; master.connect(analyser) }
    const a = new Float32Array(analyser.fftSize)
    let sum = 0, n = 0
    const t0 = performance.now()
    const tick = () => {
      analyser.getFloatTimeDomainData(a)
      for (let i = 0; i < a.length; i++) sum += a[i] * a[i]
      n += a.length
      if (performance.now() - t0 < ms) setTimeout(tick, 40)
      else res(n ? +(10 * Math.log10(sum / n + 1e-12)).toFixed(1) : null)
    }
    tick()
  })
}

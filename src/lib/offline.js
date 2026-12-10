// Jugar sin conexión (versión web; el trabajo lo hace web/sw.js). Cuando el juego lleva unos segundos funcionando, se
// le pide al service worker que guarde esta versión (index.html y los datos que ha cargado) para poder abrirla sin
// internet. Contesta con «mfc-offline» y se apunta en localStorage: lo enseña «Copia de seguridad y ayuda».
import { BUILD } from './backup'

const KEY = 'misterfc:offline'
export const OFFLINE_EVENT = 'mfc-offline'

export function offlineSupported() {
  try {
    return BUILD !== 'dev' && BUILD !== 'local' && /^https?:$/.test(location.protocol) && 'serviceWorker' in navigator && 'caches' in window
  } catch { return false }
}

// estado de ESTA versión: null (todavía no) o { ok, build, error }
export function offlineStatus() {
  try {
    const j = JSON.parse(localStorage.getItem(KEY) || 'null')
    return j && j.build === BUILD ? j : null
  } catch { return null }
}

export function startOffline() {
  if (!offlineSupported()) return
  const sw = navigator.serviceWorker
  sw.addEventListener('message', (e) => {
    const d = e.data
    if (!d || d.type !== 'mfc-offline' || d.build !== BUILD) return
    try { localStorage.setItem(KEY, JSON.stringify({ build: d.build, ok: !!d.ok, error: d.error || '', at: Date.now() })) } catch { /* sin espacio */ }
    try { window.dispatchEvent(new Event(OFFLINE_EVENT)) } catch { /* nada */ }
  })
  try { sw.startMessages?.() } catch { /* nada */ }
  // dirección con la que se abrió esta versión (main.jsx quita luego el «?v=…» de la barra)
  let page = location.href
  try { page = performance.getEntriesByType('navigation')[0]?.name || page } catch { /* nada */ }
  page = String(page).split('#')[0]
  const data = (globalThis.__mfcFiles || []).slice()
  if (!data.length) return
  setTimeout(() => {
    Promise.allSettled(globalThis.__mfcAssetPromises || []).then(() => sw.ready).then((reg) => {
      const w = sw.controller || reg.active
      if (w) w.postMessage({ type: 'mfc-ready', build: BUILD, page, data })
    }).catch(() => {})
  }, 3000)
  // con el icono en la pantalla de inicio: pedir al sistema que no borre los datos (la partida y la copia del juego).
  // Firefox lo pregunta con una ventana: ahí no se pide solo (se puede desde «Copia de seguridad y ayuda»)
  try {
    const standalone = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true
    if (standalone && !/firefox|fxios/i.test(navigator.userAgent)) navigator.storage?.persisted?.().then((p) => p || navigator.storage.persist()).catch(() => {})
  } catch { /* sin API */ }
}

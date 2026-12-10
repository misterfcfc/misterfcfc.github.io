import { useEffect, useState } from 'react'
import { OFFLINE_EVENT, offlineStatus, offlineSupported } from '../lib/offline'

// Solo detectamos con seguridad el modo en que está abierta ESTA ventana. Ningún marcador de localStorage puede
// demostrar que el usuario no ha desinstalado después la aplicación (especialmente en iOS).
function inApp() {
  try { return navigator.standalone === true || ['standalone', 'fullscreen', 'minimal-ui'].some(mode => matchMedia(`(display-mode: ${mode})`).matches) || document.referrer.startsWith('android-app://') } catch { return false }
}
function isWeb() { return typeof location !== 'undefined' && /^https?:$/.test(location.protocol) }
function isIOS() { return /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) }

export default function InstallButton() {
  const [installed, setInstalled] = useState(() => inApp() || !!window.__mfcInstalledNow)
  const [open, setOpen] = useState(false)
  const [ready, setReady] = useState(() => offlineStatus())
  const [relatedInstalled, setRelatedInstalled] = useState(() => typeof navigator.getInstalledRelatedApps === 'function' ? null : false)
  useEffect(() => {
    let alive = true
    // Solo una respuesta positiva es prueba. Un navegador sin esta API no puede detectar instalaciones externas.
    const checkRelated = async () => {
      if (typeof navigator.getInstalledRelatedApps !== 'function') return
      try {
        const apps = await Promise.race([navigator.getInstalledRelatedApps(), new Promise(resolve => setTimeout(() => resolve([]), 2500))])
        if (alive) setRelatedInstalled(apps.some(app => app.platform === 'webapp'))
      } catch { if (alive) setRelatedInstalled(false) }
    }
    const changed = () => { setInstalled(inApp() || !!window.__mfcInstalledNow); checkRelated() }
    const onVisible = () => { if (document.visibilityState === 'visible') checkRelated() }
    checkRelated()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', checkRelated)
    const offline = () => setReady(offlineStatus())
    const media = window.matchMedia?.('(display-mode: standalone)')
    window.addEventListener('mfc-install-ready', changed)
    window.addEventListener(OFFLINE_EVENT, offline)
    media?.addEventListener?.('change', changed)
    return () => { alive = false; document.removeEventListener('visibilitychange', onVisible); window.removeEventListener('focus', checkRelated); window.removeEventListener('mfc-install-ready', changed); window.removeEventListener(OFFLINE_EVENT, offline); media?.removeEventListener?.('change', changed) }
  }, [])
  if (!isWeb() || installed || relatedInstalled !== false) return null
  const install = async () => {
    const prompt = window.__mfcInstallPrompt
    if (!prompt) { setOpen(true); return }
    window.__mfcInstallPrompt = null
    try {
      await prompt.prompt()
      const choice = await prompt.userChoice
      if (choice?.outcome === 'accepted') { setInstalled(true); return }
    } catch { /* el navegador ya no acepta este aviso; se enseñan los pasos manuales */ }
    setOpen(true)
  }
  const ios = isIOS()
  return <>
    <button type="button" data-testid="install-button" onClick={install} className="h-14 w-full sm:w-auto sm:min-w-56 rounded-full border border-white/35 bg-white/10 px-7 font-semibold hover:bg-white/20 transition">↓ &nbsp; Instalar aplicación</button>
    {open && <div className="fixed inset-0 z-[100] flex items-center justify-center p-5 bg-black/75" role="dialog" aria-modal="true" aria-labelledby="install-title">
      <div className="w-full max-w-md rounded-3xl border border-white/20 bg-[#10231b] p-6 shadow-2xl text-white">
        <h2 id="install-title" className="font-heading text-2xl font-bold">Instalar Míster FC</h2>
        {ios ? <p className="mt-3 text-sm leading-relaxed text-white/80">En Safari, pulsa <b>Compartir</b> y después <b>Añadir a pantalla de inicio</b>. Si aparece la opción, activa «Abrir como aplicación».</p> : <p className="mt-3 text-sm leading-relaxed text-white/80">Abre el menú de tu navegador y elige <b>Instalar aplicación</b> o <b>Añadir a pantalla de inicio</b>. La opción y su nombre dependen del navegador.</p>}
        <p className="mt-4 rounded-xl bg-white/10 p-3 text-xs leading-relaxed text-white/75">{offlineSupported() && ready?.ok ? 'Esta versión ya está preparada para jugar sin conexión en este navegador.' : 'Abre el juego con internet y espera a que termine de prepararse antes de intentar jugar sin conexión.'} Algunas instalaciones, especialmente en iPhone, tienen almacenamiento separado: usa «Copia de seguridad» para trasladar tu carrera si no aparece.</p>
        <button type="button" onClick={() => setOpen(false)} className="mt-5 w-full h-11 rounded-full bg-[#bce47a] font-bold text-[#102115]">Entendido</button>
      </div>
    </div>}
  </>
}

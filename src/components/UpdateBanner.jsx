// Aviso de versión nueva (juego publicado en la web): mira version.json al abrir, al volver a la pestaña y cada 10
// minutos. Al pulsar «Actualizar» se guarda la partida y se recarga con la versión nueva (las partidas se ponen al día
// solas al cargarse). Durante un partido en directo no molesta: sale al terminar.
import { useEffect, useState } from 'react'
import { useGame } from '../store'
import { BUILD } from '../lib/backup'

const enabled = () => BUILD !== 'dev' && BUILD !== 'local' && typeof location !== 'undefined' && /^https?:$/.test(location.protocol)

export default function UpdateBanner() {
  const { saveNow, live, busy } = useGame()
  const [next, setNext] = useState(null)
  const [saving, setSaving] = useState(false)
  const [later, setLater] = useState(false)
  useEffect(() => {
    if (!enabled()) return
    let alive = true
    const check = async () => {
      try {
        const r = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' })
        if (!r.ok) return
        const j = await r.json()
        if (alive && j?.build && j.build !== BUILD) setNext(j)
      } catch { /* sin conexión: se mirará más tarde */ }
    }
    const t = setTimeout(check, 8000)
    const iv = setInterval(check, 10 * 60 * 1000)
    const onVis = () => { if (document.visibilityState === 'visible') check() }
    document.addEventListener('visibilitychange', onVis)
    return () => { alive = false; clearTimeout(t); clearInterval(iv); document.removeEventListener('visibilitychange', onVis) }
  }, [])
  if (!next || live || busy || later) return null
  const update = async () => {
    setSaving(true)
    try { if (saveNow && !(await saveNow())) { setSaving(false); return } } catch { setSaving(false); return }
    // otra dirección (?v=…) para que el navegador no use la copia antigua de su caché
    const u = new URL(location.href)
    u.searchParams.set('v', next.build)
    location.replace(u.toString())
  }
  return (
    <div className="fixed z-[88] inset-x-3 top-[calc(var(--top-inset)+74px)] rounded-2xl border border-accent/40 bg-surface-800/95 glass shadow-[0_12px_40px_-12px_rgba(0,0,0,0.7)] px-4 py-3 animate-slide-up" role="status" data-testid="update-banner">
      <div className="flex items-center gap-3">
        <span className="w-2.5 h-2.5 rounded-full bg-accent shrink-0 animate-pulse" />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold text-text-primary leading-tight">Hay una versión nueva del juego</div>
          <div className="text-[11px] text-text-muted leading-snug">Tu partida se guarda antes de actualizar y sigue igual.</div>
        </div>
        <button type="button" onClick={() => setLater(true)} className="text-[11px] text-text-muted px-1.5 py-1">Luego</button>
        <button type="button" onClick={update} disabled={saving} className="shrink-0 rounded-full bg-accent text-on-accent text-xs font-bold px-3.5 h-8 disabled:opacity-60">{saving ? 'Guardando…' : 'Actualizar'}</button>
      </div>
    </div>
  )
}

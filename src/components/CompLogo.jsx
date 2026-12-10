import { useAssetRevision } from '../lib/assetLoading'
// Logo real de una competición (ligas de cada categoría, copas, supercopas, continentales y de selecciones), sacado por
// scripts/fetch_comp_logos.py. En modo oscuro usa la versión para fondo oscuro si la hay; si el logo tiene partes negras
// y no la hay, va sobre una ficha blanca; los logos casi blancos van sobre una ficha oscura. Sin logo real (copas y
// supercopas muy pequeñas): la bandera de su país o una copa.
import { useLayoutEffect, useMemo } from 'react'
import LOGOS from '../data/world/comp_logos.json'
import THEMES from '../data/world/comp_themes.json'
import { useGame } from '../store'
import { COUNTRIES } from '../game/world/data'
import { fxById } from '../game/world/comps'
import { userLeague } from '../game/career'
import { compKey, countryOfKey, applyCompTheme } from '../lib/compTheme'
import { Flag, TrophyIcon, cx } from './ui'

export const hasLogo = (k) => !!(k && LOGOS.l?.[k])

export function CompLogo({ k, comp, className = 'w-8 h-8', title }) {
  useAssetRevision()
  const { theme } = useGame()
  const key = k || compKey(comp)
  const dark = theme !== 'light'
  const t = (key && THEMES[key]) || {}
  const dsrc = dark ? LOGOS.d?.[key] : null
  const src = dsrc || (key ? LOGOS.l?.[key] : null)
  if (!src) {
    const code = countryOfKey(key) || comp?.country
    const flag = code ? COUNTRIES[code]?.flag : null
    return (
      <span className={cx('inline-flex items-center justify-center shrink-0 rounded-[28%] bg-surface-700 text-text-muted', className)} title={title} data-logo="none">
        {flag ? <Flag code={flag} className="w-[62%] h-auto rounded-[2px]" /> : <TrophyIcon className="w-[55%] h-[55%]" />}
      </span>
    )
  }
  // (el margen de la ficha va en el tamaño de la imagen: un padding en % se mediría con el ancho del contenedor)
  const chip = t.w ? 'bg-[#14181b] mfc-chip' : dark && !dsrc && t.k ? 'bg-white shadow-[0_1px_2px_rgba(0,0,0,0.25)] mfc-chip' : ''
  return (
    <span className={cx('inline-flex items-center justify-center shrink-0 rounded-[28%]', chip, className)} title={title} data-logo={key}>
      <img src={src} alt="" draggable={false} decoding="async" className={cx('object-contain select-none', chip ? 'w-[78%] h-[78%]' : 'w-full h-full')} />
    </span>
  )
}

// Competición cuyos colores lleva la interfaz en cada momento:
//  1) el partido en directo: la de ese partido;
//  2) mirando otra competición (Ligas → otra liga, copa, Champions…): la que estás mirando, y al salir vuelve la tuya;
//  3) si tu próximo partido es de otra competición (Champions, Europa League, copa…): esa, hasta que lo juegues;
//  4) si no, tu liga (la categoría en la que juegas).
export function useActiveCompKey() {
  const { state, route, live, derived } = useGame()
  return useMemo(() => {
    if (!state) return null
    const base = compKey(state.comps[userLeague(state)]) || state.clubs[state.clubId]?.league || null
    const keyOf = (id) => (id && state.comps[id] && state.comps[id].kind !== 'friendly' ? compKey(state.comps[id]) : null)
    if (route.path === 'partido' && live) return keyOf(fxById(state, live.fixtureId)?.comp) || base
    const [top, tab] = route.path.split('/')
    if (top === 'competiciones' && tab !== 'mundo' && tab !== 'coeficientes' && route.params?.c) return keyOf(route.params.c) || base
    const next = derived?.next
    return (next && keyOf(next.comp)) || base
  }, [state, route, live, derived])
}
export function ThemeController() {
  const { theme } = useGame()
  const key = useActiveCompKey()
  useLayoutEffect(() => { applyCompTheme(key, theme) }, [key, theme])
  return null
}

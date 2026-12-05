// Calidad de los canteranos de tu cantera (cada temporada llega una hornada nueva, en Instalaciones).
// Lo que más cuenta son las estrellas de la cantera, igual para todos los clubes, y algo el nivel del club (los grandes
// atraen a los mejores chavales de su zona). Potencial medio de una hornada = 52 + 3 por estrella + 0,3 por cada punto de
// media del club por encima de 62 (o menos por debajo):
//   · un club de Tercera Federación (media 52): 1★ → 52 · 5★ → 64 · 8★ → 73 · 10★ → 79
//   · uno de Primera (media 72): 1★ → 58 · 5★ → 70 · 8★ → 79 · 10★ → 85 · un grande (84): 8★ → 83 · 10★ → 89
// Cada chaval sale entre 9 puntos por debajo y 9 por encima de esa media (y alguno más, una joya). Llegan con 15-17 años
// y una media de unos 22-26 puntos menos que su potencial (más lejos cuanto más jóvenes).
// Antes la calidad dependía casi solo del nivel del club: en uno de Tercera Federación, con 8 estrellas llegaban
// chavales de 35 de media y 45-65 de potencial, que nunca iban a jugar.
import { clamp, rand } from './utils'

export const ACADEMY_Q = 2 // versión de la fórmula: las hornadas hechas con la de antes se mejoran al cargar la partida

// potencial medio de una hornada
export const academyLevel = (base, stars) => 52 + 3 * (Number(stars) || 1) + 0.3 * ((Number(base) || 62) - 62)
// un poco de ventaja en la media de los que llegan a los clubes grandes
const clubEdge = (base) => Math.round(0.2 * ((Number(base) || 62) - 62))

// Generador con semilla: la mejora de una partida guardada sale igual cada vez que se abre (aunque no se haya guardado)
export function seeded(seed) {
  let a = (Number(seed) || 1) >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Media y potencial de un canterano nuevo
export function rollAcademy({ base, stars, age, tal = 1, rng = rand }) {
  const ri = (a, b) => Math.floor(rng() * (b - a + 1)) + a
  let hi = clamp(Math.round(academyLevel(base, stars) + (rng() + rng() - 1) * 9), 45, 92)
  // joya: más cuantas más estrellas
  if (rng() < 0.0045 * stars) hi = clamp(hi + ri(6, 12), 45, 95)
  // lo que les falta para alcanzar su potencial: más cuanto más jóvenes
  const gap = ri(17, 27) + (17 - clamp(age, 15, 17)) * 2
  let ovr = clamp(hi - gap + clubEdge(base), 35, 80)
  // talento del país (más en los países con muchos buenos jugadores)
  if (rng() < 0.002 * tal) { hi = Math.max(hi, ri(80, 88)); ovr = Math.max(ovr, ri(46, 56)) }
  return { ovr: Math.min(ovr, hi), hi }
}

// Lo habitual en tu club (sin contar las joyas), para la pantalla de Instalaciones: potencial y media al llegar
export function academyOutlook(base, stars) {
  const m = academyLevel(base, stars)
  const pot = [clamp(Math.round(m - 5), 45, 92), clamp(Math.round(m + 5), 45, 92)]
  const avgOvr = m - 23 + clubEdge(base)
  const ovr = [clamp(Math.round(avgOvr - 6), 35, 80), clamp(Math.round(avgOvr + 6), 35, 80)]
  return { pot, ovr }
}

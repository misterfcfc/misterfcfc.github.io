// Equipaciones de portero ficticias, lisas y estables: elegimos el color más diferente de los colores del equipo.
// No se modifican los datos reales ni la partida guardada; al cambiar de club, cambia también la camiseta.
const COLORS = ['#facc15', '#ef4444', '#2563eb', '#16a34a', '#f97316', '#a855f7', '#ec4899', '#06b6d4', '#f8fafc', '#172033', '#78350f', '#84cc16']
function rgb(hex) {
  let h = String(hex || '').replace(/^#/, '')
  if (/^[\da-f]{3}$/i.test(h)) h = [...h].map(c => c + c).join('')
  if (!/^[\da-f]{6}$/i.test(h)) return [100, 116, 139]
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16))
}
// Distancia perceptiva CIELAB, más útil que comparar números hexadecimales.
function lab(hex) {
  const [r, g, b] = rgb(hex).map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 })
  const f = v => v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116
  const x = f((r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047)
  const y = f(r * 0.2126 + g * 0.7152 + b * 0.0722)
  const z = f((r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883)
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}
const palette = COLORS.map(color => ({ color, lab: lab(color) }))
const distance = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]))
export function goalkeeperKit(kit) {
  const k = kit || {}
  const shirt = [lab(k.primary || '#64748b')]
  // Los colores de franjas, cuadros o bandas ocupan una parte importante de la camiseta.
  if (k.pattern && k.pattern !== 'solid' && k.secondary) shirt.push(lab(k.secondary))
  if (k.pattern === 'sashdual') shirt.push(lab('#1648ab'))
  const chosen = palette.reduce((best, p) => {
    const score = Math.min(...shirt.map(c => distance(c, p.lab)))
    return score > best.score ? { color: p.color, score } : best
  }, { color: COLORS[0], score: -1 }).color
  const [r, g, b] = rgb(chosen)
  const number = 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#111827' : '#ffffff'
  return { pattern: 'solid', primary: chosen, secondary: chosen, number }
}
export const playerKit = (kit, player) => player?.pos === 'PO' ? goalkeeperKit(kit) : kit

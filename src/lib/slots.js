// La primera ranura conserva exactamente la clave original; no se copia ni se borra la partida existente.
import { SAVE_KEY } from '../game/career'
export const slotKey = n => n === 1 ? SAVE_KEY : `${SAVE_KEY}:slot:${n}`
export function selectedSlot() {
  try { const n = Number(sessionStorage.getItem('misterfc:slot')); return n >= 1 && n <= 3 && Number.isInteger(n) ? n : 1 } catch { return 1 }
}
export function selectSlot(n) {
  if (!Number.isInteger(n) || n < 1 || n > 3) return false
  try { sessionStorage.setItem('misterfc:slot', String(n)); sessionStorage.setItem('misterfc:screen', 'play'); return sessionStorage.getItem('misterfc:slot') === String(n) } catch { return false }
}

// Valor de mercado de un jugador, que es lo que cuesta en el mercado. Depende de su media, de su edad, de su potencial
// (solo en los jóvenes) y de su puesto (los porteros valen menos):
//  · Hasta 80 de media sube como siempre (×1,27 por cada punto: 70 → 1,8 M, 75 → 5,7 M, 80 → 18,5 M en su mejor edad).
//  · Por encima de 80 sube cada vez menos (85 → 50 M, 88 → 76 M, 90 → 92 M, 95 → 123 M) y nadie pasa de 200 M: los
//    mejores del mundo cuestan entre 100 y 150 M, que los grandes sí pueden pagar. Antes cada punto valía lo mismo y un
//    chaval de 20 años con 95 de media llegaba a valer 1.255 M (ningún club tiene ni la quinta parte).
//  · Los jóvenes valen algo más que uno de 25 a 27 años con su media (un 10 %, y algo más si tienen mucho potencial: como
//    mucho un 56 % más); antes, el doble. A partir de los 28 cada vez menos.
// Se usa al empezar la partida, cuando un jugador mejora, en cada cambio de temporada y al cargar una partida. Al empezar
// y al cargar solo se baja: un jugador que valía menos que lo que sale aquí (su valor real) sigue costando lo mismo.
export function roundMoney(v) {
  if (v >= 1e8) return Math.round(v / 5e6) * 5e6
  if (v >= 1e7) return Math.round(v / 1e6) * 1e6
  if (v >= 1e6) return Math.round(v / 1e5) * 1e5
  return Math.round(v / 1e4) * 1e4
}

const BASE = 1.1e6 // 68 de media, en su mejor edad
const SLOPE = 0.235 // hasta 80 de media, cada punto multiplica el valor por 1,265
const KNEE = 80 // a partir de aquí, cada punto vale cada vez menos…
const FLAT = 94 // …hasta que en 94 apenas sube (un 5 % por punto)
const END = 0.05
const K = (SLOPE - END) / (FLAT - KNEE)
const CAP = 200e6 // techo: el valor se acerca, pero no llega
export const MIN_VALUE = 50e3

// Valor de un jugador de 25 a 27 años con esa media (sin techo)
export function primeValue(ovr) {
  const x = Number(ovr) || 0
  if (x <= KNEE) return BASE * Math.exp((x - 68) * SLOPE)
  const d = Math.min(x, FLAT) - KNEE
  let ln = (KNEE - 68) * SLOPE + SLOPE * d - (K * d * d) / 2
  if (x > FLAT) ln += END * (x - FLAT)
  return BASE * Math.exp(ln)
}

// Edad
const AGE_F = { 21: 1.1, 22: 1.08, 23: 1.05, 24: 1.02, 25: 1, 26: 1, 27: 1, 28: 0.77, 29: 0.72, 30: 0.62, 31: 0.45, 32: 0.38, 33: 0.3, 34: 0.24 }
export const ageFactor = (age) => (age <= 21 ? 1.1 : age >= 35 ? 0.2 : AGE_F[age] ?? 1)
// Potencial (hasta los 23): una parte de lo que valdría si llegara a su techo (como mucho 10 puntos por encima)
const potWeight = (age) => (age <= 20 ? 0.15 : age === 21 ? 0.12 : age === 22 ? 0.08 : age === 23 ? 0.04 : 0)

export function marketValue(p) {
  if (!p) return MIN_VALUE
  const ovr = Number(p.ovr) || 40
  const age = Number(p.age) || 25
  const pot = Array.isArray(p.pot) ? Number(p.pot[1]) || ovr : ovr
  let v = primeValue(ovr) * ageFactor(age)
  const w = potWeight(age)
  if (w > 0 && pot > ovr) v *= Math.pow(primeValue(Math.min(pot, ovr + 10)) / primeValue(ovr), w)
  if (p.pos === 'PO') v *= 0.6
  v = CAP * Math.tanh(v / CAP)
  return roundMoney(Math.max(MIN_VALUE, v))
}

// Al empezar la partida y al cargar una guardada: nadie vale más de lo que le corresponde (solo se baja). Devuelve
// cuántos jugadores han cambiado.
export function capValues(st) {
  let n = 0
  for (const p of Object.values(st?.players || {})) {
    const v = marketValue(p)
    if (!(p.value <= v)) { p.value = v; n++ }
  }
  return n
}

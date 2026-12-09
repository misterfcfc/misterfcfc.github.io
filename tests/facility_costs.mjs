import assert from 'node:assert/strict'
import { FAC_COST, upgradeCost, upgradeFacility } from '../src/game/facilities.js'
assert.deepEqual(FAC_COST.slice(2), [60000, 120000, 240000, 500000, 1000000, 2000000, 8000000, 16000000, 28000000])
const st = { clubs: { 1: { fac: { train: 7, youth: 7 }, transferBudget: 20000000 }, 2: { fac: { train: 7, youth: 7 }, transferBudget: 20000000 } } }
for (const [id, facility] of [[1, 'train'], [2, 'youth']]) {
  const result = upgradeFacility(st, id, facility)
  assert.equal(result.cost, 8000000)
  assert.equal(st.clubs[id].transferBudget, 12000000)
  assert.equal(st.clubs[id].fac[facility], 8)
}
assert.equal(upgradeCost(9), 28000000)
assert.equal(upgradeFacility(st, 1, 'train').ok, false)
assert.equal(st.clubs[1].transferBudget, 12000000)
console.log('Coste igual por club y por instalación, descuento y fondos insuficientes: OK')

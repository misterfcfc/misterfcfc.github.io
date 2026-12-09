import assert from 'node:assert/strict'
import { FAC_COST, upgradeCost, upgradeFacility } from '../src/game/facilities.js'
assert.deepEqual(FAC_COST.slice(2), [30000, 60000, 120000, 250000, 500000, 1000000, 4000000, 8000000, 14000000])
const st = { clubs: { 1: { fac: { train: 7, youth: 7 }, transferBudget: 10000000 }, 2: { fac: { train: 7, youth: 7 }, transferBudget: 10000000 } } }
for (const [id, facility] of [[1, 'train'], [2, 'youth']]) {
  const result = upgradeFacility(st, id, facility)
  assert.equal(result.cost, 4000000)
  assert.equal(st.clubs[id].transferBudget, 6000000)
  assert.equal(st.clubs[id].fac[facility], 8)
}
assert.equal(upgradeCost(9), 14000000)
assert.equal(upgradeFacility(st, 1, 'train').ok, false)
assert.equal(st.clubs[1].transferBudget, 6000000)
console.log('Coste igual por club y por instalación, descuento y fondos insuficientes: OK')

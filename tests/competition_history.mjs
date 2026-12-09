import assert from 'node:assert/strict'
import { competitionHistory } from '../src/game/competitionHistory.js'
const st = { seasonYear: 2026, date: '2026-08-01', honours: {}, comps: {} }
const france = competitionHistory(st, 'FRA1')
for (const row of france) assert.ok(row.ids.length <= 1, `${row.season}: ${row.ids}`)
for (const year of [2024, 2023, 2022, 2021]) assert.deepEqual(france.find(r => r.year === year).ids, [100160])
assert.deepEqual(france.find(r => r.year === 2020).ids, [100166])
st.comps.FRA1 = { done: true, champion: 100160, champions: [100160, 100166], groupChampions: [100166, 100160] }
assert.deepEqual(competitionHistory(st, 'FRA1')[0].ids, [100160])
const wc = competitionHistory(st, 'WC')
assert.ok(wc.every(r => [2018, 2022].includes(r.year)))
console.log('Historial: Ligue 1, país y campeón único; Mundial sin ediciones inventadas: OK')

import assert from 'node:assert/strict'
import {coefRanking, europeanPerformanceSpots, leagueZones} from '../src/game/world/season.js'
const st = {seasonYear:2026, coefHist:{ENG:[20,20,20,20],ESP:[15,15,15,15],ITA:[10,10,10,10]},coefSeason:{ENG:{n:4,pts:4},ESP:{n:4,pts:12},ITA:{n:4,pts:8}},comps:{ENG1:{teams:Array(20).fill(1),stages:[]}}}
assert.equal(coefRanking(st)[0].code,'ENG')
assert.deepEqual([...europeanPerformanceSpots(st)],['ESP','ITA'])
assert.equal(leagueZones(st,'ENG1').filter(x=>x.kind==='ucl').reduce((n,z)=>n+z.to-z.from+1,0),4)
st.coefSeason.ENG.pts=20
assert.deepEqual([...europeanPerformanceSpots(st)],['ENG','ESP'])
assert.equal(leagueZones(st,'ENG1').filter(x=>x.kind==='ucl').reduce((n,z)=>n+z.to-z.from+1,0),5)
st.coefSeason={}
assert.equal(europeanPerformanceSpots(st).size,0)
assert.equal(leagueZones(st,'ENG1').filter(x=>x.kind==='ucl').reduce((n,z)=>n+z.to-z.from+1,0),4)
console.log('UEFA: anual distinto de cinco años, plaza extra y arranque sin puntos OK')

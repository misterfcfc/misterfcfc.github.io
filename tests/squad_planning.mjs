import assert from 'node:assert/strict'
import { squadNeeds, chooseNeededGroup, canSparePlayer, bestAcademyCandidate, academyBusinessFloor, roleNeedWeight } from '../src/game/squadPlanning.js'
const make=(pos,n,ovr=70)=>Array.from({length:n},()=>({pos,ovr}))
const squad=[...make('CT',6),...make('MC',7),...make('DC',5)]
const n=squadNeeds(squad);assert.equal(n.GK.urgent,2);for(let i=0;i<100;i++)assert.equal(chooseNeededGroup(squad,()=>i/100),'GK')
const sq2=[...squad,...make('PO',2)];assert.equal(canSparePlayer(sq2,sq2.at(-1)),false);assert.equal(canSparePlayer(sq2,sq2[0]),true)
assert.ok(roleNeedWeight(sq2,{pos:'LI'})>roleNeedWeight(sq2,{pos:'CT'}))
const best=bestAcademyCandidate([{pos:'PO',ovr:50,pot:[60,70]},{pos:'PO',ovr:60,pot:[75,85]}],squad);assert.equal(best.ovr,60)
const p={club:7,wage:36500,academyBusiness:{club:7,fee:100000,date:'2026-07-01',wage:36500}}
assert.ok(academyBusinessFloor(p,'2027-07-01')>136500);assert.equal(academyBusinessFloor({...p,club:8},'2027-07-01'),0)
console.log('Necesidades, posición concreta, plantilla vendedora, cantera y margen de venta: OK')

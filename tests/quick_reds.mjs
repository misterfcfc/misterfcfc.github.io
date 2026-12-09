import assert from 'node:assert/strict'
import { quickCards, quickGoalRates } from '../src/game/world/quick.js'
const players={};const sides=[{xi:[]},{xi:[]}]
for(let s=0;s<2;s++) for(let i=0;i<11;i++){let id=s*100+i+1;players[id]={id,pos:i===0?'PO':i<5?'CT':i<8?'MC':'DC'};sides[s].xi.push(id)}
const st={players};let reds=0, doubles=0, direct=0;const begin=Date.now()
for(let i=0;i<50000;i++){
 const cards=quickCards(st,sides);const dismissed=new Set()
 for(const [side,pid,kind,minute] of cards){assert.ok(sides[side].xi.includes(pid));assert.ok(kind==='R'||kind==='YR'||kind==='Y');assert.ok(minute>=1&&minute<=90);assert.ok(!dismissed.has(pid));if(kind==='Y')continue;dismissed.add(pid);reds++;if(kind==='YR')doubles++;else direct++}
}
const avg=reds/50000;assert.ok(avg>.12&&avg<.26, `frecuencia ${avg}`);assert.ok(direct>0&&doubles>0)
let equal=quickGoalRates(1,1,0,0), disadvantage=quickGoalRates(1,1,1,0),both=quickGoalRates(1,1,1,1)
assert.ok(disadvantage[0]<equal[0]&&disadvantage[1]>equal[1]);assert.ok(Math.abs(both[0]-both[1])<1e-10)
console.log(`50.000 partidos: ${avg.toFixed(3)} expulsiones/partido, directas ${direct}, doble amarilla ${doubles}; fuerza relativa correcta; ${Date.now()-begin} ms`)

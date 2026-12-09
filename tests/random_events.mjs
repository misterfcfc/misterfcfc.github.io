import assert from 'node:assert/strict'
import { applyRandomEvent, randomEventsDay } from '../src/game/randomEvents.js'
import { packState, unpackState } from '../src/lib/save.js'
const make = (id) => ({id,club:id,pos:'MC',ovr:65,pot:[75,88],morale:70,fitness:100,susp:0,injury:null,attrs:{ATA:65}})
const p=make(1), c={id:1,name:'Club',league:'ESP1',fac:{train:5,youth:5},transferBudget:1000000}
const st={date:'2027-01-02',seasonYear:2026,clubId:1,clubs:{1:c},players:{1:p}}
let sent=[], ledger=[], active=[]
const hooks={squad:()=>[p],markActive:(_,p)=>active.push(p.id),updatePlayer:(_,p,n)=>p.attrs.ATA+=n,scale:()=>100000,round:Math.round,money:x=>`${x} €`,finance:(_,c,n)=>ledger.push(n),notify:(_,c,e)=>sent.push(e),makeGem:()=>({id:99,name:'Promesa',age:16,ovr:64,pot:[80,90]})}
assert.ok(applyRandomEvent(st,c,'injury',hooks,()=>0));assert.ok(p.injury.cause);assert.deepEqual(active,[1]);p.injury=null
assert.ok(applyRandomEvent(st,c,'suspension',hooks,()=>0));assert.equal(p.susp,2);assert.match(p.suspDetail,/árbitro/);p.susp=0
assert.ok(applyRandomEvent(st,c,'progress',hooks,()=>0));assert.equal(p.ovr,66);assert.equal(p.attrs.ATA,66)
assert.ok(applyRandomEvent(st,c,'facility',hooks,()=>0));assert.equal(c.fac.train,6)
const old=c.transferBudget;assert.ok(applyRandomEvent(st,c,'finance',hooks,()=>0));assert.ok(c.transferBudget>old);assert.ok(ledger[0]>0)
assert.ok(applyRandomEvent(st,c,'gem',hooks,()=>0));assert.match(sent.at(-1).body,/potencial/)
assert.ok(applyRandomEvent(st,c,'morale',hooks,()=>0));assert.ok(p.morale>70);assert.equal(c.randomEvents.length,7)
p.susp=2;p.suspDetail='insultos al árbitro';p.injury={name:'Esguince',cause:'una caída',days:8,total:8}
const restored=unpackState(packState(st));assert.equal(restored.players[1].suspDetail,p.suspDetail);assert.equal(restored.players[1].injury.cause,'una caída');assert.equal(restored.clubs[1].randomEvents.length,7)
let seed=1234567;const rng=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
const clubs={}, players={}, n=1000
for(let i=1;i<=n;i++){clubs[i]={id:i,name:`Club ${i}`,league:'ESP1',fac:{train:5,youth:5},transferBudget:10000000};players[i]=make(i)}
const big={date:'',seasonYear:2026,clubId:1,clubs,players};let kinds=new Set();const h={...hooks,squad:(st,id)=>[st.players[id]],notify:(_,c,e)=>kinds.add(e.kind),makeGem:()=>({id:99,name:'Promesa',age:16,ovr:64,pot:[80,90]})}
let total=0;for(let month=1;month<=12;month++)for(let day=1;day<=28;day++){big.date=`2027-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`;total+=randomEventsDay(big,h,rng);assert.equal(randomEventsDay(big,h,rng),0)}
const counts=Object.values(clubs).map(c=>c.randomEvents?.length||0);assert.ok(total>1400&&total<2700);assert.ok(counts.some(n=>n===0));assert.ok(counts.some(n=>n>=4));assert.ok(kinds.size===7)
console.log(`Sucesos: ${total} en 1.000 clubes/año, ${counts.filter(x=>x===0).length} sin eventos, ${counts.filter(x=>x>=4).length} con cuatro o más; 7 tipos, guardado y efectos: OK`)

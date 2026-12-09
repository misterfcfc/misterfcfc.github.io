import assert from 'node:assert/strict'
Math.random = () => 0.99
const { applyQuick, serveSuspensions, newSuspensions } = await import('../src/game/career.js')
const { availableOf } = await import('../src/game/world/squads.js')
const player = (id, club, yAcc=0, susp=0) => ({id,club,pos:'CT',yAcc,susp,stats:{apps:0,starts:0,mins:0,yel:0,red:0}, injury:null})
const p=player(1,10,4), banned=player(2,10,0,1), q=player(3,20,3)
const st={clubId:999,date:'2026-09-01',clubs:{10:{id:10},20:{id:20}},players:{1:p,2:banned,3:q},comps:{X:{kind:'league'}},pstats:{}}
const f={comp:'X',h:10,a:20}, out={H:{xi:[1],bench:[]}, A:{xi:[3],bench:[]},res:{hs:0,as:0,g:[],c:[[0,1,'Y',33],[1,3,'Y',20],[1,3,'YR',60]]}}
assert.ok(!availableOf(st,10).includes(banned), 'el sancionado no juega el partido que cumple')
applyQuick(st,f,out)
assert.equal(p.stats.mins,90,'amarilla no es expulsión')
assert.equal(p.yAcc,0);assert.equal(p.newSusp,1)
assert.equal(q.stats.yel,1);assert.equal(q.stats.red,1);assert.equal(q.yAcc,3);assert.equal(q.stats.mins,60);assert.equal(q.newSusp,1)
serveSuspensions(st,[f]);newSuspensions(st,[f])
assert.equal(banned.susp,0);assert.ok(availableOf(st,10).includes(banned));assert.equal(p.susp,1);assert.ok(!availableOf(st,10).includes(p));assert.equal(q.susp,1)
serveSuspensions(st,[f]);assert.equal(p.susp,0)
console.log('Quinta amarilla simulada, doble amarilla y cumplimiento en el siguiente partido: OK')

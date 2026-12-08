import assert from 'node:assert/strict'
// La función aleatoria del motor se captura al importar; se puede gobernar sin alterar el juego.
let random = 0.99
Math.random = () => random
const {createMatch, tick, matchResult, displayMinute, eventMinuteLabel} = await import('../src/game/engine.js')
const {FORMATIONS, DEFAULT_TACTICS} = await import('../src/game/constants.js')
const {goalMinute} = await import('../src/game/utils.js')
const slots = FORMATIONS['4-3-3'].slots
const players = {}
for (let side=0;side<2;side++) slots.forEach((sl,i)=>{let id=side*20+i+1;players[id]={id,name:'Jugador '+id,pos:sl.role,ovr:70,morale:70,attrs:{ATA:70,TEC:70,TAC:70,DEF:70,CRE:70}}})
const side=(n)=>({clubId:n,name:'Equipo '+n,short:'E',formation:'4-3-3',tactics:DEFAULT_TACTICS,slots:slots.map((_,i)=>(n-1)*20+i+1),bench:[],auto:true})
function make(ko,agg=[0,0]) {const m=createMatch({home:side(1),away:side(2),players});m.ko=ko;m.koResolved=['pens','pk','etseed'].includes(ko);m.aggregate=agg;m.phase='second_half';m.minute=89;m.stoppage2=0;return m}
let m=make('pens');tick(m);assert.equal(m.phase,'extra_first');assert.equal(m.minute,90)
m.minute=104;tick(m);assert.equal(m.phase,'extra_second');assert.equal(m.minute,105)
m.minute=111;assert.equal(displayMinute(m),'111');tick(m);assert.equal(displayMinute(m),'112');assert.equal(eventMinuteLabel({phase:'extra_second',minute:119}),"119'")
m.minute=119;tick(m);assert.equal(m.phase,'penalties');assert.equal(m.minute,120)
for(let i=0; !m.finished && i<20;i++){random=i%2===0?0.01:0.99;tick(m)}
assert.equal(m.finished,true);let r=matchResult(m);assert.equal(r.et,1);assert.deepEqual([r.hs90,r.as90],[0,0]);assert.ok(r.pens[0]>r.pens[1]);assert.equal(r.shootout.length,m.shootout.kicks.length);assert.equal(r.sides.home.goals.length,0);assert.equal(goalMinute([0,1,0,119,0,2]),"119'")
random=0.99;m=make('pk');tick(m);assert.equal(m.phase,'penalties');assert.equal(m.extraPlayed,undefined)
m=make('pens',[2,0]);tick(m);assert.equal(m.finished,true)
m=make('pens',[0,1]);m.score.home=1;tick(m);assert.equal(m.phase,'extra_first')
m=make('etseed');tick(m);m.minute=119;m.phase='extra_second';tick(m);assert.equal(m.finished,true);assert.equal(m.shootout,undefined)
console.log('Prórroga 91–120, global, penaltis, regla sin prórroga, sin tanda y resultado: OK')

import assert from 'node:assert/strict'
import { eventInSeason, pruneSeasonEvents, applyRandomEvent } from '../src/game/randomEvents.js'
import { packState, unpackState } from '../src/lib/save.js'
const old={date:'2026-06-30',title:'anterior'}, jul={date:'2026-07-01',title:'julio'}, june={date:'2027-06-30',title:'junio'}, next={date:'2027-07-01',title:'siguiente'}
assert.equal(eventInSeason(old,2026),false);assert.equal(eventInSeason(jul,2026),true);assert.equal(eventInSeason(june,2026),true);assert.equal(eventInSeason(next,2026),false)
const st={seasonYear:2026,date:'2027-06-30',clubId:1,players:{},clubs:{1:{id:1,randomEvents:[old,jul,june,next]}},pendingClubEvents:[{...old,clubId:1},{...jul,clubId:1}],inbox:[{...old,body:'Suceso ficticio generado durante la partida.'},{...old,body:'otro mensaje'},{...june,randomEvent:true}],news:[{...old,randomEvent:true},{...june,randomEvent:true}]}
pruneSeasonEvents(st);assert.deepEqual(st.clubs[1].randomEvents,[jul,june]);assert.equal(st.pendingClubEvents.length,1);assert.equal(st.inbox.length,2);assert.equal(st.news.length,1)
st.seasonYear++;pruneSeasonEvents(st);assert.equal(st.clubs[1].randomEvents.length,0);assert.equal(st.pendingClubEvents.length,0);assert.equal(st.inbox.length,1);assert.equal(st.news.length,0)
const c=st.clubs[1];c.fac={train:5,youth:5};st.date='2027-07-01';const hooks={notify(){}};for(let i=0;i<10;i++)applyRandomEvent(st,c,'facility',hooks,()=> i%2?0.9:0);assert.equal(c.randomEvents.length,10);assert.equal(unpackState(packState(st)).clubs[1].randomEvents.length,10)
console.log('Temporada, migración, mensajes antiguos, sin límite de cinco y guardado: OK')

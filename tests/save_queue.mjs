import assert from 'node:assert/strict'
import { createSaveQueue } from '../src/lib/saveQueue.js'
let stored, order=[]
const queue=createSaveQueue(async snapshot=>{order.push(`start${snapshot}`);await new Promise(r=>setTimeout(r,snapshot===1?30:1));if(snapshot===3)throw Error('disco lleno');stored=snapshot;order.push(`end${snapshot}`);return true})
const a=queue(1),b=queue(2),c=queue(3),d=queue(4)
assert.equal(await a,true);assert.equal(await b,true);assert.equal(await c,false);assert.equal(await d,true);assert.equal(stored,4)
assert.deepEqual(order,['start1','end1','start2','end2','start3','start4','end4'])
console.log('Guardados ordenados, no pisa el progreso nuevo y sigue tras un fallo: OK')

import assert from 'node:assert/strict'
import { domestic, natWeight, allowedFor, skipForeignLow } from '../src/game/policy.js'
const spain={id:100, country:'ESP',league:'ESP1'}, england={id:101,country:'ENG',league:'ENG1'}, lower={id:102,country:'ESP',league:'ESP3'}, athletic={id:621,country:'ESP',league:'ESP1'}
const es={flag:'es'}, en={flag:'gb-eng'}, dual={flag:'gb-eng',flag2:'es'}, fr={flag:'fr'}
assert.equal(domestic(spain,es),true);assert.equal(domestic(spain,dual),true);assert.equal(domestic(spain,en),false);assert.equal(domestic(england,en),true)
assert.equal(natWeight(spain,es),1.6);assert.equal(natWeight(spain,fr),1);assert.equal(natWeight(lower,es),1);assert.equal(natWeight(lower,fr),0.12)
assert.equal(allowedFor(athletic,dual),true);assert.equal(allowedFor(athletic,fr),false);assert.equal(allowedFor(spain,fr),true)
assert.equal(skipForeignLow(lower,fr,0.5),true);assert.equal(skipForeignLow(lower,dual,0.5),false)
assert.equal(domestic({}, {flag:null}),false)
console.log('Preferencia moderada por nacionalidad, doble nacionalidad y fichajes extranjeros: OK')

import assert from 'node:assert/strict'
import { countryOrder } from '../src/game/world/leagueOrder.js'
const names = {ENG:{name:'Inglaterra'},ESP:{name:'España'},ITA:{name:'Italia'},GER:{name:'Alemania'},BRA:{name:'Brasil'},ARG:{name:'Argentina'}}
const rank = [{code:'ENG'}, {code:'ITA'}, {code:'ESP'}, {code:'GER'}]
assert.deepEqual(countryOrder(['GER','ITA','ESP','ENG'],'ESP',rank,names),['ESP','ENG','ITA','GER'])
assert.deepEqual(countryOrder(['BRA','ARG'],'BRA',[],names),['BRA','ARG'])
assert.deepEqual(countryOrder(['GER','ENG','ITA'],'FRA',rank,names),['ENG','ITA','GER'])
assert.deepEqual(countryOrder(['GER','ENG','ITA'],'FRA',[{code:'GER'},{code:'ITA'},{code:'ENG'}],names),['GER','ITA','ENG'])
console.log('País propio primero, coeficiente UEFA dinámico y resto alfabético: OK')

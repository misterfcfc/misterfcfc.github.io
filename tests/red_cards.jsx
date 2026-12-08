import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { RedCards, RedCardDetails, expulsions } from '../src/components/RedCards'
const f = { r: { c: [[0, 10, 'Y', 20], [0, 10, 'YR', 40], [1, 11, 'R', 75], [1, 12, 'R', 81]] } }
const players = { 10: { name: 'Ana' }, 11: { name: 'Luis' }, 12: { name: 'Mar' } }
if (expulsions(f, 0).length !== 1 || expulsions(f, 1).length !== 2 || expulsions({ r: { q: 1 } }, 0).length !== 0) throw Error('conteo')
const html = renderToStaticMarkup(<><RedCards cards={expulsions(f, 0)} players={players} team="Local" /><RedCards cards={expulsions(f, 1)} players={players} team="Visitante" /><RedCardDetails f={f} players={players} /><RedCards cards={[]} /></>)
for (const value of ['tarjeta-roja', 'expulsados', 'Ana', 'Luis', 'Mar', 'Visitante']) if (!html.includes(value)) throw Error(value)
if ((html.match(/data-testid="tarjeta-roja"/g) || []).length !== 2) throw Error('falsas tarjetas')
if (/2\.ª amarilla|doble amarilla/i.test(html)) throw Error('aclaración no deseada')
console.log('Rojas directas, doble amarilla, múltiples y ausencia de datos: OK')

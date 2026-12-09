import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { AbsenceNote } from '../src/components/ui'
const html=renderToStaticMarkup(<><AbsenceNote p={{susp:2,suspDetail:'un golpe a la pantalla del VAR'}} wrap /><AbsenceNote p={{injury:{name:'Esguince de tobillo',cause:'una caída en un entrenamiento',days:9,total:9},susp:0}} wrap /></>)
for(const x of ['Sancionado por un golpe a la pantalla del VAR','2 partidos','Esguince de tobillo','una caída en un entrenamiento'])if(!html.includes(x))throw Error(x)
console.log('Motivos de sanción y lesión visibles en la plantilla: OK')

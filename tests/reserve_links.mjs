import { CLUB_BASE } from '../src/game/world/data.js'
import { canPromote } from '../src/game/world/season.js'
import { RESERVE_LINK_FIXES, repairReserveLinks } from '../src/game/world/reserveLinks.js'
for (const [id, parent] of Object.entries(RESERVE_LINK_FIXES)) {
 if (CLUB_BASE[id]?.reserve !== parent || !CLUB_BASE[parent]) throw Error(`Vínculo incorrecto: ${id}`)
}
for (const c of Object.values(CLUB_BASE)) {
 if (c.reserve && (typeof c.reserve !== 'number' || !CLUB_BASE[c.reserve] || c.id === c.reserve)) throw Error(`Filial sin padre válido: ${c.name}`)
}
const st={seasonOver:true,pendingMovesVersion:2,clubs:{},comps:{}}
for(const [id,parent] of Object.entries(RESERVE_LINK_FIXES)){st.clubs[id]={...CLUB_BASE[id],reserve:true};st.clubs[parent]={...CLUB_BASE[parent]}}
if(!repairReserveLinks(st)||st.pendingMovesVersion!==undefined)throw Error('Migración')
if(repairReserveLinks(st))throw Error('Migración repetida')
if(!canPromote(st,12802458,1))throw Error('Ligas de distinto país')
st.clubs[108352].league='NZL1';if(canPromote(st,12802458,1))throw Error('misma pirámide')
console.log('Todos los filiales de la base tienen vínculo válido; migración y ligas distintas OK')

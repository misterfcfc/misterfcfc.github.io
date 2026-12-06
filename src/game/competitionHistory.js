// Los últimos diez años de una competición: palmarés real disponible antes del inicio de la partida y resultados de
// la propia partida a partir de 2026. Nunca se completan los huecos con campeones inventados.
import HON from '../data/world/honours.json'
import { CLUB_BASE, LEAGUE_BY_ID } from './world/data'
import { NT_BY_ID } from './world/nations'
import { cupNameOf, superNameOf, LEAGUE_CUP } from './world/cups'

const START = 2026
const CONT_IDS = { UCL: 42, UEL: 73, UECL: 10216, LIB: 45, SUD: 299, CCC: 297, AFC: 525, CAF: 526, USC: 74, CWC: 78 }
const NT_KEYS = { WC: 'wc', EURO: 'euro', CA: 'ca', AFCON: 'afcon', ASIAN: 'asian', GOLD: 'gold', UNL: 'unl' }
const yearOf = (s) => { const m = /^(\d{4})/.exec(String(s || '')); return m ? Number(m[1]) : null }
const clean = (s) => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

// Los títulos se guardan por club; se invierte el índice solo una vez, conservando las temporadas de cada campeón.
let realIndex
function historicalIndex() {
  if (realIndex) return realIndex
  realIndex = new Map()
  for (const [id, awards] of Object.entries(HON.C || {})) {
    for (const [i, csv] of awards) {
      const t = HON.T[i]
      if (!t) continue
      for (const season of String(csv).split(',')) {
        const year = yearOf(season)
        if (year == null || year >= START) continue
        const key = String(i) + ':' + year
        const row = realIndex.get(key) || []
        row.push({ id: Number(id), season, country: CLUB_BASE[id]?.country })
        realIndex.set(key, row)
      }
    }
  }
  return realIndex
}
function realTrophies(id, comp) {
  let fid = HON.L[id] || CONT_IDS[id]
  const cup = /^CUP-(.+)$/.exec(id), sup = /^SUP-(.+)$/.exec(id), lc = /^LCUP-(.+)$/.exec(id)
  let name = null, country = null
  if (cup) { name = cupNameOf(cup[1]); country = cup[1] }
  if (sup) { name = superNameOf(sup[1]); country = sup[1] }
  if (lc) { fid = LEAGUE_CUP[lc[1]]?.fid; country = lc[1] }
  const indices = []
  HON.T.forEach((t, i) => {
    if (fid && Number(t[4]) === Number(fid)) indices.push(i)
    else if (!fid && name && clean(t[1]) === clean(name) && t[2] === 'nac') indices.push(i)
  })
  return { indices, country }
}
function winners(record, id) {
  const L = LEAGUE_BY_ID[id]
  const group = record.groupChampions || []
  const split = L && (L.phases?.length || 0) > 1 && !L.final
  let ids = group.length ? group : (record.champion == null || split) && record.champions?.length ? record.champions : [record.champion]
  return [...new Set(ids.filter(x => x != null))]
}

export function competitionHistory(st, id) {
  const comp = st.comps?.[id]
  const career = new Map()
  for (const h of st.honours?.[id] || []) {
    const y = yearOf(h.season), ids = winners(h, id)
    if (y != null && ids.length) career.set(y, { ids, season: h.season, source: 'partida' })
  }
  if (comp?.done) {
    const ids = winners(comp, id)
    if (ids.length) career.set(st.seasonYear, { ids, season: `${st.seasonYear}/${String((st.seasonYear + 1) % 100).padStart(2, '0')}`, source: 'partida' })
  }
  const latest = career.has(st.seasonYear) ? st.seasonYear : st.seasonYear - 1
  const { indices, country } = realTrophies(id, comp)
  const idx = historicalIndex()
  return Array.from({ length: 10 }, (_, n) => {
    const year = latest - n
    const played = career.get(year)
    if (played) return { year, ...played }
    const found = []
    if (year < START) {
      for (const i of indices) for (const r of idx.get(`${i}:${year}`) || []) {
        if ((!country || r.country === country) && !found.some(x => x.id === r.id)) found.push(r)
      }
      const ntKey = NT_KEYS[id]
      if (ntKey) for (const [nid, team] of Object.entries(NT_BY_ID)) {
        if ((team.hon?.[ntKey] || []).some(y => Number(y) === year)) found.push({ id: Number(nid), season: String(year) })
      }
    }
    return found.length ? { year, ids: found.map(x => x.id), season: found[0].season, source: 'real' }
      : { year, ids: [], season: `${year}/${String((year + 1) % 100).padStart(2, '0')}`, source: null }
  })
}

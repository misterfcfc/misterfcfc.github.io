import FIXES from '../../data/world/player_name_fixes.json'

// Correcciones verificadas por identidad; no alterar jugadores creados ni otros datos de la partida.
export function repairPlayerNames(st) {
  let n = 0
  for (const [id, fix] of Object.entries(FIXES)) {
    const p = st.players?.[id]
    if (!p || (p.name !== fix.old && p.name !== fix.name)) continue
    if (p.name !== fix.name || p.short !== fix.short) { p.name = fix.name; p.short = fix.short; n++ }
  }
  const repair = (item) => {
    const fix = item?.pid != null && FIXES[item.pid]
    if (fix && item.name === fix.old) item.name = fix.name
  }
  for (const h of st.history || []) { repair(h.pichichi); repair(h.zamora); repair(h.mvp) }
  for (const list of Object.values(st.honours || {})) for (const h of list) repair(h.top)
  return n
}

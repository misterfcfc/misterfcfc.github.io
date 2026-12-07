// Relaciones verificadas que corrigen datos anteriores; se aplican también a las partidas guardadas.
export const RESERVE_LINK_FIXES = {
  3590837: 108352, // Wellington Phoenix B → Wellington Phoenix
  4814318: 122344, // Auckland FC B → Auckland FC
  12802458: 108352, // Wellington Phoenix II → Wellington Phoenix
  12129993: 3001588, // Levadia II → FCI Levadia (no Flora)
  12750558: 4514006, // Herrera II → Herrera FC (no Independiente)
  12231881: 4783759, // Immigration II → Star City (antes Immigration FC)
}
export function repairReserveLinks(st) {
  let changed = false
  for (const [id, parent] of Object.entries(RESERVE_LINK_FIXES)) {
    const c = st.clubs?.[id]
    if (!c || !st.clubs[parent] || c.reserve === parent) continue
    c.reserve = parent
    changed = true
  }
  // Si una partida antigua ya estaba cerrada, volver a calcular con los nuevos vínculos.
  if (changed && st.seasonOver) delete st.pendingMovesVersion
  return changed
}

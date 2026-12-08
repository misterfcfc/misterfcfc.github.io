import KIT_FIXES from '../../data/world/kit_fixes.json'
// Migración limitada a equipaciones contrastadas; no modifica el resto ni reinicia la partida.
export function repairKits(st) {
  if (st.kitFixVersion >= 4) return 0
  let n = 0
  for (const [id, kit] of Object.entries(KIT_FIXES)) {
    if (!st.clubs?.[id]) continue
    st.clubs[id].kit = { ...kit }
    n++
  }
  st.kitFixVersion = 4
  return n
}

import assert from 'node:assert/strict'
import world from '../src/data/world/world.json' with { type: 'json' }
import fixes from '../src/data/world/kit_fixes.json' with { type: 'json' }
import { goalkeeperKit, playerKit } from '../src/game/world/goalkeeperKit.js'
const seen = new Set()
for (const club of world.clubs) {
  const kit = fixes[club.id] || club.kit
  if (!kit) continue
  const keeper = goalkeeperKit(kit)
  assert.equal(keeper.pattern, 'solid')
  assert.equal(keeper.primary, keeper.secondary)
  assert.notEqual(keeper.primary.toLowerCase(), kit.primary.toLowerCase())
  assert.deepEqual(keeper, goalkeeperKit(kit))
  assert.deepEqual(playerKit(kit, { pos: 'PO' }), keeper)
  assert.equal(playerKit(kit, { pos: 'CT' }), kit)
  seen.add(keeper.primary)
}
assert.ok(seen.size >= 4)
console.log(`Equipaciones de portero lisas, distintas y estables para ${world.clubs.length} equipos; ${seen.size} colores: OK`)

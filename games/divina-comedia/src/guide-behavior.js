import { behaviorInputs, compileBehavior, createBehavior } from '@travessia/engine/behavior'
import doc from './guide-behavior.json' with { type: 'json' }
const option = new URLSearchParams(globalThis.location?.search).get('behavior')
const owners = new WeakMap()
let plan
// Only a transient presentation request. Never attach handles to a pooled pose.
export function bindGuide(game, mode = option) {
  owners.get(game)?.behavior.dispose()
  owners.delete(game)
  if (!['guide', 'guide-weather'].includes(mode) || game.guide.face !== 0) return
  const guide = game.guide
  const behavior = createBehavior((plan ??= compileBehavior(doc)), {
    actor: 'guide',
    visit: 'chapter-' + game.i,
    home: guide,
  })
  owners.set(game, { guide, behavior, weather: mode === 'guide-weather', intent: null })
}
export function stepGuide(game) {
  let o = owners.get(game)
  if (!o) return
  if (o.guide !== game.guide) {
    bindGuide(game, o.weather ? 'guide-weather' : 'guide')
    o = owners.get(game)
    if (!o) return
  }
  const g = o.guide
  if (g.hp <= 0) {
    bindGuide(game, null)
    return
  }
  // #247 exposes a read-only warning. No scheduler dependency and no impact port.
  const inputs = o.weather
    ? behaviorInputs({
        climate: game.climate.state,
        warning: game.stormPresentation?.warning?.phase === 'warning',
      })
    : {}
  inputs.near = Math.hypot(g.x - game.p.x, g.z - game.p.z) < 4
  o.intent = o.behavior.step({ self: g, inputs, capabilities: ['look', 'look-up'] })
}
export function guideIntent(game, actor) {
  const o = owners.get(game)
  return o?.guide === actor ? o?.intent : null
}

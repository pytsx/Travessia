import { compileBehavior, createBehavior } from '@travessia/engine/behavior'
import doc from './boat-response.json' with { type: 'json' }
export const contextualBoat = new URLSearchParams(globalThis.location?.search).get('behavior') === 'swimmers'
let plan
export function bindSwimmer(p) {
  const behavior = createBehavior((plan ??= compileBehavior(doc)), {
    actor: 'swimmer-' + p.id,
    visit: 'voyage',
    home: p,
  })
  Object.defineProperty(p, 'response', { configurable: true, value: behavior })
}
export function swimIntent(p, b, observation, available) {
  const proposal = p.response.step({ self: p, observation, inputs: { available, speed: Math.abs(b.speed) } })
  return { action: proposal.kind }
}

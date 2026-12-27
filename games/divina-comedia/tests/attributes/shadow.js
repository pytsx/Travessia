// Test host only. One visit, one actor. No game object, save or event bus is retained.
import { attributeSession, attributePort } from '@travessia/engine/attributes'
import recipe from './mana.json' with { type: 'json' }

export function manaShadow(session, initial) {
  const player = 'player'
  const service = attributeSession(recipe, {
    session,
    authorize: (r) =>
      r.origin === 'book' &&
      r.source === player &&
      r.target === player &&
      r.attribute === 'mana' &&
      (r.kind === 'consume' || r.kind === 'recover'),
  })
  service.register(player, { mana: initial })
  const port = attributePort(service, ({ operation, kind, amount }) => ({
    operation,
    kind,
    amount,
    session,
    origin: 'book',
    source: player,
    target: player,
    attribute: 'mana',
  }))
  return {
    system: { step: service.step, dispose: service.dispose },
    paid: (token, spec) => port.request({ operation: token, kind: 'consume', amount: spec.cost }),
    recover: (amount) => port.request({ operation: 'regen:' + service.tick, kind: 'recover', amount }),
    read: () => service.inspect(player).attributes.mana.current,
  }
}

import { defineInteractionActions, worldInteractions } from '@travessia/engine/world-interaction'
import { angle, dist, turn, exit } from './mundo.js'

// Existing Divina E actions are instantaneous on the authoritative input edge.
// The game is planar for interaction range: preserve the old X/Z selection
// (including strict inequalities), not a new height/vision mechanic.
const action = (id, range, halfAngle = Math.PI, priority = 0) =>
  ({ id, range, halfAngle, height: 1, priority, durationTicks: 1, commitTick: 1 })
const actions = defineInteractionActions([
  action('disembark', Number.MAX_SAFE_INTEGER, Math.PI, 300),
  action('duel-device', 2.6, Math.PI, 200),
  action('embark', 2.9),
  action('speak', 2.9, 1.45),
  action('rescue-star', 2.9),
  action('collect', 2.9),
  action('passage', 3.15),
  action('push', 2.7, 1.15, -100),
])
const source = 'pilgrim'
const planar = o => ({ x: o.x, y: 0, z: o.z })
const digits = n => String(n).padStart(4, '0')

// Only scene-local identity and the current command are held. No persisted
// game data, timing, physics or quest mutations belong to the selector.
export function divinaInteractions(g, execute) {
  let sequence = 0
  const identities = new WeakMap()
  let serial = 0
  const identified = (o, category) => {
    if (!identities.has(o)) identities.set(o, category + ':' + digits(++serial))
    return identities.get(o)
  }
  const candidate = (o, actionId, category, priority = 0) => ({
    id: identified(o, category), actionId, position: planar(o), priority, object: o,
  })
  let scanned = [], pointing = false
  const choices = () => {
    const b = g.mount?.vehicle
    if (g.mount?.rider) return [candidate(b, 'disembark', '0')]
    const device = g.boss?.duel.device(g)
    if (device) return [candidate(device, 'duel-device', '1')]
    const t = g.target, rank = o => o === t ? 100 : 0
    return [
      ...(b ? [candidate(b, 'embark', '0', rank(b))] : []),
      ...g.friends.map(o => candidate(o, 'speak', '2', rank(o))),
      ...(g.star.taken ? [] : [candidate(g.star, 'rescue-star', '3', rank(g.star))]),
      ...g.items.filter(o => !o.taken).map(o => candidate(o, 'collect', '4', rank(o))),
      ...(g.open ? g.open.interactions.map(o=>candidate(o,'collect','7',o.witch||o.kind==='pass'?150:o.material==='herb'?-20:o.material?-10:20)) :
        g.connection?.active ? [] : [candidate(exit, 'passage', '5', rank(exit))]),
      ...(g.crate?.strength ? [candidate(g.crate, 'push', '6')] : []),
    ]
  }
  const host = worldInteractions({
    actions,
    actor: () => ({ ...planar(g.p), yaw: g.p.yaw }),
    candidates: () => (scanned = choices()),
    authorize: (_, target, rule) => {
      const o = target.object
      if (rule.id === 'disembark') return g.mount?.rider === g.p
      if (dist(g.p, o) >= rule.range) return false
      if (pointing && rule.id !== 'duel-device') {
        // A nearby guide must not consume a combat click. Explicit
        // interaction (E) still opens dialogue during an encounter.
        if(rule.id==='speak'&&g.alive.some(m=>dist(g.p,m)<rule.range+m.r&&g.canSee(g.p,m)))return false
        const d = dist(g.p,o)
        if (d > .2 && Math.abs(turn(g.p.yaw,angle(g.p,o))) > .22 + Math.atan2(o.r || .32,d)) return false
      }
      if (rule.id === 'speak' || rule.id === 'push')
        return Math.abs(turn(g.p.yaw, angle(g.p, o))) < rule.halfAngle
      return true
    },
    // Duel nodes already use the game collision/LOS query (and first-node
    // order) in Duel.device. Other legacy E targets were not LOS-gated.
    visible: (_, __, target) => (target.actionId !== 'duel-device'&&!target.object.witch) || g.canSee(g.p, target.object),
    commit: event => {
      const selected = scanned.find(c => c.id === event.targetId && c.actionId === event.actionId)
      return !!selected && execute(g.interactionPrompt(selected.object)) === true
    },
  })
  const resolve = () => {
    const focus = host.resolve(source)
    const selected = focus && scanned.find(c => c.id === focus.targetId && c.actionId === focus.actionId)
    return selected ? { focus, prompt: g.interactionPrompt(selected.object) } : null
  }
  return Object.freeze({
    visit: g.level,
    prompt(aimed = false) {
      pointing = aimed
      try { return resolve()?.prompt ?? null }
      finally { pointing = false }
    },
    use(expected) {
      let choice
      pointing = !!expected
      try { choice = resolve() }
      finally { pointing = false }
      if (expected && choice?.prompt.o !== expected) return false
      const result = host.request(source, ++sequence, choice?.focus)
      if (!result.accepted) return false
      // One logical fixed command tick per existing E edge. No extra game
      // time and no delayed action crossing scene/film/save transitions.
      host.step(host.tick + 1)
      return host.drainEvents().some(event => event.phase === 'committed')
    },
    dispose: host.dispose,
  })
}

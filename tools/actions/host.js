// A consumer, never imported by the engine. The scenario and the input edge
// are supplied separately from editable recipes. Only this object owns physics.
import { defineInteractionActions, worldInteractions, fixedStep } from '@travessia/engine'
import { rigidWorld } from '@travessia/engine/rigid-bodies'
import { projectileRuntime } from '@travessia/engine/projectiles'
export const source = { x: 0, y: 0, z: 0, yaw: Math.PI, grounded: true, moving: 0 }
const field = { step: 1, resolution: 32, height: () => 0 }
const profile = {
  speed: [8, 8],
  clock: 'remaining',
  lifetime: 1.5,
  gravity: 0,
  group: 'pilot',
  sweeps: [{ id: 'goal', radius: 0.08 }],
}
const actions = defineInteractionActions([
  { id: 'push', range: 0.86, height: 0.46, halfAngle: 1.12, durationTicks: 1, commitTick: 1 },
])
export const goal = { x: -0.24, y: 1.3, z: 3.3, r: 0.32 }
export function layout(scenario, condition) {
  const blocks = []
  if (scenario === 'push') {
    const z = condition === 'far' ? 1.7 : 0.51
    blocks.push(
      { id: 2, shape: 'box', x: -0.24, y: 0, z, halfX: 0.38, halfZ: 0.29, height: 1.04 },
      {
        id: 1,
        shape: 'box',
        x: -0.24,
        y: 1.04,
        z,
        halfX: 0.15,
        halfZ: 0.12,
        height: 0.31,
        mass: 1,
        dynamic: true,
      },
    )
  }
  if (condition === 'wall')
    blocks.push({
      id: 3,
      shape: 'box',
      x: 0,
      y: 0,
      z: scenario === 'push' ? 0.18 : 1.65,
      halfX: 1.1,
      halfZ: 0.035,
      height: 1.9,
    })
  return blocks
}
export function physicalHost(scenario, condition = 'ok') {
  const rigid = rigidWorld(field)
  const blocks = layout(scenario, condition)
  for (const b of blocks) rigid.add(b)
  const actor = { ...source, y: 1.27 },
    world = projectileRuntime({ pilot: profile })
  const events = []
  let shot = null,
    spent = false,
    missing = false,
    stepped = false,
    sequence = 0
  function anchor() {
    if (missing || scenario !== 'push') return null
    const p = rigid.pose(1)
    return { x: p.x, y: p.y + 0.155, z: p.z - 0.12 }
  }
  const enabled = () => !missing && condition !== 'deny'
  const visible = (from, to) => rigid.clearSegment(from, to, 1)
  const interaction = worldInteractions({
    actions,
    actor: () => actor,
    candidates: () => (anchor() ? [{ id: 'box', actionId: 'push', position: anchor() }] : []),
    authorize: enabled,
    visible: (_, a, t) => visible(a, t.position),
    commit(event) {
      if (!enabled() || event.targetId !== 'box' || !rigid.impulse(1, 0, 2.9)) return false
      events.push('impulse')
      return true
    },
  })
  const fixedInteraction = () => interaction.step(interaction.tick + 1)
  return {
    events,
    blocks,
    anchor,
    remove() {
      missing = true
    },
    get shot() {
      return shot
    },
    get box() {
      return scenario === 'push' ? rigid.pose(1) : null
    },
    inspect: ({ inputs }) => inputs.actor === 'pilot' && inputs.target === 'box' && !missing,
    request({ port, tick, inputs }) {
      if (spent || !enabled() || inputs.actor !== 'pilot' || inputs.target !== 'box') return false
      if (port === 'push' && scenario === 'push' && tick === 28) {
        spent = true
        const focus = interaction.resolve('pilot')
        if (focus?.targetId !== 'box' || !interaction.request('pilot', ++sequence, focus).accepted)
          return false
        fixedInteraction()
        stepped = true
        return interaction.drainEvents().some((e) => e.phase === 'committed')
      }
      if (
        port !== 'emit' ||
        !['tap', 'hold'].includes(scenario) ||
        tick !== (scenario === 'tap' ? 0 : 51) ||
        !visible(actor, goal) ||
        condition === 'far'
      )
        return false
      spent = true
      shot = world.launch('pilot', { x: -0.24, y: 1.3, z: 0.49, vx: 0, vy: 0, vz: 8, life: 1.5 }, actor)
      events.push('launch')
      return true
    },
    step() {
      if (!stepped) fixedInteraction()
      stepped = false
      rigid.step()
      if (!shot) return
      const frame = world.begin(shot, 'pilot', fixedStep, world.beginPass(), actor)
      const q = world.sweep(frame, { goal: { targets: missing ? [] : [goal] } })
      world.commitPosition(frame, q.point)
      const expired = world.advanceClock(frame)
      if (q.hit || expired) {
        const hit = !!q.hit && !expired
        const terminal = world.finish(frame, 'consume', {
          reason: hit ? 'target' : 'timeout',
          contact: hit,
        })
        if (hit) events.push('hit ' + terminal.contactId)
        shot = null
      } else world.finish(frame, 'continue')
    },
    dispose() {
      interaction.dispose()
      rigid.dispose()
    },
  }
}

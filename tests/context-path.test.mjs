import test from 'node:test'
import assert from 'node:assert/strict'
import { characterWorld } from '@travessia/engine/character-controller'
import { navigationGeometry, createNavigationMesh, routePlanner } from '@travessia/engine/navigation'
import { behaviorMovement } from '@travessia/engine/behavior/navigation'
import { behaviorBatch, createBehavior } from '@travessia/engine/behavior'
const wall = { id: 'wall', x: 0, z: 0, halfX: 0.4, halfZ: 6, top: 2, bottom: 0 }
const field = { height: () => 0 }
const recipe = {
  id: 'walk',
  initial: 'walk',
  states: [{ id: 'walk', action: { kind: 'return' } }],
  transitions: [],
  inputs: [],
  version: 1,
  senses: { range: 8, memory: 2, capacity: 3, halfAngle: 1.5 },
}
async function scene(solids, physical) {
  const controller = characterWorld(field, { extent: 6, resolution: 24 })
  controller.sync(physical)
  const mesh = await createNavigationMesh({
    ...navigationGeometry(field, solids, { extent: 6, spacing: 0.25 }),
    cellSize: 0.2,
  })
  const planner = routePlanner(mesh, field, { agents: 2, queries: 1 })
  const batch = behaviorBatch({ budget: 1 })
  const body = { x: -2, z: 0, y: 0, r: 0.25, vy: 0, yaw: Math.PI / 2, grounded: true }
  const binding = { actor: 'one', visit: 'first', home: { x: 2, z: 0 } }
  const behavior = createBehavior(recipe, binding)
  const move = behaviorMovement({ ...binding, body, controller, planner, index: 0, stallTicks: 10 })
  return {
    body,
    planner,
    step() {
      const [intent] = batch.step([
        {
          behavior,
          frame: {
            self: body,
            target: { x: 2, z: 0, id: 'two' },
            clear: (a, b) => controller.clearSegment({ ...a, y: 1 }, { ...b, y: 1 }),
          },
        },
      ])
      assert.equal(intent.mode, 'idle')
      return move.step(intent)
    },
    dispose() {
      move.dispose()
      behavior.dispose()
      planner.dispose()
      controller.dispose()
    },
  }
}
test('native occluder and disconnected Detour never authorize direct fallback', async () => {
  const s = await scene([wall], [wall])
  try {
    assert.equal(s.step().reason, 'deferred')
    s.planner.begin()
    assert.deepEqual(s.step(), { status: 'rejected', reason: 'no-route' })
    assert.equal(s.body.x, -2)
  } finally {
    s.dispose()
  }
})
test('new solid absent from bake is stopped by KCC and reported as blocked', async () => {
  const s = await scene([], [wall])
  try {
    let result
    for (let i = 0; i < 150; i++) {
      s.planner.begin()
      result = s.step()
      if (result.status === 'rejected') break
    }
    assert.equal(result.reason, 'blocked')
    assert.ok(s.body.x < -0.4)
    assert.equal(s.planner.stats.queries, 1)
  } finally {
    s.dispose()
  }
})

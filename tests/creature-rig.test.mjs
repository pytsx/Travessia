import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { fixedStep as dt } from '../engine/src/core.js'
import { createCreatureRig } from '../engine/src/creatures/rig.js'
import { createQuadruped } from '../engine/src/creatures/quadruped.js'
import { createSession } from '../tools/creatures/session.js'
import { foxSkin } from '../tools/creatures/skin.js'
import recipe from '../tools/creatures/fox.json' with { type: 'json' }
import drills from '../tools/creatures/drills.json' with { type: 'json' }

const flat = () => 0
const close = (x, y, eps = 1e-8) => assert.ok(Math.abs(x - y) < eps, x + ' vs ' + y)
const xyz = (b) => b.getWorldPosition(new Vector3())
const step = (pilot, z, extra = {}) =>
  pilot.apply({ actor: Object.freeze({ x: 0, z, yaw: 0 }), dt, ...extra })

test('opt-in joint contract is independent of the pilot, rejects invalid chains and non-finite samples', () => {
  const joints = [
    ['base', null, 0, 0, 0],
    ['pivot', 'base', 1, 0, 0],
  ]
  const generic = createCreatureRig({ version: 1, joints })
  assert.deepEqual(xyz(generic.bones.pivot).toArray(), [1, 0, 0])
  generic.dispose()
  assert.throws(() => createCreatureRig({ version: 2, joints }))
  assert.throws(() => createCreatureRig({ version: 1, joints: joints.toReversed() }))
  assert.throws(() => createCreatureRig({ version: 1, joints: [...joints, joints[1]] }))
  for (const change of [
    (r) => (r.gaits.trot.stride = 0),
    (r) => (r.legs.foot_l = r.legs.foot_r),
    (r) => r.legs.hand_l.reverse(),
    (r) => (r.pad.width = -1),
  ]) {
    const bad = structuredClone(recipe)
    change(bad)
    assert.throws(() => createQuadruped({ recipe: bad, floor: flat }))
  }
  const pilot = createQuadruped({ recipe, floor: () => NaN })
  assert.throws(() => step(pilot, 0))
  assert.throws(() => step(pilot, 0, { dt: NaN }))
  pilot.dispose()
  assert.throws(() => step(pilot, 0))
})

test('phase integrates observed translation in both directions; diagonal trot and suspended gallop', () => {
  const pilot = createQuadruped({ recipe, floor: flat })
  for (const [speed, gait] of [
    [0.62, 'walk'],
    [-0.62, 'walk'],
    [1.25, 'trot'],
    [1.68, 'trot'],
    [2.52, 'run'],
  ]) {
    pilot.reset()
    const patterns = new Set()
    let previous
    for (let i = 0; i <= 180; i++) {
      const z = i * speed * dt
      const s = step(pilot, z)
      if (i) assert.equal(s.gait, gait)
      close(s.speed, i ? Math.abs(speed) : 0)
      close(s.distance, Math.abs(z))
      close(s.cycles, Math.abs(z) / recipe.gaits[gait].stride)
      const points = s.legs.map((l) => ({ p: xyz(l.paw), planted: l.planted }))
      if (previous)
        points.forEach(({ p, planted }, j) => {
          if (planted && previous[j].planted) close(previous[j].p.distanceTo(p), 0)
        })
      previous = points
      if (i > 50) patterns.add(s.legs.map((l) => +l.planted).join(''))
    }
    if (gait === 'trot') {
      assert.ok(patterns.has('1001') && patterns.has('0110'))
      for (const p of patterns) assert.ok(['1111', '1001', '0110'].includes(p), p)
    }
    assert.equal(patterns.has('0000'), gait === 'run')
  }
  pilot.dispose()
})

test('world contacts on the actual skinned pads, level and ±18% grade, including turns and transitions', () => {
  const v = new Vector3()
  for (const grade of [0, 0.18, -0.18]) {
    const { world, pilot, state, field, actor } = createSession({ grade })
    const { mesh, pads, dispose } = foxSkin(pilot.rig, recipe)
    const modes = new Set()
    let previous,
      planted = new Map(),
      backwards = false,
      balance = 0
    const count = drills.sequence.reduce((sum, c) => sum + c.ticks, 0)
    for (let i = 0; i < count; i++) {
      const z = actor.z
      world.step(dt)
      const { root, skeleton } = pilot.rig
      root.updateMatrixWorld(true)
      skeleton.update()
      modes.add(state.gait)
      balance = Math.max(balance, state.balance)
      if (actor.z < z - 0.005 && root.rotation.y === 0) backwards = true
      close(root.position.x, actor.x)
      close(root.position.z, actor.z)
      const joints = skeleton.bones.map(xyz)
      if (previous)
        joints.forEach((p, j) =>
          assert.ok(
            p.distanceTo(previous[j]) < 0.13,
            'Discontinuous ' + skeleton.bones[j].name + ' at tick ' + i,
          ),
        )
      previous = joints
      for (const l of state.legs) {
        const { first, end } = pads.find((p) => p.slot === l.slot)
        let min = Infinity
        for (let j = first; j < end; j++) {
          mesh.getVertexPosition(j, v).applyMatrix4(mesh.matrixWorld)
          min = Math.min(min, v.y - field.height(v.x, v.z))
        }
        assert.ok(min >= 0, 'Pad below terrain ' + l.slot + ' at ' + i)
        assert.ok(l.error < 1e-6)
        if (l.planted) {
          assert.ok(min < 0.001)
          const old = planted.get(l.slot)
          if (old) close(old.distanceTo(xyz(l.paw)), 0)
          planted.set(l.slot, xyz(l.paw))
        } else planted.delete(l.slot)
        for (const joint of [l.paw, l.ankle, l.lower])
          close(xyz(joint).distanceTo(xyz(joint.parent)), joint.position.length())
      }
    }
    assert.deepEqual(modes, new Set(['stand', 'alert', 'rest', 'walk', 'trot', 'run', 'turn']))
    assert.ok(backwards && balance > 0.9 && state.balance < 0.001)
    dispose()
    world.dispose()
  }
})

test('real Rapier wall blocks a persistent navigation intent without a gait on the spot', () => {
  const { world, actor, state } = createSession({
    obstacles: [{ x: 0, z: 0, halfX: 1.5, halfZ: 0.1, bottom: -0.1, top: 1.8 }],
    sequence: [{ goal: 1, speed: 1.45, ticks: 500 }],
  })
  for (let i = 0; i < 120; i++) world.step(dt)
  assert.ok(actor.z > -0.4 && actor.z < -0.28)
  const cycles = state.cycles
  for (let i = 0; i < 90; i++) world.step(dt)
  close(state.cycles, cycles)
  assert.ok(state.legs.every((l) => l.planted))
  assert.equal(state.gait, 'stand')
  world.dispose()
})

test('fixed clock, cancellation mid-swing, recovery, independent gaze and rebase', () => {
  const demo = createSession({ sequence: [{ goal: 0.9, speed: 2.5, ticks: 150 }] })
  const { world, state, actor, pilot } = demo
  for (let i = 0; i < 11; i++) world.step(dt)
  assert.ok(state.legs.some((l) => !l.planted))
  world.pause(true)
  const cycles = state.cycles,
    z = actor.z
  assert.equal(world.step(0.1), 0)
  world.pause(false)
  demo.cancel()
  for (let i = 0; i < 70; i++) {
    const old = state.legs.map((l) => xyz(l.paw))
    world.step(dt)
    state.legs.forEach((l, j) => assert.ok(old[j].distanceTo(xyz(l.paw)) < 0.08))
  }
  close(actor.z, z)
  close(state.cycles, cycles)
  assert.ok(state.legs.every((l) => l.planted))
  const pose = { actor, yaw: 0, gaze: 1, imbalance: 1, dt }
  for (let i = 0; i < 25; i++) pilot.apply(pose)
  assert.ok(state.gaze > 0.95 && state.balance > 0.95)
  close(pilot.rig.root.rotation.y, 0)
  pilot.rebase(12, -9)
  const shifted = { actor: { x: 12, z: z - 9, yaw: 0 }, cancel: true, dt }
  for (let i = 0; i < 90; i++) pilot.apply(shifted)
  close(state.cycles, cycles)
  assert.ok(state.gaze < 0.001 && state.balance < 0.001)
  world.dispose()
})

test('an in-place turn across ±π steps without translation or a phase jump and replays after reset', () => {
  const pilot = createQuadruped({ recipe, floor: (x, z) => 0.07 * x - 0.13 * z })
  function turn() {
    pilot.reset()
    let plants = 0
    for (let i = 0; i < 150; i++) {
      const yaw = 3 + i * 0.02
      const s = step(pilot, 0, { yaw: Math.atan2(Math.sin(yaw), Math.cos(yaw)) })
      if (i) assert.equal(s.gait, 'turn')
      assert.ok(s.cycles < 3)
      close(s.distance, 0)
      if (s.legs.some((l) => !l.planted)) plants++
    }
    assert.ok(plants > 60)
    return pilot.rig.skeleton.bones.map((b) => b.matrixWorld.toArray())
  }
  assert.deepEqual(turn(), turn())
  pilot.dispose()
})

// Feasibility probe only. No swimming controller or state in the engine.
test('aquatic feasibility: a travelling wave on a five-joint spine preserves the bind lengths', async () => {
  const { AnimationClip, AnimationMixer, Quaternion, QuaternionKeyframeTrack } = await import('three')
  const joints = [
    ['base', null, 0, 0, 0],
    ['spine', 'base', 0, 0, -0.2],
    ['peduncle', 'spine', 0, 0, -0.2],
    ['fin', 'peduncle', 0, 0, -0.15],
    ['tip', 'fin', 0, 0, -0.1],
  ]
  const rig = createCreatureRig({ version: 1, joints })
  const axis = new Vector3(0, 1, 0)
  const times = Array.from({ length: 61 }, (_, i) => i * dt)
  const tracks = joints.slice(1, -1).map(
    ([name], i) =>
      new QuaternionKeyframeTrack(
        name + '.quaternion',
        times,
        times.flatMap((t) =>
          new Quaternion()
            .setFromAxisAngle(axis, (0.15 + 0.07 * i) * Math.sin(t * 2 * Math.PI - i * 0.8))
            .toArray(),
        ),
      ),
  )
  const mixer = new AnimationMixer(rig.root)
  mixer.clipAction(new AnimationClip('wave', 1, tracks)).play()
  const xs = []
  for (const t of times) {
    mixer.setTime(t)
    for (const b of rig.skeleton.bones.slice(1))
      close(xyz(b).distanceTo(xyz(b.parent)), b.position.length(), 1e-6)
    xs.push(xyz(rig.bones.tip).x)
    close(xyz(rig.bones.base).length(), 0)
  }
  assert.ok(Math.max(...xs) > 0.1 && Math.min(...xs) < -0.1)
  close(xs[0], xs.at(-1))
  mixer.stopAllAction()
  mixer.uncacheRoot(rig.root)
  rig.dispose()
})

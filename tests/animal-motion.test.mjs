import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { fixedStep as dt } from '../engine/src/core.js'
import { createQuadruped } from '../engine/src/creatures/quadruped.js'
import { fingerprint } from '../tools/animal-motion/reference.mjs'
import fox from '../tools/creatures/fox.json' with { type: 'json' }
import dog from '../tools/animal-motion/mountain-dog.json' with { type: 'json' }
import light from '../tools/animal-motion/fox-motion.json' with { type: 'json' }
import heavy from '../tools/animal-motion/dog-motion.json' with { type: 'json' }

const floor = (x, z) => 0.12 * z + 0.08 * x
const close = (x, y) => assert.ok(Math.abs(x - y) < 1e-8, x + ' vs ' + y)
const xyz = (b) => b.getWorldPosition(new Vector3())

test('unconfigured #205 matches the integrated dd376d1 fixed sequence (957 ticks)', () => {
  assert.equal(fingerprint(), 'af3b74b31ef86dd5ce23a1560d65c83b7fadefac9f78aa8776608d6b8fdb2de1')
})

test('version, proportional bounds, phase windows and rig pairing', () => {
  for (const edit of [
    (p) => (p.version = 7),
    (p) => (p.body.response = 0),
    (p) => (p.timing.gallopLead = 0.4),
    (p) => (p.timing.pairLead = 0.2),
    (p) => (p.limits.jump = Infinity),
    (p) => (p.lateral.stride = 0.4),
    (p) => (p.timing.turnStride = 1),
    (p) => (p.limits.maxLift = 0.03),
  ]) {
    const profile = structuredClone(light)
    edit(profile)
    assert.throws(() => createQuadruped({ recipe: fox, profile, floor }), RangeError)
  }
  assert.throws(() => createQuadruped({ recipe: fox, profile: heavy, floor }), RangeError)
})

for (const [label, recipe, profile] of [
  ['light', fox, light],
  ['heavy', dog, heavy],
]) {
  test(label + ' rig uses measured displacement, not intention, for all supported gaits', () => {
    for (const [gait, vx, vz, dyaw] of [
      ['slow', 0, 0.31, 0],
      ['walk', 0, 0.68, 0],
      ['reverse', 0, -0.66, 0],
      ['trot', 0, 1.37, 0],
      ['run', 0, 2.3, 0],
      ['lateral', 0.34, 0, 0],
      ['lateral', -0.34, 0, 0],
      ['turn', 0, 0, 1.48],
      ['turn', 0, 0, -1.48],
    ]) {
      const pilot = createQuadruped({ recipe, profile, floor })
      const radius = Math.max(
        ...Object.values(recipe.legs).map(([id]) => {
          const p = pilot.rig.bones[id].position
          return Math.hypot(p.x, p.z)
        }),
      )
      let previous,
        flights = 0
      for (let i = 0; i < 190; i++) {
        const yaw = dyaw * i * dt,
          actor = Object.freeze({ x: vx * i * dt, z: vz * i * dt, yaw, moving: 50 })
        const s = pilot.apply({ actor, dt })
        if (i) assert.equal(s.gait, gait)
        const stride = (recipe.gaits[gait] ?? profile[gait])?.stride
        close(
          s.cycles,
          i *
            dt *
            (dyaw ? (radius * Math.abs(dyaw)) / (0.65 * recipe.gaits.walk.stride) : Math.hypot(vx, vz) / stride),
        )
        assert.equal(s.outsideEnvelope, false)
        const row = s.legs.map((l) => ({ p: xyz(l.paw), down: l.planted }))
        if (!s.supports) flights++
        for (let j = 0; j < 4; j++) {
          const { p, down } = row[j]
          if (previous && down && previous[j].down) close(p.distanceTo(previous[j].p), 0)
          if (j % 2 === 0) {
            const gap = p.clone().sub(row[j + 1].p)
            assert.ok(gap.x * Math.cos(yaw) - gap.z * Math.sin(yaw) > recipe.pad.width, gait + ' ' + i)
          }
          assert.ok(s.legs[j].error < 1e-6)
        }
        previous = row
      }
      assert.equal(flights > 0, gait === 'run', gait)
      pilot.dispose()
    }
  })
  test(label + ' rig can shift load at rest and cancel without root motion or intent-driven jumps', () => {
    const pilot = createQuadruped({ recipe, profile, floor })
    const actor = Object.freeze({ x: 0, z: 0, yaw: 0, moving: 4, jump: true, grounded: true })
    let s
    for (let i = 0; i < 90; i++) s = pilot.apply({ actor, dt, posture: 'rest', gaze: 2, shift: 1 })
    assert.equal(s.gait, 'rest')
    assert.ok(s.loadShift > 0.025 && s.gaze <= profile.limits.head)
    for (let i = 0; i < 90; i++) s = pilot.apply({ actor, dt, posture: 'rest', shift: 1, cancel: true })
    assert.ok(s.loadShift < 0.001 && s.gaze < 0.001 && s.supports === 4)
    close(s.cycles, 0)
    assert.throws(() => pilot.apply({ actor: { ...actor, grounded: false, y: NaN }, dt }))
    pilot.dispose()
  })
}

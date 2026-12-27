import test from 'node:test'
import assert from 'node:assert/strict'
import { fixedStep } from '../engine/src/core.js'
import { turnTrial, arcs } from '../tools/animal-motion/turns.js'
import { measureTurns } from '../tools/animal-motion/turn-metrics.js'
import { animals, trial } from '../tools/animal-motion/trial.js'
import { createQuadruped } from '../engine/src/creatures/quadruped.js'

for (const animal of ['fox', 'dog']) {
  test(animal + ' | turn cadence, yaw continuity, support and recovery on both turn directions', () => {
    const { recipe } = animals[animal]
    for (const mode of ['pivot', 'walk', 'run'])
      for (const angle of arcs)
        for (const sign of [1, -1]) {
          const id = [animal, mode, angle, sign].join(' ')
          const sample = turnTrial({
            animal,
            mode,
            angle,
            sign,
            terrain: angle === 'curve' ? 'uneven' : sign > 0 ? 'flat' : 'slope',
            factories: [({ recipe, floor }) => createQuadruped({ recipe, floor }), createQuadruped],
          })
          const {
            stats: [approved, corrected],
          } = measureTurns(sample, animal)
          assert.ok(corrected.minWidth > recipe.pad.width, id + ' separation')
          assert.ok(corrected.ik < 1e-6 && corrected.anchorSlip < 1e-6, id + ' contact')
          assert.ok(corrected.maxStep < 0.12 && corrected.overshoot === 0, id + ' reach')
          assert.ok(corrected.finalOffset < 0.002 && corrected.finalSupports === 4, id + ' recovery')
          for (const joint of ['trunk', 'head', 'shoulders', 'pelvis']) {
            assert.ok(
              corrected.maxRateChange[joint] < approved.maxRateChange[joint],
              id + ' transition ' + joint,
            )
          }
          if (mode === 'pivot' && angle !== 'curve') {
            assert.ok(Math.abs(corrected.cycles - approved.cycles) < 1e-8, id + ' phase')
            assert.equal(corrected.plants, approved.plants, id + ' contacts')
            assert.ok(corrected.dual <= approved.dual + 1, id + ' diagonal support')
            assert.ok(corrected.maxRate.trunk < approved.maxRate.trunk, id + ' peak torso yaw')
            assert.ok(corrected.maxHeadLead > 0.08 && corrected.maxPelvisLag > 0.06, id + ' follow through')
          }
        }
  })
  test(animal + ' | wall, simultaneous yaw, interrupted turn, pause and restart at different speeds', () => {
    const run = () => {
      const session = trial({
        animal,
        solids: [{ x: 0, z: 0, halfZ: 0.1, halfX: 1.2, top: 1.5, bottom: -0.1 }],
        sequence: [{ ticks: 600, z: 1, speed: 1.45 }],
      })
      const {
        world,
        states: [v],
        frame,
        actor,
      } = session
      const rows = []
      function advance(n) {
        for (let i = 0; i < n; i++) {
          world.step(fixedStep)
          for (const leg of v.legs) assert.ok(leg.error < 1e-6)
          rows.push([actor.x, actor.z, frame.yaw, v.cycles, v.turnBlend, v.supports])
        }
      }
      advance(120)
      const stopped = v.cycles
      advance(30)
      assert.equal(stopped, v.cycles)
      session.manual({ turn: 1.54, speed: 0 })
      advance(33)
      assert.ok(v.cycles > stopped && v.turnBlend > 0.95)
      session.cancel()
      const yaw = frame.yaw,
        cycles = v.cycles
      world.pause(true)
      assert.equal(world.step(0.1), 0)
      world.pause(false)
      advance(52)
      assert.equal(frame.yaw, yaw)
      assert.equal(v.cycles, cycles)
      assert.equal(v.supports, 4)
      assert.ok(v.turnBlend < 0.001)
      session.manual({ turn: -1.54, speed: 0 })
      advance(155)
      for (const speed of [0.32, 0.76, 1.38, 2.34, 0.65]) {
        session.manual({ turn: 0.65, follow: true, speed })
        advance(12)
        assert.ok(Math.abs(v.speed - speed) < 0.01)
      }
      world.dispose()
      return rows
    }
    assert.deepEqual(run(), run())
  })
}

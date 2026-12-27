import test from 'node:test'
import assert from 'node:assert/strict'
import { fixedStep } from '../engine/src/core.js'
import { animalPresentation, animalCapability } from '../engine/src/creatures/action-view.js'
import { measure } from '../tools/animal-motion/metrics.js'
import { animals, trial } from '../tools/animal-motion/trial.js'
import focus from '../tools/animal-motion/focus.json' with { type: 'json' }

for (const animal of ['fox', 'dog']) {
  test(
    animal + ' skinned paws follow Rapier and the same terrain triangles through the entire course',
    () => {
      for (const terrain of ['flat', 'slope', 'uneven']) {
        const m = measure({ animal, terrain })
        assert.ok(m.peakY > 0.12 && m.flightTicks > 10 && m.runSuspension > 0)
        assert.ok(m.plants > 100 && m.overshoot === 0)
        assert.ok(m.minGap >= 0 && m.maxGap < 0.0015)
        assert.ok(m.error < 1e-6 && m.slip < 1e-6)
        assert.ok(m.minWidth > animals[animal].recipe.pad.width)
        assert.ok(m.maxJointStep < 0.14 && m.maxPawStep < 0.12)
        for (const state of ['flight', 'landing', 'accelerate', 'brake'])
          assert.ok(m.transitions.includes(state))
        for (const gait of [
          'slow',
          'walk',
          'trot',
          'run',
          'reverse',
          'lateral',
          'turn',
          'rest',
          'alert',
          'jump',
          'land',
        ])
          assert.ok(m.gaits.includes(gait), gait)
      }
    },
  )
  test(
    animal + ' blocked capsule, phase freeze, interruption, physical landing and deterministic replay',
    () => {
      const demo = trial({
        animal,
        solids: [{ x: 0, z: 0, halfZ: 0.1, halfX: 1.2, top: 1.5, bottom: -0.1 }],
        sequence: [{ ticks: 600, speed: 1.45, z: 1 }],
      })
      const s = demo.states[0]
      for (let i = 0; i < 120; i++) demo.world.step(fixedStep)
      assert.ok(demo.actor.z > -0.4 && demo.actor.z < -0.28)
      const cycles = s.cycles
      for (let i = 0; i < 60; i++) demo.world.step(fixedStep)
      assert.equal(s.cycles, cycles)
      assert.equal(s.supports, 4)
      demo.world.dispose()

      function replay() {
        const session = trial({ animal, sequence: [{ ticks: 480, z: 0.92, speed: 0.6, jump: true }] })
        const {
          world,
          states: [view],
        } = session
        const samples = []
        for (let i = 0; i < 100; i++) {
          if (i === 7) {
            assert.ok(view.airborne)
            session.cancel()
            const before = [view.clearance, view.cycles]
            world.pause(true)
            assert.equal(world.step(0.1), 0)
            assert.deepEqual([view.clearance, view.cycles], before)
            world.pause(false)
          }
          if (i === 58) {
            assert.equal(view.supports, 4)
            assert.ok(!view.airborne)
            session.cancel(false)
          }
          world.step(fixedStep)
          if (view.airborne) assert.equal(view.supports, 0)
          samples.push([view.cycles, view.gait, ...view.legs.map((l) => l.contact.toArray())])
        }
        assert.ok(view.speed > 0.55)
        world.dispose()
        return samples
      }
      assert.deepEqual(replay(), replay())
    },
  )
}

test('movement view reauthorizes each sample, honors the assigned masks, fade and ownership', () => {
  const track = { ...focus.tracks[0], start: 0, end: 36, params: { intensity: 0.8, target: 'approved' } }
  const meta = { mode: 'preview', inputs: { actor: 'visitor' }, tracks: [track] }
  assert.throws(() => animalCapability.validate({ ...track, mask: ['hand'] }))
  assert.deepEqual(animalCapability.lanes(track), ['animal-gaze', 'animal-shift'])
  let allowed = false,
    releases = 0
  const calls = []
  const open = animalPresentation({
    authorize: (i) => allowed && i.actor === 'visitor' && i.target === 'approved' && i.priority === 32,
    acquire() {
      return {
        write: (...args) => calls.push(args),
        release() {
          releases++
        },
      }
    },
  })(meta)
  assert.equal(open(), null)
  allowed = true
  const lease = open()
  lease.sample({ tick: 10, fade: 0.5, cancelled: true })
  assert.deepEqual(calls[0][0].mask, track.mask)
  assert.deepEqual(calls[0].slice(1), [0.4, true])
  allowed = false
  assert.equal(lease.sample({ tick: 11, fade: 1, cancelled: false }), false)
  assert.equal(calls.length, 1)
  lease.dispose()
  lease.dispose()
  assert.equal(releases, 1)
})

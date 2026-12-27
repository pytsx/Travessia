import test from 'node:test'
import assert from 'node:assert/strict'
import { prepareCharacters } from '@travessia/engine/character-controller'
import { fixedStep } from '@travessia/engine'
import { station, command } from '../tools/attributes/station.js'
import recipe from '../engine/examples/attributes/station.json' with { type: 'json' }
await prepareCharacters()
const apply = (operation, effect) => command(operation, 'apply', { effect })
const energy = (op, kind, amount) =>
  command(op, kind, { attribute: 'energy', amount, ...(kind === 'reserve' ? { duration: 30 } : {}) })

test('neutral energy: hold, release, spend exactly once, insufficient balance and ceiling', (t) => {
  const { service: s, world } = station(recipe)
  t.after(() => world.dispose())
  const hold = energy('h', 'reserve', 50)
  assert.equal(s.request(hold).after.available, 20)
  assert.equal(s.request(hold).reason, 'duplicate')
  assert.equal(s.request(energy('spend', 'consume', 21)).reason, 'insufficient')
  assert.equal(s.request(command('abandon', 'release', { reservation: 'h' })).after.available, 70)
  s.request(energy('r', 'reserve', 40))
  const pay = command('pay', 'settle', { reservation: 'r' })
  assert.equal(s.request(pay).after.current, 30)
  assert.equal(s.request(pay).reason, 'duplicate')
  assert.equal(s.request(energy('take', 'consume', 31)).reason, 'insufficient')
  assert.equal(s.request(energy('recharge', 'recover', 80)).after.current, 100)
})

test('neutral periodic recovery: mute by immunity, pause and cancel between pulses', (t) => {
  const { service: s, world, pause } = station(recipe)
  t.after(() => world.dispose())
  const immune = (value) => command('flag' + value, 'set', { attribute: 'immune', value })
  s.request(immune(true))
  assert.equal(s.request(apply('blocked', 'charge')).reason, 'immune')
  s.request(immune(false))
  s.request(apply('start', 'charge'))
  for (let i = 0; i < 29; i++) world.step(fixedStep)
  pause(true)
  for (let i = 0; i < 120; i++) world.step(fixedStep)
  assert.equal(s.tick, 29)
  assert.equal(s.inspect('unit').attributes.energy.current, 70)
  pause(false)
  world.step(fixedStep)
  assert.equal(s.inspect('unit').attributes.energy.current, 75)
  assert.equal(s.request(command('stop', 'cancel', { instance: 'start' })).status, 'cancelled')
  for (let i = 0; i < 250; i++) world.step(fixedStep)
  assert.equal(s.inspect('unit').attributes.energy.current, 75)
})

function trace(hz, wall = false) {
  const { service: s, world, actor } = station(recipe, { wall })
  try {
    s.request(apply('a', 'slow'))
    s.request(apply('b', 'load'))
    s.request(apply('c', 'charge'))
    assert.equal(s.inspect('unit').attributes.speed.effective, 3.125)
    const samples = []
    for (let i = 1; i <= hz * 5; i++) {
      world.step(1 / hz)
      if (i % hz === 0) {
        if (i === hz) assert.equal(s.request(apply('renew', 'slow')).instance, 'a')
        const a = s.inspect('unit').attributes
        samples.push([s.tick, a.speed.effective, a.energy.current, actor.x, actor.y, actor.z, actor.vz])
      }
    }
    return { samples, events: s.events(), state: s.checkpoint() }
  } finally {
    world.dispose()
    assert.equal(s.stats().active, 0)
  }
}
test('native locomotion and Rapier with identical 10/30/60/120 Hz traces and a solid barrier', () => {
  const ref = trace(60)
  for (const hz of [10, 30, 120]) assert.deepEqual(trace(hz), ref)
  assert.deepEqual(
    ref.samples.map((a) => a.slice(0, 3)),
    [
      [60, 3.125, 80],
      [120, 3.75, 90],
      [180, 3.75, 100],
      [240, 6, 100],
      [300, 6, 100],
    ],
  )
  assert.deepEqual(
    ref.events.filter((e) => e.reason === 'pulse').map((e) => e.tick),
    [30, 60, 90, 120, 150, 180, 210, 240],
  )
  assert.ok(ref.samples[0][5] < -2 && ref.samples[0][5] > -3.125)
  assert.ok(ref.samples[4][5] < -18)
  const stopped = trace(60, true).samples.at(-1)[5]
  assert.ok(stopped > -1.6 && stopped < -1.4, String(stopped))
})

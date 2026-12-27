import test from 'node:test'
import assert from 'node:assert/strict'
import { compileAttributes } from '@travessia/engine/attributes'
const number = (id) => ({
  id,
  type: 'number',
  base: 4,
  min: 0,
  max: 10,
  unit: 'm/s',
  round: 'none',
  override: false,
})
const effect = (id, attribute) => ({
  id,
  category: 'motion',
  delay: 0,
  duration: 90,
  stack: 'unique',
  intensity: 1,
  modifier: { attribute, op: 'multiply', value: 0.5 },
})
const recipe = () => ({
  version: 1,
  attributes: [
    number('speed'),
    number('pace'),
    { id: 'active', type: 'flag', base: true, override: true },
    { id: 'mode', type: 'state', base: 'idle', values: ['idle', 'ready'], override: true },
  ],
  effects: [{ ...effect('slow', 'speed'), when: { attribute: 'active', op: 'eq', value: true } }],
})
test('attribute v1: immutable independent copy and roundtrip', () => {
  const r = recipe(),
    p = compileAttributes(r)
  r.effects[0].modifier.value = 4
  assert.equal(p.effects.slow.modifier.value, 0.5)
  assert.throws(() => p.attributes.mode.values.push('invalid'))
  assert.deepEqual(compileAttributes(JSON.parse(JSON.stringify(p.recipe))), p)
})
test('attribute v1: rejects invalid data before creating a session', () => {
  for (const edit of [
    (r) => (r.version = 2),
    (r) => r.attributes.push(number('speed')),
    (r) => (r.attributes[0].base = NaN),
    (r) => (r.attributes[0].round = 'auto'),
    (r) => (r.attributes[0].min = 9),
    (r) => (r.attributes[0].id = 'constructor'),
    (r) => (r.attributes[2].base = 1),
    (r) => r.attributes[3].values.push('idle'),
    (r) => (r.effects[0].delay = -1),
    (r) => (r.effects[0].duration = 36001),
    (r) => (r.effects[0].when.value = 'true'),
    (r) => (r.effects[0].immunity = 'pace'),
    (r) => (r.effects[0].modifier.op = 'override'),
    (r) => (r.effects[0].resistance = 'unknown'),
    (r) => (r.effects[0].modifier.value = 'x * 2'),
    (r) => (r.effects[0].script = 'external'),
    (r) => (r.effects[0].stack = 'stack'),
    (r) => (r.attributes = Array.from({ length: 33 }, (_, i) => number('a' + i))),
    (r) => (r.effects[0].when.attribute = 'speed'),
    (r) => (r.effects[0].when = null),
    (r) => (r.extra = r),
    (r) => (r.attributes.length = 20000),
    (r) =>
      Object.defineProperty(r, 'hidden', {
        get() {
          throw Error('accessor executed')
        },
      }),
  ]) {
    const r = recipe()
    edit(r)
    assert.throws(() => compileAttributes(r), /Invalid attributes:/, String(edit))
  }
  const r = recipe()
  r.effects[0].when = { attribute: 'pace', op: 'gte', value: 1 }
  r.effects.push({ ...effect('other', 'pace'), when: { attribute: 'speed', op: 'lt', value: 2 } })
  assert.throws(() => compileAttributes(r), /cycle/)
})

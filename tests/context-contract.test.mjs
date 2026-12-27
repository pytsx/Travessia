import test from 'node:test'
import assert from 'node:assert/strict'
import { compileBehavior, behaviorSchema } from '../engine/src/behavior/contract.js'
const base = {
  version: 1,
  id: 'watch',
  initial: 'rest',
  senses: { range: 12, halfAngle: 1, memory: 3, capacity: 4 },
  inputs: ['danger'],
  states: [
    { id: 'rest', action: { kind: 'rest' } },
    { id: 'alarm', action: { kind: 'alert' } },
  ],
  transitions: [
    { id: 'warn', from: 'rest', to: 'alarm', priority: 5, when: [{ fact: 'danger', op: 'eq', value: true }] },
  ],
}
test('inspector schema, bounded strict copy and references', () => {
  const value = structuredClone(base),
    p = compileBehavior(value)
  value.states[0].action.kind = 'wait'
  assert.equal(p.byId.rest.action.kind, 'rest')
  assert.equal(behaviorSchema.properties.senses.properties.halfAngle.unit, 'rad')
  assert.throws(() => (p.byId.rest.id = 'other'))
  for (const patch of [
    { version: 2 },
    { initial: 'ghost' },
    { states: [...base.states, base.states[0]] },
    { inputs: ['kind'] },
    { transitions: [] },
    { inputs: [] },
    { eval: 'x' },
    { states: Array(65).fill(base.states[0]) },
    { senses: { ...base.senses, memory: Infinity } },
    { transitions: [{ ...base.transitions[0], to: 'ghost' }] },
  ])
    assert.throws(() => compileBehavior({ ...base, ...patch }), /behavior/)
  for (const action of [
    { kind: 'request' },
    { kind: 'patrol' },
    { kind: 'rest', speed: 1 },
    { kind: 'explore', region: { min: { x: 1, z: 0 }, max: { x: 0, z: 1 } } },
    { kind: 'attack' },
    { kind: 'wait', hp: 1 },
  ])
    assert.throws(() => compileBehavior({ ...base, states: [{ id: 'rest', action }, base.states[1]] }))
})
test('reject instant cycles, permit timed return', () => {
  const a = { ...base.transitions[0], when: [] },
    b = { ...a, id: 'back', from: 'alarm', to: 'rest' }
  assert.throws(() => compileBehavior({ ...base, transitions: [a, b] }), /cycle/)
  compileBehavior({ ...base, transitions: [a, { ...b, after: 1 }] })
})

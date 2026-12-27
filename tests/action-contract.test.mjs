import { test } from 'node:test'
import assert from 'node:assert/strict'
import { actionRegistry, compileAction, actionInputs } from '@travessia/engine/actions'
const registry = actionRegistry([
  { id: 'signal', kind: 'hand', version: 1, params: { intensity: 'intensity' }, lanes: () => ['r'] },
  { id: 'send', kind: 'port', version: 1 },
])
const track = {
  id: 'first',
  phase: 'a',
  offset: 0,
  ticks: 10,
  use: 'signal',
  version: 1,
  params: { intensity: '$intensity' },
  mask: [],
  priority: 2,
  curve: 'smooth',
  fade: 2,
}
const doc = {
  version: 1,
  id: 'welcome',
  revision: 2,
  seed: 83,
  inputs: { actor: 'actor', intensity: 'intensity' },
  facts: { ready: 'flag' },
  policy: { concurrency: 'deny', suspend: 'pause', release: 6 },
  phases: [{ id: 'a', ticks: 20 }],
  tracks: [track, { ...track, id: 'last', after: 'first' }],
  markers: [
    { id: 'go', phase: 'a', offset: 10, use: 'send', version: 1, when: { fact: 'ready', equals: true } },
  ],
}
test('action v1: immutable round trip, dependency timing and typed inputs', () => {
  const plan = compileAction(doc, registry)
  assert.deepEqual(plan, compileAction(JSON.parse(JSON.stringify(plan.recipe)), registry))
  assert.equal(plan.tracks[1].start, 10)
  assert.throws(() => {
    plan.recipe.tracks[1].params.intensity = 4
  })
  assert.ok(!Object.isFrozen(track))
  for (const input of [
    { actor: 'me' },
    { actor: 'me', intensity: 1.01 },
    { actor: 'me', intensity: 1, key: 'x' },
  ])
    assert.throws(() => actionInputs(plan, input))
})
test('action v1: rejects unknown fields, scripts, circular dependencies, invalid facts, impossible markers and occupancy', () => {
  for (const patch of [
    { version: 2 },
    { revision: 0 },
    { run: () => true },
    { seed: NaN },
    { phases: [{ id: 'a', ticks: 3601 }] },
    { facts: { ready: 'text' } },
    { markers: [{ ...doc.markers[0], offset: 20 }] },
    { markers: Array(33).fill(doc.markers[0]) },
    { tracks: [{ ...track, after: 'first' }] },
    { tracks: [track, { ...track, id: 'other' }] },
    ...[
      { after: 'no' },
      { params: { intensity: '$actor' } },
      { mask: ['r', 'r'] },
      { use: 'send' },
      { version: 3 },
      { use: 'constructor' },
      { params: { intensity: 8 } },
    ].map((p) => ({ tracks: [{ ...track, ...p }] })),
  ])
    assert.throws(() => compileAction({ ...doc, ...patch }, registry))
  let called = false
  const accessor = Object.defineProperty({ ...doc }, 'seed', {
    get() {
      called = true
    },
  })
  assert.throws(() => compileAction(accessor, registry))
  assert.equal(called, false)
})

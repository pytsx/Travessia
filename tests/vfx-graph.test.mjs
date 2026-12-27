import test from 'node:test'
import assert from 'node:assert/strict'
import { lowerVfxGraph } from '../engine/src/vfx-graph.js'
import { compileVfx } from '@travessia/engine/vfx'
const doc = {
  version: 2,
  id: 'sample',
  parameters: { size: 0.1 },
  channels: { gain: { min: 0, max: 1, default: 0 } },
  anchors: [{ id: 'mid', from: 'l', to: 'r' }],
  presets: { warm: { type: 'halo', size: '$size' } },
  components: [{ id: 'group', children: [{ id: 'sun', use: 'warm', override: { socket: 'mid' } }] }],
}
const compile = (patch, options = {}) => lowerVfxGraph({ ...doc, ...patch }, options, compileVfx)
test('graph lowers reusable components without mutating source', () => {
  const result = compile({}, { size: 0.2 })
  assert.equal(result.components[0].id, 'group/sun')
  assert.equal(result.components[0].size, 0.2)
  assert.equal(doc.parameters.size, 0.1)
  assert.deepEqual(result.external, ['l', 'r'])
})
test('reject cycles, duplicates, unsupported inputs and executable or unbounded data', () => {
  const layer = { id: 'a', type: 'core' }
  for (const patch of [
    { id: '__proto__' },
    {
      anchors: [
        { id: 'a', from: 'b' },
        { id: 'b', from: 'a' },
      ],
    },
    { parameters: { a: 'https://host' } },
    { components: [layer, layer] },
    { channels: { time: { min: 0, max: 1, default: 0 } } },
    ...[
      { use: 'missing' },
      { type: 'filament' },
      { shader: 'bad' },
      { url: 'file:' },
      { size: NaN },
      { strands: 200 },
      { gradient: ['#ffffff', 'x'] },
      { bind: [{ input: 'bad', field: 'size', curve: [0, 1] }] },
      { bind: [{ input: 'gain', field: 'size', curve: [0, Infinity] }] },
    ].map((x) => ({ components: [{ ...layer, ...x }] })),
  ])
    assert.throws(() => compile(patch))
})

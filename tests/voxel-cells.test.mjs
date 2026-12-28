import test from 'node:test'
import assert from 'node:assert/strict'
import { createVoxelField, voxelCellRecipe } from '@travessia/engine/voxel-world'
import { terrain, recipe } from '../examples/voxel-cells/terrain.js'
import { bakeSelvaVoxelProof } from '../games/divina-comedia/src/selva-voxel-source.js'
import { physical, collisionHash, meshHash, meshes, stock, topology } from '../tools/voxel-cells/measure.mjs'

const clone = (o) => JSON.parse(JSON.stringify(o))
const dig = (f, center) => ({ revision: f.revision, mode: 'dig', center, workBudget: 10000 })
const fill = (f, center, ticket) => ({
  revision: f.revision,
  mode: 'fill',
  center,
  ticket,
  workBudget: 10000,
})
const seam = [16, 8, 8],
  target = [13, 8, 8]
function validate(f) {
  const data = meshes(f),
    stats = topology(data)
  for (const k of ['boundary', 'nonManifold', 'unbalanced', 'degenerate', 'repeated', 'inconsistentNormals'])
    assert.equal(stats[k], 0, k)
  assert.equal(stats.volumeM3 > 0, true)
  assert.deepEqual(stats.materials, [0, 1, 2])
  return { shape: physical(f), mesh: meshHash(data), collision: collisionHash(data), stock: stock(f) }
}

test('exact inverse across XYZ seams and a JSON reload with custody still in transit', () => {
  const f = createVoxelField(recipe),
    original = validate(f)
  const before = f.cells.read(seam),
    proposal = f.prepare(dig(f, seam)),
    stale = f.prepare(dig(f, seam))
  assert.equal(proposal.keys.length, 8)
  assert.equal(proposal.matter.connections.length, 7)
  assert.equal(f.cells.carried().length, 0)
  const save = proposal.commit()
  assert.throws(() => stale.commit(), /Stale/)
  assert.throws(() => proposal.commit(), /Stale/)
  assert.equal(f.cells.read(seam).occupied, false)
  const after = validate(f)
  assert.notEqual(after.mesh, original.mesh)
  assert.notEqual(after.collision, original.collision)
  assert.deepEqual(after.stock, original.stock)
  const g = createVoxelField(clone(recipe), clone(save)),
    [record] = g.cells.carried()
  assert.equal(record.volumeM3, 0.125)
  assert.equal(record.material, before.material)
  assert.equal(record.massKg, before.massKg)
  assert.equal(record.shapeQ, before.shapeQ)
  assert.deepEqual(validate(g), after)
  const reset = g.prepare(fill(g, seam, record.ticket)).commit()
  assert.deepEqual(reset.deltas, [])
  assert.deepEqual(reset.carried, [])
  assert.equal(reset.revision, 2)
  assert.deepEqual(validate(g), original)
  assert.deepEqual(g.cells.read(seam), before)
  assert.throws(() => g.prepare(fill(g, target, record.ticket)), /spent/)
  console.log('Physical, render and collider SHA-256', original)
})

test('real Selva source and existing signed field preserve every sample, PBR group and mesh at adoption', () => {
  for (const source of [terrain, bakeSelvaVoxelProof({ fine: true, natural: true }).recipe]) {
    const legacy = createVoxelField(source),
      candidate = createVoxelField(voxelCellRecipe(source))
    for (let z = 0; z <= legacy.dims[2]; z++)
      for (let y = 0; y <= legacy.dims[1]; y++)
        for (let x = 0; x <= legacy.dims[0]; x++)
          assert.deepEqual(candidate.sample(x, y, z), legacy.sample(x, y, z))
    assert.deepEqual(meshes(candidate), meshes(legacy))
    assert.throws(() => createVoxelField(source, candidate.snapshot()))
    assert.throws(() => createVoxelField(candidate.cells.contract, legacy.snapshot()))
    assert.throws(() => candidate.prepare({ ...dig(candidate, seam), radius: 1, material: 0 }))
  }
})

test('material permutation survives transfer, repeat moves, independent removal and inverse in a different order', () => {
  let f = createVoxelField(recipe)
  const before = stock(f),
    canonical = physical(f),
    start = f.cells.read(seam)
  f.prepare(dig(f, seam)).commit()
  const untouched = f.snapshot()
  for (const req of [
    fill(f, [4, 3, 4], 1),
    fill(f, target, 77),
    dig(f, seam),
    dig(f, [0, 4, 4]),
    dig(f, [1.1, 4, 4]),
    dig(f, new Array(3)),
  ])
    assert.throws(() => f.prepare(req))
  assert.deepEqual(f.snapshot(), untouched)
  f.prepare(fill(f, target, 1)).commit()
  f = createVoxelField(recipe, clone(f.snapshot()))
  const moved = f.cells.read(target)
  assert.equal(moved.home, start.id)
  assert.equal(moved.massKg, start.massKg)
  assert.equal(moved.material, start.material)
  assert.equal(f.sample(...target)[0], 144)
  assert.deepEqual(validate(f).stock, before)
  assert.throws(() => f.prepare(fill(f, seam, 1)))
  f.prepare(dig(f, target)).commit()
  const other = [4, 3, 4]
  f.prepare(dig(f, other)).commit()
  const ticket = f.cells.carried()[1].ticket
  f.prepare(fill(f, seam, 3)).commit()
  f.prepare(fill(f, other, ticket)).commit()
  for (let n = 0; n < 60; n++) {
    const p = f.prepare(dig(f, other))
    p.commit()
    const dst = n % 2 ? [4, 12, 4] : other
    f.prepare(fill(f, dst, p.target)).commit()
    if (dst !== other) {
      const second = f.prepare(dig(f, dst))
      second.commit()
      f.prepare(fill(f, other, second.target)).commit()
    }
    f = createVoxelField(recipe, clone(f.snapshot()))
  }
  assert.deepEqual(stock(f), before)
  assert.equal(physical(f), canonical)
})

test('save rejects absent, forged or duplicate mass, wrong palettes, sparse arrays and unknown behaviors', () => {
  const f = createVoxelField(recipe),
    s = f.prepare(dig(f, seam)).commit()
  const reject = (change) => {
    const bad = clone(s)
    change(bad)
    assert.throws(() => createVoxelField(recipe, bad))
  }
  reject((o) => {
    o.carried = []
    o.revision = 2
  })
  reject((o) => {
    o.deltas = []
  })
  reject((o) => {
    o.carried.push([...o.carried[0]])
    o.revision = 2
  })
  reject((o) => {
    o.carried[0][0] = 0
  })
  reject((o) => {
    o.carried[0][1]++
  })
  reject((o) => {
    o.deltas[0][1] = o.deltas[0][0]
  })
  reject((o) => {
    delete o.deltas[0][1]
  })
  reject((o) => {
    o.version = 2
  })
  reject((o) => {
    o.revision = 0
  })
  reject((o) => {
    o.extra = {}
  })
  assert.throws(() => createVoxelField(voxelCellRecipe({ ...terrain, seed: 1 }), s))
  const moved = f.prepare(fill(f, target, 1)).commit()
  assert.throws(() => createVoxelField(recipe, { ...moved, deltas: moved.deltas.slice(1) }))
  for (const patch of [
    { behavior: 'granular' },
    { hardnessPa: NaN },
    { cohesionPa: -1 },
    { shearPa: '1' },
    { gravity: true },
  ]) {
    const input = structuredClone(recipe)
    Object.assign(input.structure['dry-loam'], patch)
    assert.throws(() => createVoxelField(input))
  }
  const configured = clone(recipe)
  configured.structure['dry-loam'].compressionPa = 1
  assert.equal(createVoxelField(configured).cells.contract.structure['dry-loam'].compressionPa, 1)
  assert.throws(() => createVoxelField(configured, s))
})

test('local derivation, bounded graph and stable isolated material without support', () => {
  const f = createVoxelField(recipe),
    local = [4, 4, 4],
    above = [4, 13, 4],
    before = meshes(f)
  for (const row of Object.values(recipe.structure)) {
    assert.equal(row.behavior, 'stable')
    assert.equal(row.hardnessPa, null)
  }
  const search = f.cells.component(local, 9)
  assert.equal(search.cells.length, 9)
  assert.equal(search.truncated, true)
  assert.throws(() => f.cells.component(local, 1025))
  assert.ok(f.cells.links(local).below)
  const denied = f.prepare({ ...dig(f, local), workBudget: 0 })
  assert.ok(denied.denied)
  assert.throws(() => denied.commit())
  const p = f.prepare(dig(f, local))
  assert.deepEqual(p.keys, ['0,0,0'])
  p.commit()
  assert.equal(f.cells.links([4, 5, 4]).below, null)
  for (let i = 1; i < before.length; i++) assert.deepEqual(f.mesh(f.keys[i]), before[i])
  f.prepare(fill(f, above, 1)).commit()
  assert.deepEqual(f.cells.component(above, 1), { revision: 2, truncated: false, cells: [above], basal: [] })
  assert.equal(f.cells.read(above).occupied, true)
  assert.equal(f.cells.links(above).neighbors.length, 0)
  validate(f)
})

test('shuffled adjacent transfers rebuild only declared chunks and conserve unique IDs through reopen', () => {
  let f = createVoxelField(recipe)
  const reference = stock(f),
    cache = new Map(f.keys.map((k) => [k, f.mesh(k)]))
  const source = [
    [8, 9, 8],
    [9, 9, 8],
    [8, 9, 9],
    [10, 8, 8],
    [7, 9, 7],
    [8, 8, 8],
    [9, 8, 7],
    [10, 8, 9],
  ]
  const dest = [
    [14, 10, 8],
    [15, 10, 8],
    [15, 10, 9],
    [16, 10, 9],
    [14, 11, 8],
    [16, 10, 8],
    [15, 11, 8],
    [14, 10, 9],
  ]
  const change = (request) => {
    const proposal = f.prepare(request)
    for (const k of proposal.keys) cache.set(k, proposal.mesh(k))
    proposal.commit()
    f = createVoxelField(recipe, clone(f.snapshot()))
  }
  for (const p of source) change(dig(f, p))
  for (const i of [7, 1, 5, 3, 6, 0, 2, 4]) change(fill(f, dest[i], i + 1))
  assert.deepEqual([...cache.values()], meshes(f))
  assert.deepEqual(validate(f).stock, reference)
  const replay = createVoxelField(recipe)
  for (const i of [0, 3, 5, 1, 2, 4, 6, 7]) {
    const q = replay.prepare(dig(replay, source[i]))
    q.commit()
    replay.prepare(fill(replay, dest[i], q.target)).commit()
  }
  assert.deepEqual(replay.snapshot(), f.snapshot())
  assert.deepEqual(meshes(replay), meshes(f))
})

import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import { createVoxelScene, voxelCellRecipe } from '@travessia/engine/voxel-world'
import { characterWorld, prepareCharacters } from '@travessia/engine/character-controller'
import { rigidWorld, createTerrainPortGroup } from '@travessia/engine/rigid-bodies'
import { createVoxelEditAdmission } from '@travessia/engine/voxel-edit-admission'
import { terrain, recipe } from '../examples/voxel-cells/terrain.js'
import { hash } from '../tools/voxel-cells/measure.mjs'
await prepareCharacters()

function mount(contract = recipe, snapshot = null) {
  const scene = new T.Scene(),
    datum = { step: 0.5, resolution: 24, height: () => 0 }
  const options = { streamedTerrain: true, terrainOcclusion: true }
  const kcc = characterWorld(datum, options),
    rigid = rigidWorld(datum, options)
  const ports = createTerrainPortGroup([kcc, rigid]),
    active = new Map()
  const test = { actors: [], failAt: 0 }
  const physics = {
    addTerrain(id, v, i, profile) {
      if (test.failAt && !--test.failAt) throw Error('staging fault')
      ports.addTerrain(id, v, i, profile)
      active.set(id, { v, i })
    },
    removeTerrain(id) {
      assert.ok(active.delete(id))
      return ports.removeTerrain(id)
    },
  }
  const world = createVoxelScene({
    recipe: contract,
    snapshot,
    scene,
    physics,
    homogeneousTerrainMaterials: true,
    admitEdit: createVoxelEditAdmission({ actors: () => test.actors, rigidWorld: rigid }),
  })
  const edit = (center, ticket) =>
    world.edit({
      revision: world.revision,
      center,
      workBudget: 10000,
      ...(ticket ? { mode: 'fill', ticket } : { mode: 'dig' }),
    })
  function content() {
    const nav = world.navigationInput()
    assert.equal(active.size, kcc.terrainCount)
    assert.equal(active.size, rigid.terrainCount)
    assert.equal(active.size, scene.children[0].children.length)
    for (const { geometry: g } of scene.children[0].children)
      assert.ok(
        [...active.values()].some((row) => row.v === g.attributes.position.array && row.i === g.index.array),
      )
    return hash(
      nav.positions,
      nav.indices,
      ...[...active]
        .sort(([a], [b]) => a.split(':')[1].localeCompare(b.split(':')[1]))
        .flatMap(([id, { v, i }]) => [v, i, rigid.terrainMaterial(id)]),
    )
  }
  function dispose() {
    world.dispose()
    assert.equal(active.size, 0)
    assert.equal(ports.terrainCount, 0)
    ports.dispose()
    kcc.dispose()
    rigid.dispose()
  }
  return Object.assign(test, { scene, world, kcc, rigid, edit, active, content, dispose })
}

test('real cave roof opens and seals on a Z seam, native and Three rays agree without a tick', () => {
  const f = mount(),
    p = [12, 7, 8]
  try {
    function roof(open) {
      f.scene.updateMatrixWorld()
      for (const x of [-0.022, 0, 0.022])
        for (const z of [-0.018, 0, 0.018]) {
          const a = new T.Vector3(x, 5, z),
            b = new T.Vector3(x, 2, z)
          const ray = new T.Raycaster(a, new T.Vector3(0, -1, 0), 0, 3)
          assert.equal(ray.intersectObjects(f.scene.children, true).length === 0, open)
          assert.equal(f.kcc.clearSegment(a, b), open)
          assert.equal(f.rigid.clearSegment(a, b), open)
        }
    }
    const before = f.content()
    roof(false)
    const r = f.edit(p)
    assert.equal(r.status, 'committed')
    assert.equal(r.dirty.length, 4)
    roof(true)
    assert.notEqual(f.content(), before)
    assert.equal(f.edit(p, 1).status, 'committed')
    roof(false)
    assert.equal(f.content(), before)
    const body = { x: -3, y: 1, z: 0, r: 0.3, vx: 0, vy: 0, vz: 0, grounded: false }
    for (let i = 0; i < 140; i++) f.kcc.step(body, 1 / 60, { dx: 0.045, dz: 0 })
    assert.ok(body.grounded && body.x > 2 && body.y < 1.2, JSON.stringify(body))
    f.rigid.add({
      id: 1,
      shape: 'ball',
      x: 0,
      y: 2,
      z: 0,
      r: 0.2,
      height: 0.4,
      dynamic: true,
      restitution: 0,
    })
    for (let i = 0; i < 180; i++) f.rigid.step()
    assert.ok(f.rigid.supported(1) && f.rigid.pose(1).y > 0.5)
  } finally {
    f.dispose()
  }
})

test('admission, denied work and failure of second collider preserve in-transit ticket and old registrations', () => {
  const f = mount(),
    p = [16, 8, 8],
    dst = [13, 8, 8]
  try {
    const before = f.content()
    f.failAt = 2
    assert.throws(() => f.edit(p), /staging/)
    assert.equal(f.content(), before)
    assert.equal(f.world.cells.carried().length, 0)
    assert.equal(f.edit(p).status, 'committed')
    const save = f.world.snapshot(),
      id = [...f.active.keys()],
      after = f.content()
    f.actors = [{ x: 0.5, y: 4.5, z: 0, r: 0.3, height: 1.8 }]
    assert.equal(f.edit(dst, 1).status, 'denied')
    f.actors = []
    assert.equal(
      f.world.edit({ revision: 1, mode: 'fill', ticket: 1, center: dst, workBudget: 0 }).reason,
      'insufficient-work',
    )
    f.failAt = 2
    assert.throws(() => f.edit(dst, 1), /staging/)
    assert.deepEqual(f.world.snapshot(), save)
    assert.equal(f.content(), after)
    assert.deepEqual([...f.active.keys()], id)
    assert.equal(f.edit(dst, 1).status, 'committed')
    assert.throws(() => f.edit(p, 1), /spent/)
    assert.equal(f.world.cells.lastChange.owner, 'terrain')
    assert.equal(f.world.cells.read(dst).massKg, 193.75)
    assert.equal(f.world.cells.carried().length, 0)
    const reopened = mount(recipe, JSON.parse(JSON.stringify(f.world.snapshot())))
    try {
      assert.equal(reopened.content(), f.content())
    } finally {
      reopened.dispose()
    }
  } finally {
    f.dispose()
  }
})

test('every mechanical recipe stays in place over a void for 300 native fixed steps', () => {
  const f = mount()
  try {
    const origins = [
        [16, 8, 8],
        [8, 8, 8],
        [4, 3, 4],
      ],
      lifted = [
        [4, 13, 4],
        [12, 13, 4],
        [20, 13, 4],
      ]
    const ids = new Set()
    for (const [i, p] of origins.entries()) {
      ids.add(f.world.cells.read(p).material)
      const take = f.edit(p)
      assert.equal(take.status, 'committed')
      assert.equal(f.edit(lifted[i], take.revision).status, 'committed')
      assert.deepEqual(f.world.cells.links(lifted[i]).neighbors, [])
    }
    assert.deepEqual(ids, new Set(terrain.materials))
    const signature = f.content(),
      save = f.world.snapshot()
    for (let i = 0; i < 300; i++) f.rigid.step()
    assert.deepEqual(f.world.snapshot(), save)
    assert.equal(f.content(), signature)
    assert.equal(f.rigid.size, 0)
    for (const p of lifted) {
      const [x, y, z] = f.world.position(...p)
      assert.equal(f.rigid.clearSegment({ x, y: y + 1, z }, { x, y: y - 0.8, z }), false)
    }
  } finally {
    f.dispose()
  }
})

test('retire and reload with outstanding cargo, then transfer and re-open using the native scheduler', async () => {
  const contract = voxelCellRecipe({
    ...terrain,
    chunks: [4, 2, 4],
    residency: { version: 1, mode: 'streamed' },
  })
  const near = ['0,0,0', '0,0,1', '0,1,0', '0,1,1', '1,0,0', '1,0,1', '1,1,0', '1,1,1']
  const far = ['3,0,3', '3,1,3'],
    p = [8, 10, 8],
    dst = [11, 10, 8]
  async function load(f, pins) {
    for (let i = 0; i < 20; i++) {
      f.world.updateResidency({ x: -4, y: 4, z: -4 }, pins)
      await new Promise(setImmediate)
      if (!f.world.stats.residency.backlog) break
    }
    assert.equal(f.world.stats.residency.ready, pins.length)
    assert.equal(f.world.stats.residency.attached, pins.length)
  }
  const f = mount(contract)
  try {
    assert.equal(f.edit(p).reason, 'unresident-footprint')
    await load(f, near)
    const r = f.edit(p)
    assert.equal(r.status, 'committed')
    const signature = f.content(),
      save = f.world.snapshot()
    await load(f, far)
    assert.equal(f.edit(dst, r.revision).reason, 'unresident-footprint')
    assert.deepEqual(f.world.snapshot(), save)
    await load(f, near)
    assert.equal(f.content(), signature)
    assert.ok(f.world.stats.residency.retires >= 8)
    assert.equal(f.edit(dst, r.revision).status, 'committed')
    const again = mount(contract, structuredClone(f.world.snapshot()))
    try {
      await load(again, near)
      assert.equal(again.content(), f.content())
    } finally {
      again.dispose()
    }
  } finally {
    f.dispose()
  }
})

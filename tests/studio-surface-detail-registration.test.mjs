import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { surfacePool, surfaceRecipe, surfaceBytes } from '@travessia/engine/pbr-surfaces'
import { materialCatalogue } from '@travessia/engine/material-catalogue'
import { responsiveSurface } from '@travessia/engine/material-relations'
import { studioSurfaceDetail } from '../studio/surface-detail.js'

const sharedRecipe = materialCatalogue['split-shale'].recipe
const distinctRecipe = materialCatalogue['split-oak'].recipe
const legacyRecipe = surfaceRecipe({ version: 1, preset: 'wood', seed: 73 })
const maps = material => [material.map, material.normalMap, material.roughnessMap, material.aoMap]
const sameMaps = (a, b) => {
  const expected = maps(b)
  maps(a).forEach((map, i) => assert.ok(map === expected[i], 'map identity at channel ' + i))
}
const shader = material => {
  const result = { ...T.ShaderLib.standard, uniforms: {} }
  material.onBeforeCompile(result)
  return result
}
function fixture() {
  const detail = studioSurfaceDetail(), base = surfacePool(), uses = []
  const cam = new T.PerspectiveCamera(55, 1, .1, 100)
  cam.position.z = 2
  let clock = 0
  const tick = () => detail.update(cam, clock += 260)
  function add(recipe, x, wet = .4, visible = true) {
    const lease = base.acquire(recipe, 1), root = new T.Mesh(new T.BoxGeometry(), lease.material)
    root.position.x = x; root.visible = visible
    const response = recipe.morphology ? responsiveSurface(lease, { position: root.position, weather: () => ({ wet, rain: 0 }) }) :
      { material: lease.material.clone(), dispose() { this.material.dispose() } }
    root.material = response.material
    const binding = detail.register(root, lease, response)
    const use = { root, lease, response, binding, closed: false, dispose() {
      if (this.closed) return
      this.closed = true; binding.dispose(); response.dispose(); lease.release(); root.geometry.dispose()
    } }
    uses.push(use)
    return use
  }
  async function promote() {
    for (let i = 0; i < 3000 && !detail.receipt.detail?.key; i++) {
      tick(); await new Promise(resolve => setTimeout(resolve, 4))
    }
    assert.ok(detail.receipt.detail?.key)
    assert.equal(detail.receipt.maps.materials, 1)
    assert.equal(detail.receipt.maps.bytes, surfaceBytes(2))
  }
  return { detail, base, cam, add, tick, promote, close() { for (const use of uses) use.dispose(); base.dispose() } }
}

test('new native Studio occurrences of the active recipe inherit one promoted lease without re-baking or joining site state', async () => {
  const f = fixture()
  try {
    const a = f.add(sharedRecipe, 0, .2)
    sameMaps(a.root.material, a.lease.material)
    await f.promote()
    const high = a.root.material.map
    assert.equal(high.image.width, 512)
    const receipt = f.detail.receipt
    const b = f.add(sharedRecipe, .5, .8)
    const hidden = f.add(sharedRecipe, 20, .4, false)
    const other = f.add(distinctRecipe, 20)
    const legacy = f.add(legacyRecipe, 20)
    // One canonical active recipe is already resident; register should not
    // need a selector update or introduce a new pool request.
    console.log('Native late-registration receipt', {
      original: high.image.width, late: b.root.material.map.image.width,
      hidden: hidden.root.material.map.image.width, same: b.root.material.map === high,
      requested: f.detail.receipt.detail.requested, committed: f.detail.receipt.detail.committed,
      gpuMapSets: f.detail.receipt.maps.materials,
    })
    sameMaps(b.root.material, a.root.material)
    sameMaps(hidden.root.material, a.root.material)
    assert.equal(b.lease.material, a.lease.material, 'base shares its own lease')
    assert.notEqual(b.root.material, a.root.material, 'site material clone stays separate')
    assert.notEqual(b.response.inputs.water, a.response.inputs.water)
    a.root.material.onBeforeRender(); b.root.material.onBeforeRender()
    assert.equal(a.response.inputs.water.value.x, .2); assert.equal(b.response.inputs.water.value.x, .8)
    assert.equal(shader(a.root.material).uniforms.surfaceSite, a.response.inputs.water)
    assert.equal(shader(b.root.material).uniforms.surfaceSite, b.response.inputs.water)
    sameMaps(other.root.material, other.lease.material)
    sameMaps(legacy.root.material, legacy.lease.material)
    assert.equal(legacy.root.material.aoMap, null)
    for (let i = 0; i < 6; i++) f.tick()
    sameMaps(b.root.material, a.root.material)
    assert.deepEqual(f.detail.receipt, receipt, 'no new request, commit, map set, cache hit or write')
    let disposed = 0
    high.addEventListener('dispose', () => disposed++)
    b.binding.dispose()
    sameMaps(b.root.material, b.lease.material)
    assert.equal(a.root.material.map, high)
    assert.equal(hidden.root.material.map, high)
    assert.equal(disposed, 0)
    f.cam.position.z = 12; f.tick()
    sameMaps(a.root.material, a.lease.material)
    sameMaps(hidden.root.material, hidden.lease.material)
    sameMaps(other.root.material, other.lease.material)
    assert.equal(disposed, 1)
    assert.equal(f.detail.receipt.maps.bytes, 0)
    assert.equal(f.detail.receipt.detail.evicted, 1)
  } finally { f.close() }
})

test('last owner retirement clears the promoted binding; warm re-entry does not use disposed maps', async () => {
  const f = fixture()
  try {
    const a = f.add(sharedRecipe, 0)
    await f.promote()
    const retired = a.root.material.map
    let oldDisposed = 0
    retired.addEventListener('dispose', () => oldDisposed++)
    a.dispose()
    assert.equal(oldDisposed, 1)
    assert.equal(f.detail.receipt.detail, undefined)
    assert.equal(f.detail.receipt.maps.bytes, 0)
    const b = f.add(sharedRecipe, .5)
    sameMaps(b.root.material, b.lease.material)
    assert.notEqual(b.root.material.map, retired)
    await f.promote()
    const current = b.root.material.map
    assert.notEqual(current, retired)
    assert.equal(f.detail.receipt.cache.hits, 1)
    const c = f.add(sharedRecipe, -.5)
    sameMaps(c.root.material, b.root.material)
    c.dispose(); assert.equal(b.root.material.map, current)
    b.dispose(); assert.equal(f.detail.receipt.maps.bytes, 0)
    assert.equal(oldDisposed, 1)
  } finally { f.close() }
})

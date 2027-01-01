import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { ownSceneLease, disposeSteps } from '../engine/src/meshes.js'
import { sceneTaskQueue } from '../engine/src/scene-transition.js'
import { proceduralTerrainMaterial } from '../engine/src/terrain-procedural.js'
import { createSpatialPointLightPool, defineSpatialLightBudget } from '../engine/src/local-lights.js'

const countDisposal = (resource, failure) => {
  let count = 0
  resource.addEventListener('dispose', () => { count++; if (failure) throw failure })
  return () => count
}
const finish = iterator => { for (const _ of iterator) {} }

test('retired native scene releases every independent render owner after a lease fails, preserving the live scene', () => {
  const scene = new T.Scene(), surviving = new T.Scene(), error = new Error('retired texture listener')
  const failing = new T.DataTexture(new Uint8Array(16), 2, 2), failed = countDisposal(failing, error)
  ownSceneLease(scene, [failing], () => failing.dispose())
  const surface = proceduralTerrainMaterial({ recipe: { seed: 7 }, quality: 0 })
  const resources = [...surface.ownedResources], terrainFreed = resources.map(r => countDisposal(r))
  ownSceneLease(scene, () => surface.ownedResources, surface.release)
  scene.add(new T.Mesh(new T.PlaneGeometry(), surface.material))
  const pool = createSpatialPointLightPool(scene, [{ x: 1, y: 2, z: 3, intensity: 12 }], {
    quality: 0, budget: defineSpatialLightBudget({ low: 1, high: 1 }),
    createLight: () => new T.PointLight(0xff6f1c, 12, 14, 1.7), intensityFor: s => s.intensity,
  })
  const lamp = pool.lights[0], lightFreed = countDisposal(lamp)
  let shadowCount = 0
  const disposeShadow = lamp.shadow.dispose.bind(lamp.shadow), shadowFreed = () => shadowCount
  lamp.shadow.dispose = () => { shadowCount++; disposeShadow() }
  ownSceneLease(scene, [pool, lamp, lamp.shadow], () => pool.dispose())
  const retained = new T.BoxGeometry(), retainedFreed = countDisposal(retained)
  const sharedMaterial = new T.MeshBasicMaterial(), materialFreed = countDisposal(sharedMaterial)
  scene.add(new T.Mesh(retained, sharedMaterial)); surviving.add(new T.Mesh(retained, sharedMaterial))
  const shared = new Set([retained, sharedMaterial]), released = new Set(), errors = [], next = []
  const queue = sceneTaskQueue({ maxSteps: 1, onError: (e, id) => errors.push([e, id]) })
  queue.add('release-source', disposeSteps(scene, shared, 1, released))
  queue.add('next-link', (function* () { next.push('ready') })(), { after: ['release-source'] })
  while (queue.pending.length) queue.step()
  console.log('Native retirement receipt', {
    failure: failed(), terrainReleased: terrainFreed.reduce((sum, f) => sum + f(), 0),
    terrainOwned: resources.length, lights: lightFreed(), shadows: shadowFreed(),
    retained: retainedFreed(), sharedMaterial: materialFreed(), primary: errors[0]?.[0] === error,
  })
  assert.deepEqual(errors, [[error, 'release-source']])
  assert.deepEqual(next, ['ready'])
  assert.equal(failed(), 1)
  assert.ok(terrainFreed.every(f => f() === 1))
  assert.equal(lightFreed(), 1); assert.equal(shadowFreed(), 1)
  assert.ok(resources.every(r => released.has(r)))
  assert.ok(released.has(pool) && released.has(lamp) && released.has(lamp.shadow))
  assert.equal(released.has(failing), false, 'a failed owner is not reported as successfully released')
  assert.equal(retainedFreed(), 0); assert.equal(materialFreed(), 0)
  assert.equal(surviving.children[0].geometry, retained)
  assert.equal(surviving.children[0].material, sharedMaterial)
  assert.equal(scene.children.includes(lamp), false)
  finish(disposeSteps(scene, shared, 1, released))
  assert.equal(failed(), 1)
  assert.ok(terrainFreed.every(f => f() === 1))
  assert.equal(lightFreed(), 1); assert.equal(shadowFreed(), 1)
  retained.dispose(); sharedMaterial.dispose()
})

function leases(scene, errors) {
  const maps = [0, 1, 2].map(() => new T.DataTexture(new Uint8Array(16), 2, 2))
  const calls = maps.map((map, i) => countDisposal(map, errors[i]))
  for (const map of maps) ownSceneLease(scene, [map], () => map.dispose())
  return { maps, counts: () => calls.map(f => f()) }
}

test('primary non-lease error survives secondary failing owners and all later releases', () => {
  const scene = new T.Scene(), primary = new Error('mesh geometry cleanup'), secondary = new Error('lease cleanup')
  const geometry = new T.BoxGeometry()
  geometry.addEventListener('dispose', () => { throw primary })
  scene.add(new T.Mesh(geometry, new T.MeshBasicMaterial()))
  const owner = leases(scene, [secondary, null, null]), released = new Set()
  assert.throws(() => finish(disposeSteps(scene, new Set(), 1, released)), error => error === primary)
  assert.deepEqual(owner.counts(), [1, 1, 1])
  assert.equal(released.has(owner.maps[0]), false)
  assert.ok(released.has(owner.maps[1]) && released.has(owner.maps[2]))
})

test('cancellation still closes all owners exactly once and reports the first failed lease', () => {
  const scene = new T.Scene(), first = new Error('first lease'), second = new Error('second lease'), released = new Set()
  const owner = leases(scene, [first, second, null])
  const task = disposeSteps(scene, new Set(), 1, released)
  assert.equal(task.next().done, false)
  assert.throws(() => task.return(), error => error === first)
  assert.deepEqual(owner.counts(), [1, 1, 1])
  assert.equal(released.size, 1); assert.ok(released.has(owner.maps[2]))
  finish(disposeSteps(scene, new Set(), 1, released))
  assert.deepEqual(owner.counts(), [1, 1, 1])
})

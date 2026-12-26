import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { LightProbeGridWebGL } from 'three/addons/lighting/LightProbeGridWebGL.js'
import { createIndirectLighting, daylight } from '@travessia/engine/graphics'

function setup(t, supported = true) {
  const scene = new T.Scene()
  const rig = daylight(scene, {
    sky: { starDir: { value: new T.Vector3(0, 1, 0) }, rain: { value: 0 } },
  })
  const display = {
    quality: 0,
    gl: {
      capabilities: { isWebGL2: true },
      extensions: { has: () => supported },
      domElement: new EventTarget(),
    },
  }
  const observer = new T.Vector3()
  const gi = createIndirectLighting(scene, display, { enabled: true })
  t.after(() => {
    gi.dispose()
    rig.dispose()
  })
  return { scene, display, observer, gi, rig }
}

test('GI desligada ou incompatível conserva a luz existente', (t) => {
  const { scene, display, gi } = setup(t, false)
  assert.equal(gi.stats.status, 'unsupported')
  assert.equal(createIndirectLighting(scene, display).stats.status, 'off')
  assert(!scene.children.some((o) => o.isLightProbeGrid))
})

test('Uma sonda por fatia segura, publicação atômica, invalidação e descarte', (t) => {
  const { scene, display, observer, gi, rig } = setup(t)
  const ranges = []
  scene.add(new T.Mesh(new T.BoxGeometry(), [new T.MeshLambertMaterial()]))
  t.mock.method(LightProbeGridWebGL.prototype, 'bake', (_, __, { start, count }) =>
    ranges.push([start, count]),
  )
  const step = () => gi.update({ safe: true }, observer)
  for (let i = 0; i < 60; i++) gi.update({}, observer)
  assert.equal(ranges.length, 0)
  for (let i = 0; i < 7; i++) step()
  assert(!scene.children.some((o) => o.isLightProbeGrid))
  step()
  assert.deepEqual(
    ranges,
    Array.from({ length: 8 }, (_, i) => [i, 1]),
  )
  assert.equal(gi.stats.active, 1)
  assert.equal(gi.stats.atlasBytes, 1792)
  gi.invalidate(new T.Box3(new T.Vector3(30, 30, 30), new T.Vector3(40, 40, 40)))
  assert.equal(gi.stats.invalidations, 0)
  gi.update({ rain: 1 }, observer)
  assert.equal(gi.stats.active, 0)
  assert.equal(rig.uniforms.probeWeight.value, 0)
  step()
  display.quality = 2
  step()
  assert.equal(gi.stats.probes, 48)
  observer.x += 100
  gi.update({}, observer)
  assert.equal(gi.stats.atlasBytes, 0)
  step()
  rig.uniforms.solarDir.value.set(1, 0, 0)
  gi.update({}, observer)
  step()
  display.gl.domElement.dispatchEvent(new Event('webglcontextrestored'))
  assert.equal(gi.stats.disposals, 5)
  step()
  gi.dispose()
  gi.dispose()
  step()
  assert.equal(gi.stats.disposals, 6)
  assert.equal(gi.stats.status, 'disposed')
})

test('Falha de captura devolve a chuva, remove o volume e desativa novas tentativas', (t) => {
  const { scene, gi, observer } = setup(t)
  const rain = new T.Group()
  rain.name = 'Rain'
  scene.add(rain)
  t.mock.method(LightProbeGridWebGL.prototype, 'bake', () => {
    assert.equal(rain.visible, false)
    throw Error('GPU indisponível')
  })
  gi.update({ safe: true }, observer)
  gi.update({ safe: true }, observer)
  assert.equal(gi.stats.status, 'failed')
  assert.match(gi.stats.error, /GPU indisponível/)
  assert.equal(gi.stats.slices, 1)
  assert.equal(gi.stats.atlasBytes, 0)
  assert(rain.visible)
})

test('O peso cai antes do limite e o descarte da cena libera a grade', (t) => {
  const { scene, gi, observer, rig } = setup(t)
  t.mock.method(LightProbeGridWebGL.prototype, 'bake', () => {})
  for (let i = 0; i < 8; i++) gi.update({ safe: true }, observer)
  const initial = rig.uniforms.probeWeight.value
  observer.x = 9
  gi.update({}, observer)
  assert(rig.uniforms.probeWeight.value > 0 && rig.uniforms.probeWeight.value < initial)
  rig.dispose()
  assert.equal(gi.stats.status, 'disposed')
  assert(!scene.children.some((o) => o.isLightProbeGrid))
})

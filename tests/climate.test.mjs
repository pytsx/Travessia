import test from 'node:test'
import assert from 'node:assert/strict'
import { climate, waves } from '@travessia/engine'
import {
  weather,
  atmosphereDome,
  daylight,
  waterSurface,
  dispose,
} from '@travessia/engine/graphics'
import * as T from '@travessia/engine/three'

test('Frentes automáticas percorrem o ciclo inteiro e o trovão acompanha o clarão', () => {
  const a = climate({ seed: 1912, hour: 12 }),
    b = climate({ seed: 1912, hour: 12 })
  let lightning = -1,
    rumble = -1,
    fog = 0
  for (let i = 0; i <= 21600; i++) {
    const s = a.update(i / 60)
    assert.deepEqual(s, b.update(i / 60))
    if (s.flash > 0.9 && lightning < 0) lightning = s.time
    if (s.thunder > 0.9 && lightning >= 0 && rumble < 0) rumble = s.time
    fog = Math.max(fog, s.fog)
    if (i === 10800) assert.equal(s.day, 0)
    assert.ok(s.swell >= 1 && s.swell <= 1.38 && s.wind <= 2.54)
  }
  assert.ok(lightning > 0 && rumble - lightning > 1 && rumble - lightning < 2)
  assert.equal(fog, 1)
  assert.equal(a.state.day, 1)
  assert.equal(a.state.hour, 12)
})
test('Trocas graduais podem ser interrompidas e não avançam o relógio da missão', () => {
  const c = climate({ hour: 23, daySeconds: 240 })
  assert.equal(c.next(), 'rain')
  const { rain } = c.update(1)
  assert.ok(rain > 0 && rain < 0.58)
  assert.equal(c.next(), 'storm')
  assert.equal(c.update(1).rain, rain)
  assert.equal(c.update(4).storm, 1)
  c.advance()
  const snapshot = { ...c.state }
  assert.deepEqual(c.update(4), snapshot)
  assert.ok(Math.abs(c.update(7).hour - 5.7) < 1e-8)
  assert.deepEqual([c.next(), c.next(), c.next()], ['fog', 'clear', 'auto'])
  assert.throws(() => c.set('x'), RangeError)
  assert.throws(() => c.update(6), RangeError)
  assert.throws(() => climate({ daySeconds: 0 }), RangeError)
})
for (const quality of [0, 1, 2])
  test('Chuva, névoa, sombra e flutuação na qualidade ' + quality, () => {
    const scene = new T.Scene()
    scene.fog = new T.FogExp2(0x728898, 0.01)
    const sky = atmosphereDome(scene, { clouds: new T.Data3DTexture(), starDir: [0, 1, -1] })
    const rig = daylight(scene, { sky: sky.uniforms, quality })
    const apply = weather(scene, { sky, rig, quality, flashes: false })
    const field = waves([[1, 0, 1, 0.3]])
    const geometry = new T.PlaneGeometry()
    geometry.setAttribute('depth', new T.Float32BufferAttribute([1, 1, 1, 1], 1))
    const water = waterSurface(scene, {
      geometry,
      field,
      sky: sky.uniforms,
      ripples: new T.Texture(),
    })
    const u = water.mesh.material.uniforms,
      c = climate({ hour: 12 }),
      rain = scene.getObjectByName('Rain')
    apply(c.state)
    const power = rig.sun.intensity
    assert.ok(!rain.visible)
    c.set('storm')
    apply(c.update(3))
    water.update(3)
    assert.equal(u.rain.value, 1)
    assert.equal(u.density.value, scene.fog.density)
    assert.ok(rain.visible && rain.userData.excludeReflection)
    assert.equal(rain.geometry.drawRange.count, [2800, 6000, 10800][quality])
    assert.ok(rig.sun.intensity < power && scene.fog.density > 0.01)
    assert.ok(Math.abs(u.starDir.value.length() - 1) < 1e-8)
    assert.equal(u.swell.value, c.state.swell)
    const sample = (scale) => field.float({ x: 1, z: 0, yaw: 0 }, 3, 1, 1, scale)
    assert.ok(Math.abs(sample(c.state.swell).height - sample(1).height * u.swell.value) < 1e-8)
    const wind = c.state.windTravel
    apply(c.update(3))
    assert.equal(wind, c.state.windTravel)
    c.set('clear')
    apply(c.update(6))
    assert.equal(scene.fog.density, 0.01)
    assert.equal(u.rain.value, 0)
    assert.ok(!rain.visible)
    dispose(scene)
  })

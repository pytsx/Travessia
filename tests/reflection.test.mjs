import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {
  sectors,
  dispose,
  Display,
  pointLightVolumes,
  splitInstances,
  waterSurface,
  atmosphereDome,
} from '@travessia/engine/graphics'

test('A iluminação considera toda a copa, vento, transformação dos pais e alcance infinito', () => {
  const scene = new T.Scene(),
    root = new T.Group(),
    lamp = new T.PointLight(0xffffff, 1, 4)
  scene.add(root)
  root.add(lamp)
  root.position.x = 30
  lamp.position.x = 2
  const volumes = pointLightVolumes(scene)
  assert.equal(volumes.update(), true)
  lamp.intensity = 2
  assert.equal(volumes.update(), false)
  const mesh = new T.InstancedMesh(
    new T.SphereGeometry(1),
    new T.MeshLambertMaterial({ alphaTest: 0.31 }),
    3,
  )
  mesh.userData.excludeReflection = true
  const pair = splitInstances(mesh, volumes, 0.5)
  const m = new T.Matrix4().makeScale(2, 2, 2).setPosition(38.4, 0, 0)
  assert.equal(pair.select(m), mesh)
  m.setPosition(38.6, 0, 0)
  assert.equal(pair.select(m), pair.outside)
  assert.equal(pair.outside.material.alphaTest, 0.31)
  assert.equal(pair.outside.geometry, mesh.geometry)
  assert.equal(pair.outside.userData.excludeReflection, true)
  lamp.distance = 0
  assert.equal(volumes.update(), true)
  assert.equal(pair.select(m), mesh)
  lamp.visible = false
  assert.equal(volumes.update(), true)
  assert.equal(pair.select(m), pair.outside)
  assert.throws(() => splitInstances(mesh, volumes, -1))
})
function setup() {
  const scene = new T.Scene()
  const sky = atmosphereDome(scene, { clouds: new T.Data3DTexture(), starDir: [0, 1, 0] })
  const geometry = new T.PlaneGeometry(24, 24, 24, 24)
  geometry.rotateX(-Math.PI / 2)
  geometry.setAttribute('depth', new T.BufferAttribute(new Float32Array(25 * 25).fill(2), 1))
  const water = waterSurface(scene, {
    sky: sky.uniforms,
    geometry,
    ripples: new T.Texture(),
    grid: { columns: 24, rows: 24 },
    follow: true,
  })
  const cam = new T.PerspectiveCamera(66, 16 / 9, 0.1, 48)
  cam.position.set(100, 4, 0)
  cam.lookAt(100, 0, -5)
  cam.updateMatrixWorld()
  let target = null
  const gl = {
    domElement: { width: 1280, height: 720 },
    shadowMap: { autoUpdate: true },
    xr: { enabled: false },
    state: { buffers: { depth: { setMask() {} } } },
    clear() {},
    getClearColor() {},
    getClearAlpha() {
      return 1
    },
    setClearColor() {},
    getRenderTarget() {
      return target
    },
    setRenderTarget(t) {
      target = t
    },
    render(s) {
      if (s.matrixWorldAutoUpdate) s.updateMatrixWorld()
    },
  }
  return { scene, water, cam, gl, sky }
}
test('O recorte segue a grade deslocada e ignora trechos de mar invisíveis', () => {
  const { scene, water, cam, gl } = setup()
  const frame = (x) => {
    water.update(1, { x, z: 0, strength: 0 })
    water.cull(cam)
    Display.prototype.present.call({ gl, cam, quality: 1 }, scene)
  }
  frame(0)
  assert.equal(water.mesh.geometry.drawRange.count, 0)
  assert.equal(water.mesh.userData.captures, 0)
  frame(100)
  assert.ok(water.mesh.geometry.drawRange.count > 0)
  assert.equal(water.mesh.userData.captures, 1)
  frame(0)
  assert.equal(water.mesh.material.uniforms.mirrorActive.value, 0)
})
for (const [quality, expected, width] of [
  [0, 2, 256],
  [1, 4, 512],
  [2, 8, 768],
]) {
  test('Resolução e frequência de reflexão preservadas na qualidade ' + quality, () => {
    const { scene, water, cam, gl } = setup()
    let updates = 0
    const update = scene.updateMatrixWorld.bind(scene)
    scene.updateMatrixWorld = () => {
      updates++
      update()
    }
    water.update(0, { x: 100, z: 0, strength: 0 })
    water.cull(cam)
    for (let i = 0; i < 8; i++) Display.prototype.present.call({ gl, cam, quality }, scene)
    assert.equal(updates, 8)
    assert.equal(water.mesh.userData.captures, expected)
    assert.equal(water.mesh.material.uniforms.mirrorMap.value.image.width, width)
    assert.equal(scene.matrixWorldAutoUpdate, true)
    cam.position.x += 3
    Display.prototype.present.call({ gl, cam, quality }, scene)
    assert.equal(water.mesh.userData.captures, expected + 1)
  })
}
test('Uma falha na captura restaura alvo, sombras, visibilidade e atualização da cena', () => {
  const { scene, water, cam, gl } = setup()
  water.update(0, { x: 100, z: 0, strength: 0 })
  gl.render = () => {
    throw Error('falha simulada')
  }
  assert.throws(
    () => Display.prototype.present.call({ gl, cam, quality: 1 }, scene),
    /falha simulada/,
  )
  assert.equal(scene.matrixWorldAutoUpdate, true)
  assert.equal(gl.getRenderTarget(), null)
  assert.equal(gl.shadowMap.autoUpdate, true)
  assert.equal(water.mesh.visible, true)
})

test('O terreno agrupa setores por alcance sem perder nem duplicar triângulos', () => {
  const scene = new T.Scene(),
    light = new T.PointLight(0xff9200, 2, 0.25)
  scene.add(light)
  const grid = new T.PlaneGeometry(12, 6, 12, 6)
  const base = Array.from(grid.index.array).sort((a, b) => a - b)
  const mesh = new T.Mesh(grid, new T.MeshPhongMaterial())
  scene.add(mesh)
  const camera = new T.OrthographicCamera(-8, 8, 5, -5, 0.1, 100)
  camera.position.z = 10
  camera.updateMatrixWorld()
  const volumes = pointLightVolumes(scene)
  const cull = sectors(mesh, 12, 6, 3, 3, false, 0, volumes)
  for (const x of [2, 50, -4]) {
    light.position.set(x, 1, 0)
    volumes.update()
    cull(camera)
    assert.equal(grid.groups.length, x === 50 ? 1 : 2)
    assert.equal(grid.groups.at(-1).materialIndex, 1)
    assert.equal(
      grid.groups.reduce((n, group) => n + group.count, 0),
      base.length,
    )
    assert.deepEqual(
      Array.from(grid.index.array).sort((a, b) => a - b),
      base,
    )
  }
  const freed = new Set()
  for (const mat of mesh.material) mat.addEventListener('dispose', () => freed.add(mat))
  dispose(scene)
  assert.equal(freed.size, 2)
})

test('Uma configuração de grade inválida falha antes de registrar a superfície', () => {
  const scene = new T.Scene(),
    sky = atmosphereDome(scene, { clouds: new T.Data3DTexture(), starDir: [0, 1, 0] })
  const geo = new T.PlaneGeometry()
  geo.setAttribute('depth', new T.Float32BufferAttribute([2, 2, 2, 2], 1))
  for (const grid of [
    { columns: 1, rows: 0 },
    { columns: 3, rows: 1 },
    { columns: 1, rows: 1, padding: -0.5 },
  ]) {
    assert.throws(
      () =>
        waterSurface(scene, { sky: sky.uniforms, geometry: geo, ripples: new T.Texture(), grid }),
      RangeError,
    )
    assert.equal(scene.getObjectByName('Water'), undefined)
  }
})

test('Reflexos na chuva reutilizam a imagem parada e renovam após teleporte', () => {
  const { scene, water, cam, gl, sky } = setup()
  sky.uniforms.rain.value = 1
  water.update(0, { x: 100, z: 0, strength: 0 })
  water.cull(cam)
  const draw = () => Display.prototype.present.call({ gl, cam, quality: 2 }, scene)
  for (let i = 0; i < 8; i++) draw()
  assert.equal(water.mesh.userData.captures, 4)
  cam.position.x += 3
  draw()
  assert.equal(water.mesh.userData.captures, 5)
})

test('A janela das ondas inclui anéis crescentes, contatos distantes e limpa ao voltar no tempo', () => {
  const { water } = setup()
  const params = water.mesh.material.uniforms
  const bounds = params.pulseBounds.value
  water.update(1, null, [
    { x: 10, z: -3, strength: 1 },
    { x: -9, z: 4, strength: 0.1 },
  ])
  assert.equal(params.count.value, 2)
  assert.ok(bounds.x <= -9.76 && bounds.y <= -3.76 && bounds.z >= 10.76 && bounds.w >= 4.76)
  water.update(2.4)
  assert.ok(bounds.x <= -12 && bounds.y <= -6 && bounds.z >= 13 && bounds.w >= 7)
  water.update(0)
  assert.equal(params.count.value, 0)
  assert.ok(bounds.x > bounds.z && bounds.y > bounds.w)
})

test('Pré-compilação direta prepara o programa da tela com chuva e restaura a cena', () => {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera()
  const rain = new T.Group()
  rain.name = 'Rain'
  rain.visible = false
  scene.add(rain)
  const original = {}
  let target = original,
    compiled = 0,
    direct = 0,
    enabled = false
  const viewport = new T.Vector4(1, 2, 800, 450)
  const scissor = new T.Vector4(4, 5, 600, 400)
  const gl = {
    getRenderTarget: () => target,
    setRenderTarget: (t) => {
      target = t
    },
    clear() {},
    getViewport: (v) => v.copy(viewport),
    getScissor: (v) => v.copy(scissor),
    getScissorTest: () => enabled,
    setScissorTest: (v) => {
      enabled = v
    },
    setScissor: (...args) => (args[0].isVector4 ? scissor.copy(args[0]) : scissor.set(...args)),
    setViewport: (...args) => (args[0].isVector4 ? viewport.copy(args[0]) : viewport.set(...args)),
    render() {
      if (target) return assert.ok(target.isWebGLRenderTarget)
      assert.ok(enabled)
      assert.deepEqual(scissor.toArray(), [0, 0, 64, 36])
      assert.ok(viewport.equals(scissor))
      direct++
    },
    compile(s, c) {
      assert.equal(s, scene)
      assert.equal(c, camera)
      assert.equal(target, null)
      assert.equal(rain.visible, true)
      compiled++
    },
  }
  Display.prototype.prime.call({ gl }, scene, camera)
  Display.prototype.prime.call({ gl, post: {} }, scene, camera)
  assert.equal(compiled, 1)
  assert.equal(direct, 1)
  assert.equal(enabled, false)
  assert.deepEqual(viewport.toArray(), [1, 2, 800, 450])
  assert.deepEqual(scissor.toArray(), [4, 5, 600, 400])
  assert.equal(target, original)
  assert.equal(rain.visible, false)
})

test('Reflector mantém o olho espelhado e recorta somente abaixo da margem da água', () => {
  const { scene, water, cam, gl } = setup()
  water.update(0, { x: 100, z: 0, strength: 0 })
  water.cull(cam)
  let reflected = 0
  gl.xr.enabled = true
  gl.render = (_, eye) => {
    if (eye === cam) return
    reflected++
    assert.equal(gl.xr.enabled, false)
    assert.equal(gl.shadowMap.autoUpdate, false)
    assert.ok(eye.position.distanceTo(new T.Vector3(100, -4, 0)) < 1e-8)
    assert.ok(new T.Vector3(100, -0.02, -5).project(eye).z > -1)
    assert.ok(new T.Vector3(100, -0.03, -5).project(eye).z < -1)
    assert.ok(
      new T.Vector3(100, 0, -5)
        .project(eye)
        .unproject(eye)
        .distanceTo(new T.Vector3(100, 0, -5)) < 1e-7,
    )
  }
  Display.prototype.present.call({ gl, cam, quality: 1 }, scene)
  assert.equal(gl.xr.enabled, true)
  assert.equal(reflected, 1)
})

test('Opposite reflected sectors draw from the complete grid and restore the eye and light groups', () => {
  const grid = new T.PlaneGeometry(12, 6, 12, 6)
  const mesh = new T.Mesh(grid, new T.MeshPhongMaterial())
  const scene = new T.Scene()
  const light = new T.PointLight(0xffaa44, 1, .3)
  light.position.x = -4
  scene.add(mesh, light)
  const volumes = pointLightVolumes(scene)
  volumes.update()
  const select = sectors(mesh, 12, 6, 2, 3, false, 0, volumes)
  const camera = new T.OrthographicCamera(-1, 1, 5, -5, .1, 50)
  camera.position.set(-4, 0, 10)
  camera.updateMatrixWorld()
  select(camera)
  const ids = () => grid.index.array.slice(0, grid.drawRange.count)
  const left = ids(), groups = structuredClone(grid.groups)
  assert(left.length && left.every(i => grid.attributes.position.getX(i) < 0))
  camera.position.x = 4
  camera.updateMatrixWorld()
  const view = new T.Frustum().setFromProjectionMatrix(
    new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
  const restore = select.reflected(view)
  assert(ids().length && ids().every(i => grid.attributes.position.getX(i) > 0))
  restore()
  assert.deepEqual(ids(), left)
  assert.deepEqual(grid.groups, groups)
})

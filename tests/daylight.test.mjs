import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {
  daylight,
  staticScenery,
  dispose,
  Display,
  atmosphereDome,
  waterSurface,
} from '@travessia/engine/graphics'
import { waves } from '@travessia/engine'

function setup(quality = 1) {
  const scene = new T.Scene()
  const sky = atmosphereDome(scene, {
    clouds: new T.Data3DTexture(),
    starDir: [-0.3, 0.5, -1],
  }).uniforms
  const rig = daylight(scene, { sky, quality })
  const cube = new T.Mesh(new T.BoxGeometry(), new T.MeshPhongMaterial())
  cube.castShadow = cube.receiveShadow = true
  scene.add(cube)
  const cam = new T.PerspectiveCamera(65, 16 / 9, 0.045, 300)
  cam.position.set(0, 2, 5)
  cam.lookAt(0, 0, 0)
  let target = null
  const draws = []
  const gl = {
    domElement: { width: 1280, height: 720 },
    shadowMap: { autoUpdate: true },
    xr: { enabled: false },
    state: { buffers: { depth: { setMask() {} } } },
    getRenderTarget: () => target,
    setRenderTarget: (t) => (target = t),
    clear() {},
    getClearAlpha() {
      return 1
    },
    getClearColor() {},
    setClearColor() {},
    render(s, c) {
      draws.push([target, c, cube.material, rig.uniforms.solarPixel.value.x])
    },
  }
  const draw = (t) => {
    rig.update(t)
    Display.prototype.present.call({ gl, cam, quality }, scene)
  }
  return { scene, sky, rig, cube, cam, gl, draws, draw }
}
for (const [quality, size, width] of [
  [0, 384, 88],
  [1, 768, 144],
  [2, 1536, 240],
]) {
  test('Sombra e dispersão compartilham profundidade na qualidade ' + quality, () => {
    const { scene, rig, draw, draws, cube, sky } = setup(quality)
    const original = cube.material
    const geometry = new T.PlaneGeometry(30, 30).rotateX(-Math.PI / 2)
    geometry.setAttribute('depth', new T.BufferAttribute(new Float32Array(4).fill(1), 1))
    const water = waterSurface(scene, {
      geometry,
      field: waves([[1, 0, 2, 0.25]]),
      sky,
      ripples: new T.Texture(),
    })
    draw(0)
    assert.equal(rig.map.width, size)
    assert.equal(rig.fog.width, width)
    assert.equal(draws.length, 4)
    assert.equal(draws[0][0], rig.map)
    assert.ok(draws[0][2].isMeshDepthMaterial)
    assert.equal(draws[1][0], rig.fog)
    assert.equal(draws[2][0].texture.name, 'Water reflection')
    assert.equal(draws[2][3], 0)
    assert.equal(draws[3][0], null)
    assert.equal(draws[3][3], 1 / 1280)
    assert.equal(draws[3][2], original)
    assert.equal(rig.uniforms.solarDepth.value, rig.map.depthTexture)
    assert.equal(water.mesh.userData.captures, 1)
    draw(0.001)
    assert.equal(rig.captures, 1)
    cube.position.x = 2
    draw(0.1)
    assert.equal(rig.captures, 2)
    assert.equal(cube.matrixWorld.elements[12], 2)
    dispose(scene)
  })
}
test('Mapa estável sob movimento subpixel, teleporte, mudança de direção e reinício', () => {
  const { rig, cam, sky, draw } = setup()
  draw(1)
  const p = rig.uniforms.solarVP.value.clone()
  cam.position.x += 0.00001
  draw(1.1)
  for (const i of [12, 13])
    assert.ok(Math.abs(rig.uniforms.solarVP.value.elements[i] - p.elements[i]) < 1e-10)
  cam.position.x += 20
  draw(1.101)
  assert.equal(rig.captures, 3)
  sky.starDir.value.set(1, 1, 0).normalize()
  draw(1.102)
  assert.equal(rig.captures, 4)
  assert.ok(rig.sun.position.equals(sky.starDir.value))
  draw(0)
  assert.equal(rig.captures, 5)
})
test('Falha na profundidade não altera materiais, camadas ou alvo do jogo', () => {
  const { scene, cube, draw, gl, rig } = setup()
  const mat = cube.material,
    compile = mat.onBeforeCompile
  cube.layers.enable(2)
  gl.render = () => {
    throw Error('interrompido')
  }
  assert.throws(() => draw(1), /interrompido/)
  assert.equal(cube.layers.mask, 5)
  assert.equal(cube.material, mat)
  assert.equal(scene.matrixWorldAutoUpdate, true)
  assert.equal(gl.getRenderTarget(), null)
  assert.equal(rig.captures, 0)
  let freed = 0
  rig.map.addEventListener('dispose', () => freed++)
  rig.fog.addEventListener('dispose', () => freed++)
  dispose(scene)
  rig.dispose()
  assert.equal(mat.onBeforeCompile, compile)
  assert.equal(freed, 2)
})
test('Recusa configuração inválida e duplicação da luz principal', () => {
  const { sky, scene } = setup()
  assert.throws(() => daylight(scene, { sky }), RangeError)
  assert.throws(() => daylight(new T.Scene(), { sky, span: 0 }), RangeError)
  assert.throws(() => daylight(new T.Scene(), { sky, quality: 3 }), RangeError)
})
test('Vegetação estática preserva profundidade e independe da visão principal', () => {
  const { gl, scene, draw, cam, cube, rig, sky } = setup()
  const tree = new T.Mesh(cube.geometry, cube.material)
  tree.layers.disableAll()
  tree.castShadow = tree.userData.staticShadow = true
  let bakes = 0,
    blits = 0
  tree.userData.shadowCull = (f) => {
    assert.ok(f instanceof T.Frustum)
    bakes++
  }
  scene.add(tree)
  gl.initRenderTarget = () => {}
  gl.copyTextureToTexture = (src, dst) => {
    assert.ok(src.isDepthTexture)
    assert.equal(dst, rig.map.depthTexture)
    blits++
  }
  draw(0)
  cam.position.x += 1
  sky.starDir.value.x += 0.001
  sky.starDir.value.normalize()
  draw(1)
  assert.ok(rig.sun.position.equals(sky.starDir.value))
  assert.equal(bakes, 1)
  assert.equal(blits, 2)
  assert.equal(tree.layers.mask, 0)
  cam.position.x += 15
  draw(2)
  assert.equal(bakes, 2)
  assert.equal(blits, 3)
  rig.invalidate()
  draw(2.001)
  assert.equal(bakes, 3)
  assert.equal(blits, 4)
  dispose(scene)
})
test('Cada câmera seleciona suas próprias instâncias a partir da malha completa', () => {
  const { gl, cam } = setup()
  const scene = new T.Scene()
  const root = new T.Group()
  root.position.x = 10
  const objects = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshLambertMaterial(), 12)
  objects.castShadow = true
  root.add(objects)
  scene.add(root)
  const m = new T.Matrix4()
  for (let i = 0; i < 12; i++)
    objects.setMatrixAt(i, m.makeTranslation(-10, 0, i < 6 ? -10 - i : 10 + i))
  staticScenery(scene, root)
  assert.throws(() => staticScenery(scene, root))
  assert.ok(objects.userData.staticShadow)
  cam.position.set(0, 0, 0)
  const view = (sign) => {
    cam.lookAt(0, 0, sign)
    Display.prototype.present.call({ gl, cam, quality: 1 }, scene)
    assert.equal(objects.count, 6)
    for (let i = 0; i < 6; i++) {
      objects.getMatrixAt(i, m)
      assert.equal(Math.sign(m.elements[14]), sign)
      assert.equal(m.elements[12], -10)
    }
  }
  view(-1)
  view(1)
  view(-1)
  dispose(scene)
})

test('A órbita usa o deslocamento projetado da sombra sem atrasar a luz direta', () => {
  const { gl, scene, draw, cube, rig, sky } = setup()
  const trunk = new T.Mesh(cube.geometry, cube.material)
  trunk.castShadow = trunk.userData.staticShadow = true
  let bakes = 0
  trunk.userData.shadowCull = () => bakes++
  scene.add(trunk)
  gl.initRenderTarget = () => {}
  gl.copyTextureToTexture = () => {}
  const direction = sky.starDir.value
  direction.set(0, 0.8, -0.6)
  draw(0)
  direction.x = 0.014
  direction.normalize()
  draw(0.1)
  assert.equal(bakes, 1)
  assert.equal(rig.captures, 2)
  assert.ok(rig.sun.position.equals(direction))
  direction.set(0, 0.3, -Math.sqrt(0.91))
  draw(0.2)
  assert.equal(bakes, 2)
  direction.x = 0.014
  direction.normalize()
  draw(0.3)
  assert.equal(bakes, 3)
  dispose(scene)
})

test('Temporal conserva o cache sob chuva forte e invalida em movimento brusco', () => {
  const { sky, rig, cam, draw } = setup(2)
  sky.rain.value = 1
  draw(0)
  draw(0.018)
  assert.equal(rig.captures, 1)
  draw(0.026)
  assert.equal(rig.captures, 2)
  cam.position.x += 8
  draw(0.027)
  assert.equal(rig.captures, 3)
})

test('DirectionalLightShadow controla a projeção e invalida a captura sob demanda', () => {
  const { rig, draw } = setup()
  const shadow = rig.sun.shadow
  assert.equal(rig.camera, shadow.camera)
  assert.equal(shadow.matrix, rig.uniforms.solarVP.value)
  assert.equal(shadow.mapSize.width, rig.map.width)
  assert.equal(shadow.autoUpdate, false)
  draw(0)
  assert.equal(shadow.needsUpdate, false)
  draw(0.001)
  assert.equal(rig.captures, 1)
  shadow.needsUpdate = true
  draw(0.002)
  assert.equal(rig.captures, 2)
  assert.equal(shadow.needsUpdate, false)
  rig.invalidate()
  assert.equal(shadow.needsUpdate, true)
  draw(0.003)
  assert.equal(rig.captures, 3)
  shadow.autoUpdate = true
  draw(0.004)
  assert.equal(rig.captures, 4)
})

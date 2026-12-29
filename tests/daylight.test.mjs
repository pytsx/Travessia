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

function setup(quality = 1, depthComposition = 'draw') {
  const scene = new T.Scene()
  const sky = atmosphereDome(scene, {
    clouds: new T.Data3DTexture(),
    starDir: [-0.3, 0.5, -1],
  }).uniforms
  const rig = daylight(scene, { sky, quality, depthComposition })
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
      draws.push([target, c, cube.material, rig.uniforms.solarPixel.value.x, s])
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
for (const mode of ['draw', 'blit']) {
  test('Vegetação estática conserva profundidade com ' + mode, () => {
    const { gl, scene, draw, draws, cam, cube, rig, sky } = setup(1, mode)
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
      assert.equal(mode, 'blit')
      assert.ok(src.isDepthTexture)
      assert.equal(dst, rig.map.depthTexture)
      blits++
    }
    const seeds = () =>
      draws.filter((d) => d[4].material?.name === 'Travessia · composição de profundidade')
    draw(0)
    cam.position.x += 1
    sky.starDir.value.x += 0.001
    sky.starDir.value.normalize()
    draw(1)
    assert.ok(rig.sun.position.equals(sky.starDir.value))
    assert.equal(bakes, 1)
    assert.equal(tree.layers.mask, 0)
    assert.equal(blits, mode === 'blit' ? 2 : 0)
    assert.equal(seeds().length, mode === 'draw' ? 2 : 0)
    cam.position.x += 15
    draw(2)
    assert.equal(bakes, 2)
    rig.invalidate()
    draw(2.001)
    assert.equal(bakes, 3)
    const passes = seeds()
    assert.equal(passes.length, mode === 'draw' ? 4 : 0)
    assert.equal(blits, mode === 'blit' ? 4 : 0)
    let freed = 0
    if (mode === 'draw') {
      const mesh = passes[0][4]
      assert.equal(passes[0][0], rig.map)
      assert.equal(mesh.material.depthFunc, T.AlwaysDepth)
      assert.equal(mesh.material.colorWrite, false)
      assert.equal(mesh.material.depthWrite, true)
      assert.equal(mesh.material.uniforms.cachedDepth.value.isDepthTexture, true)
      mesh.material.addEventListener('dispose', () => freed++)
      mesh.geometry.addEventListener('dispose', () => freed++)
      draws[0][0].addEventListener('dispose', () => freed++)
    }
    scene.remove(tree)
    rig.invalidate()
    draw(2.002)
    assert.equal(seeds().length, passes.length)
    assert.equal(blits, mode === 'blit' ? 4 : 0)
    dispose(scene)
    assert.equal(freed, mode === 'draw' ? 3 : 0)
  })
}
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

test('Sombra estática dispensa recomposição e apaga o último objeto móvel uma vez', () => {
  const { scene, rig, draw, cube, draws } = setup()
  cube.userData.staticShadow = true
  draw(0)
  assert.equal(draws.filter(([target]) => target === rig.map).length, 1)
  draw(0.1)
  assert.equal(rig.captures, 1)
  const actor = cube.clone()
  actor.userData.staticShadow = false
  scene.add(actor)
  draw(0.2)
  assert.equal(rig.captures, 2)
  scene.remove(actor)
  draw(0.3)
  draw(0.4)
  assert.equal(rig.captures, 3)
  rig.invalidate()
  draw(0.5)
  assert.equal(rig.captures, 4)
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

test('Falha ao compor a profundidade GPU força nova captura e restaura alvo e camadas', () => {
  const { gl, scene, draw, cube, rig } = setup()
  const trunk = new T.Mesh(cube.geometry, cube.material)
  trunk.layers.enable(2)
  trunk.castShadow = trunk.userData.staticShadow = true
  scene.add(trunk)
  const original = cube.material
  const render = gl.render
  gl.render = function (mesh, cam) {
    if (mesh.material?.name === 'Travessia · composição de profundidade') throw Error('composição')
    return render.call(this, mesh, cam)
  }
  assert.throws(() => draw(0), /composição/)
  assert.equal(rig.sun.shadow.needsUpdate, true)
  assert.equal(trunk.layers.mask, 5)
  assert.equal(cube.material, original)
  assert.equal(trunk.material, original)
  assert.equal(gl.getRenderTarget(), null)
  gl.render = render
  draw(0.01)
  assert.equal(rig.captures, 1)
  dispose(scene)
})

test('Profundidade incremental conserva o mapa exato e restaura saídas, falhas e trocas de contexto', () => {
  const { scene, sky, cam, gl, rig: previous } = setup()
  previous.dispose()
  const mesh = scene.children.find(o => o.castShadow && o.isMesh)
  const fixed = mesh.clone()
  fixed.userData.staticShadow = true
  scene.add(fixed)
  const rig = daylight(scene, { sky, quality: 1, incrementalShadows: true })
  const entries = [], original = gl.render
  let volumes = 0
  let fail = false
  gl.render = (o, c) => {
    if (gl.getRenderTarget() === rig.fog) volumes++
    if (gl.getRenderTarget() === rig.map) {
      entries.push([o === scene, rig.map.scissorTest, rig.map.scissor.toArray()])
      if (fail) throw Error('composition failed')
    }
    original(o, c)
  }
  const draw = t => {
    rig.update(t)
    Display.prototype.present.call({ gl, cam, quality: 1 }, scene)
    assert.equal(gl.getRenderTarget(), null)
    assert.equal(rig.map.scissorTest, false)
    assert.deepEqual(rig.map.scissor.toArray(), [0, 0, 768, 768])
  }
  draw(0)
  draw(.1)
  rig.invalidate(new T.Box3(new T.Vector3(1000,1000,1000), new T.Vector3(1010,1010,1010)))
  draw(.2)
  assert.equal(rig.captures, 1)
  assert.equal(volumes, 1)
  cam.position.z -= .001
  draw(.201)
  assert.equal(volumes, 2)
  sky.starDir.value.x += 1e-7
  draw(.202)
  assert.equal(volumes, 3)
  mesh.position.x += 4
  draw(.3)
  assert.equal(entries.at(-2)[1], true)
  assert(entries.at(-2)[2][2] < 768)
  assert.equal(entries.at(-1)[1], false)
  mesh.visible = false
  draw(.4)
  assert.deepEqual(entries.at(-1).slice(0, 2), [false, false])
  draw(.5)
  assert.equal(rig.captures, 3)
  mesh.visible = true
  draw(.6)
  gl.domElement = { width: 800, height: 600 }
  draw(.7)
  assert.equal(rig.captures, 5)
  mesh.position.x -= 4
  fail = true
  assert.throws(() => draw(.8), /composition failed/)
  assert.equal(gl.getRenderTarget(), null)
  assert.equal(rig.map.scissorTest, false)
  fail = false
  draw(.81)
  assert.equal(entries.at(-2)[1], false)
  rig.invalidate(new T.Box3().setFromObject(mesh))
  draw(.82)
  assert.equal(rig.captures, 7)
  dispose(scene)
})

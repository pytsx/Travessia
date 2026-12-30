import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import { Display, createCameraOptics, createOpticalTargetResolver } from '@travessia/engine/graphics'

function fixture(supported = true) {
  const cam = new T.PerspectiveCamera(70, 1, 0.05, 360)
  const scene = new T.Scene()
  const views = [],
    passes = [],
    ranges = []
  const output = new T.WebGLRenderTarget()
  let target = output
  const gl = {
    extensions: { has: (e) => supported && e === 'EXT_color_buffer_float' },
    domElement: { width: 801, height: 451 },
    clear() {},
    getContext: () => ({ depthRange: (a, b) => ranges.push([a, b]) }),
    setRenderTarget: (t) => {
      target = t
    },
    getRenderTarget: () => target,
    render(root, eye) {
      if (root.isScene) {
        views.push(eye.projectionMatrix.clone())
        return
      }
      const u = root.material.uniforms
      passes.push([root.material.name.split(' · ')[1], target, u.jitter.value.clone()])
      assert.notEqual(u.frame.value, target.texture)
      if (target.texture.name.startsWith('History')) assert.notEqual(u.past.value, target.texture)
      if (target.texture.name.startsWith('Exposure'))
        assert.notEqual(u.lastMeter.value, target.texture)
    },
  }
  // The mock bypasses WebGLRenderer construction, but initializes the
  // actual public optical controller exactly as a neutral Display does.
  const display = Object.assign(Object.create(Display.prototype), { gl, cam, quality: 1,
    optics:createCameraOptics(),opticalTargetResolver:createOpticalTargetResolver(),
    opticalPrefs:{depthOfField:false,motionBlur:false,reducedMotion:false,paused:false},
    opticalTime:performance.now() })
  display.setPostprocessing(true)
  return { display, gl, scene, cam, output, views, passes, ranges }
}

test('HDR linear, pirâmide de bloom e dois históricos sem leitura do próprio destino', () => {
  const { display, scene, views, passes, output, cam } = fixture()
  const p = display.post
  const base = cam.projectionMatrix.clone()
  display.present(scene)
  assert.deepEqual(
    passes.map(([name]) => name),
    ['obscurance', 'meter', 'highlight', 'blur', 'blur', 'temporal', 'finish'],
  )
  assert.equal(passes.at(-1)[1], output)
  assert.equal(p.world.texture.type, T.HalfFloatType)
  assert(p.world.depthTexture.isDepthTexture)
  assert.deepEqual(
    [p.world, p.ao, p.bright, p.near, p.far].map((t) => t.width),
    [801, 401, 201, 101, 51],
  )
  assert.equal(p.u.taps.value, 8)
  assert.equal(p.u.optics.value.x,0);assert.equal(p.u.optics.value.z,0)
  assert.equal(p.u.historyWeight.value, 0)
  assert.equal(p.u.reset.value, true)
  for (let i = 1; i < 8; i++) display.present(scene)
  assert.equal(new Set(views.map((m) => m.elements[8])).size, 8)
  assert(cam.projectionMatrix.equals(base))
  assert.equal(p.u.historyWeight.value, 0.84)
  assert.equal(p.u.reset.value, false)
  assert.equal(passes[5][1], p.history[0])
  assert.equal(passes[12][1], p.history[1])
  assert.equal(passes[1][1], p.meters[0])
  assert.equal(passes[8][1], p.meters[1])
})

test('Reprojeção acompanha movimento suave e descarta cortes, mudanças de cena, perfil e tamanho', () => {
  const { display, scene, gl, cam } = fixture()
  const p = display.post
  const frame = (s = scene) => {
    display.present(s)
    return p.samples
  }
  assert.equal(frame(), 1)
  cam.position.x += 0.1
  assert.equal(frame(), 2)
  assert(!p.u.reprojection.value.equals(new T.Matrix4()))
  cam.rotation.y += 1
  assert.equal(frame(), 1)
  cam.position.y += 4
  assert.equal(frame(), 1)
  cam.fov += 8
  cam.updateProjectionMatrix()
  assert.equal(frame(), 1)
  assert.equal(frame(), 2)
  gl.domElement.width = 1001
  assert.equal(frame(), 1)
  assert.equal(p.history[0].width, 1001)
  display.quality = 0
  assert.equal(frame(), 1)
  assert.deepEqual([p.ao.width, p.u.taps.value], [334, 5])
  display.quality = 2
  assert.equal(frame(), 1)
  assert.deepEqual([p.ao.width, p.u.taps.value], [501, 12])
  assert.equal(frame(), 2)
  assert.equal(frame(new T.Scene()), 1)
})

test('Mãos têm profundidade própria e uma falha restaura câmeras, histórico, profundidade e saída', () => {
  const { display, gl, cam, scene, ranges, output } = fixture()
  const hands = new T.Scene(),
    eye = new T.PerspectiveCamera()
  const world = cam.projectionMatrix.clone(),
    inverse = eye.projectionMatrixInverse.clone()
  display.present(scene)
  display.present(scene)
  display.present(scene, hands, eye)
  assert.equal(display.post.samples, 1)
  assert.deepEqual(ranges, [
    [1 / 16, 1],
    [0, 1 / 16],
    [0, 1],
  ])
  gl.render = (root) => {
    if (root === hands) throw Error('falha simulada')
  }
  assert.throws(() => display.present(scene, hands, eye), /falha simulada/)
  assert.equal(display.post.samples, 0)
  assert.equal(gl.getRenderTarget(), output)
  assert.deepEqual(ranges.at(-1), [0, 1])
  assert(cam.projectionMatrix.equals(world))
  assert(eye.projectionMatrixInverse.equals(inverse))
  assert(scene.matrixWorldAutoUpdate)
})

test('Sem HDR a apresentação direta funciona e desligar libera os recursos uma única vez', () => {
  const { display, scene, passes, views } = fixture(false)
  assert.equal(display.postprocessing, false)
  display.present(scene)
  assert.equal(passes.length, 0)
  assert.equal(views.length, 1)
  const d = fixture().display,
    p = d.post
  const resources = [
    p.world,
    p.ao,
    p.bright,
    p.near,
    p.far,
    ...p.history,
    ...p.meters,
    p.triangle.geometry,
    ...Object.values(p.passes),
  ]
  let releases = 0
  for (const r of resources) r.addEventListener('dispose', () => releases++)
  assert.equal(d.setPostprocessing(true), true)
  assert.equal(d.post, p)
  assert.equal(d.setPostprocessing(false), false)
  d.setPostprocessing(false)
  assert.equal(releases, resources.length)
  assert.equal(d.setPostprocessing(true), true)
  assert.notEqual(d.post, p)
})

test('Reconstrução mantém a saída e reinicia o histórico ao trocar a escala interna', () => {
  const { display, scene, gl } = fixture()
  display.adapt = () => 0.75
  display.present(scene)
  const p = display.post
  assert.deepEqual([p.world.width, p.world.height], [601, 338])
  assert.deepEqual(
    p.history.map((t) => [t.width, t.height]),
    [
      [801, 451],
      [801, 451],
    ],
  )
  assert.ok(p.u.jitter.value.length() > 0)
  display.present(scene)
  assert.equal(p.samples, 2)
  display.adapt = () => 1
  display.present(scene)
  assert.equal(p.samples, 1)
  assert.equal(p.u.historyWeight.value, 0)
  assert.equal(p.u.jitter.value.length(), 0)
  assert.equal(p.world.width, gl.domElement.width)
  p.dispose()
})

test('opt-in phase scopes preserve the exact native HDR draw plan and separate hands',()=>{
  const {display,scene,cam,views,passes,ranges}=fixture(),hands=new T.Scene(),eye=new T.PerspectiveCamera()
  const stages=[];display.profile={begin(){},end(){},stages:{pass(name,draw){stages.push(name);return draw()}}}
  display.present(scene,hands,eye);assert.deepEqual(stages,['world','hands','hdrAO','hdrMeterBloom','hdrTemporal','hdrFinish']);assert.deepEqual(passes.map(([name])=>name),['obscurance','meter','highlight','blur','blur','temporal','finish']);assert.equal(views.length,2);assert.deepEqual(ranges,[[1/16,1],[0,1/16],[0,1]]);assert.equal(display.cam,cam)
})

test('HDR binds the final destination once and restores both exact projection inverses', () => {
  const { display, gl, scene, cam, output } = fixture()
  const hands = cam.clone()
  const expected = [cam, hands].map(c => c.projectionMatrixInverse.clone())
  let binds = 0
  const set = gl.setRenderTarget
  gl.setRenderTarget = t => {
    if (t === output) binds++
    set(t)
  }
  display.present(scene, new T.Scene(), hands)
  assert.equal(binds, 1)
  assert.equal(gl.getRenderTarget(), output)
  for (const [i,c] of [cam, hands].entries()) assert(c.projectionMatrixInverse.equals(expected[i]))
  assert.equal(display.post.passes.meter.fragmentShader.match(/texture2D\(lastMeter/g).length, 1)
  display.post.dispose()
})

test('Native HDR temporal reconstruction receives the actual raster phase but native optics retain their previous sampling grid',()=>{
  const {display,scene,cam,views,passes}=fixture(),base=cam.projectionMatrix.clone()
  const checkPhase=({native,view,temporal,finish})=>{
    const expected=new T.Vector2((base.elements[8]-view.elements[8])*.5,(base.elements[9]-view.elements[9])*.5)
    assert.ok(expected.length()>0)
    assert.ok(expected.distanceTo(temporal)<1e-12,'actual view sample phase reaches temporal resolve')
    assert.ok(native?finish.length()===0:finish.distanceTo(temporal)<1e-12,'finish keeps its existing source grid')
    assert.ok(cam.projectionMatrix.equals(base),'camera projection is restored')
  }
  display.present(scene)
  checkPhase({native:true,view:views[0],temporal:passes[5][2],finish:passes[6][2]})
  display.present(scene)
  checkPhase({native:true,view:views[1],temporal:passes[12][2],finish:passes[13][2]})
  display.adapt=()=>.75
  display.present(scene)
  checkPhase({native:false,view:views[2],temporal:passes[19][2],finish:passes[20][2]})
  display.post.dispose()
})

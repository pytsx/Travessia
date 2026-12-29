import { monitor } from './diagnostics.js'
import {captureNativeDrawSubmissions} from './render-submissions.js'
import { selectScenery, hasScenery } from './scenery.js'
import { daylightFor } from './daylight.js'
import * as T from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'

// The native pass owns the target and its exact projection. Only publish the
// pair after an actual draw, never when the oblique projection is singular.
function planarCapture(plane, clip) {
  // Off-scene helper. The application keeps its water material and waves.
  const reflector = new Reflector(undefined, {
    textureWidth: 1,
    textureHeight: 1,
    multisample: 0,
  })
  const input = new T.PerspectiveCamera()
  const camera = reflector.getReflectionCamera(input)
  const forward = new T.Vector3(0, 0, 1)
  const shiftEye = new T.Vector3()
  const color = new T.Color(),
    frustum = new T.Frustum(),
    matrix = new T.Matrix4()
  const target = reflector.getRenderTarget()
  target.texture.type = T.UnsignedByteType
  target.texture.name = 'Water reflection'

  const hidden = [], restores = []
  let captured = false
  function draw(scene, gl, eye) {
    // Move the clip plane a small distance underwater. Moving the input eye by twice
    // that amount keeps its reflected position exactly at the physical mirror.
    plane.coplanarPoint(reflector.position).addScaledVector(plane.normal, -clip)
    reflector.quaternion.setFromUnitVectors(forward, plane.normal)
    reflector.updateMatrixWorld()
    input.matrixWorld.copy(eye.matrixWorld)
    shiftEye.setFromMatrixPosition(eye.matrixWorld).addScaledVector(plane.normal, -2 * clip)
    input.matrixWorld.setPosition(shiftEye)
    input.projectionMatrix.copy(eye.projectionMatrix)
    input.far = eye.far
    camera.near = eye.near
    captured = false
    const old = gl.getRenderTarget(),
      alpha = gl.getClearAlpha(),
      xr = gl.xr.enabled,
      shadow = gl.shadowMap.autoUpdate
    gl.getClearColor(color)
    hidden.length = 0
    for (const o of scene.children)
      if (o.visible && o.userData.excludeReflection) {
        o.visible = false
        hidden.push(o)
      }
    try {
      gl.setClearColor(0, 0)
      driver.gl = gl
      reflector.onBeforeRender(driver, scene, input)
    } finally {
      driver.gl = null
      reflector.visible = true
      while (restores.length) restores.pop()()
      for (const o of hidden) o.visible = true
      gl.setClearColor(color, alpha)
      if (gl.getRenderTarget() !== old) gl.setRenderTarget(old)
      gl.shadowMap.autoUpdate = shadow
      gl.xr.enabled = xr
    }
    return captured
  }
  // Reflector owns the target switch, depth mask and oblique projection.
  // Intercept only its draw to select instance lists for the reflected eye.
  const driver = {
    gl: null,
    get xr() {
      return this.gl.xr
    },
    get shadowMap() {
      return this.gl.shadowMap
    },
    get state() {
      return this.gl.state
    },
    getRenderTarget() {
      return this.gl.getRenderTarget()
    },
    setRenderTarget(value) {
      this.gl.setRenderTarget(value)
    },
    autoClear: false,
    clear() {
      this.gl.clear()
    },
    render(scene, camera) {
      const gl = this.gl
      const p = camera.projectionMatrix.elements
      // A singular or flipped oblique clip cannot define a valid reflection.
      const scale = Math.hypot(p[2], p[6], p[10] - 1)
      if (!(p[14] < 0 && scale < 200000)) return
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
      matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      // Select against the reflected eye and its oblique clipping plane.
      monitor.mark('reflexos: preparação e limpeza')
      selectScenery(scene, camera, target, 'reflexos')
      frustum.setFromProjectionMatrix(matrix)
      for (const o of scene.children)
        if (o.visible && o.count && o.userData.mirrorCull)
          restores.push(o.userData.mirrorCull(frustum))
      gl.render(scene, camera)
      captured = true
      monitor.event('reflexo')
    },
  }
  return { target, matrix, draw, dispose() {
    reflector.dispose()
    reflector.geometry.dispose()
  } }
}

// A shared prepass for surfaces on the same scene. Use projective coordinates
// from the last capture so a skipped refresh doesn't slide the image.
const mirrors = new WeakMap()
export function mirror(scene, mesh, uniforms, plane) {
  const pass = planarCapture(plane, 0.025)
  const { target } = pass
  uniforms.mirrorMap.value = target.texture
  const matrix = new T.Matrix4(), frustum = new T.Frustum()
  const box = new T.Box3(),
    offset = new T.Vector3()
  const origin = new T.Vector3(),
    rotation = new T.Quaternion()
  let tick = 0
  const refresh = (gl, eye, quality) => {
    if (
      !mesh.visible ||
      !mesh.parent ||
      mesh.geometry.drawRange.count === 0 ||
      plane.distanceToPoint(eye.position) < 0.025
    ) {
      uniforms.mirrorActive.value = 0
      return
    }
    matrix.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse)
    const shift = uniforms.offsetXZ.value
    box.copy(mesh.geometry.boundingBox).translate(offset.set(shift.x, 0, shift.y))
    if (!frustum.setFromProjectionMatrix(matrix).intersectsBox(box)) {
      uniforms.mirrorActive.value = 0
      return
    }
    const size = [256, 512, 768][quality],
      w = Math.max(1, Math.min(gl.domElement.width, Math.round(size * Math.min(1, eye.aspect)))),
      h = Math.max(1, Math.round(w / eye.aspect))
    if (w !== target.width || h !== target.height) {
      target.setSize(w, h)
      uniforms.mirrorActive.value = 0
    }
    // Interleave secondary captures only in rough water with a nearly
    // stationary camera. Keep the original cadence during turns and travel.
    const steady =
      origin.distanceToSquared(eye.position) < 0.01 &&
      Math.abs(rotation.dot(eye.quaternion)) > 0.99999
    const interval = [4, 2, 1][quality] + (steady && uniforms.rain?.value > 0.5 ? 1 : 0)
    if (
      uniforms.mirrorActive.value &&
      ++tick % interval !== 0 &&
      origin.distanceToSquared(eye.position) < 4 &&
      Math.abs(rotation.dot(eye.quaternion)) > 0.988
    )
      return
    origin.copy(eye.position)
    rotation.copy(eye.quaternion)
    uniforms.mirrorActive.value = 0
    if (!pass.draw(scene, gl, eye)) return false
    uniforms.mirrorVP.value.copy(pass.matrix)
    uniforms.mirrorActive.value = 1
    mesh.userData.captures++
    if (monitor.active && gl.info?.autoReset)
      monitor.event('triângulosReflexo', gl.info.render.triangles)
    return true
  }
  mesh.userData.captures = 0
  mesh.userData.excludeReflection = true
  let entries = mirrors.get(scene)
  if (!entries) mirrors.set(scene, (entries = new Set()))
  entries.add(refresh)
  mesh.material.addEventListener('dispose', () => {
    entries.delete(refresh)
    pass.dispose()
  })
}
// Both cameras sample a single simulation pose. Three normally walks the
// whole scene again on each render, including skeletons and hidden children.
function renderWorldNative(scene, gl, camera, quality, mainView, gpu) {
  const entries = mirrors.get(scene),
    light = daylightFor(scene)
  const auto = scene.matrixWorldAutoUpdate
  try {
    monitor.mark('render: entrada')
    camera.updateMatrixWorld()
    monitor.mark('matrizes: câmera')
    if (entries?.size || light || hasScenery(scene)) {
      if (auto) {
        scene.updateMatrixWorld()
        scene.matrixWorldAutoUpdate = false
      }
      // Only the CPU tree call belongs here, not HDR allocation/GL binding.
      monitor.mark('matrizes')
      monitor.event('matrizes: árvore atualizada',auto)
      if(light){if(gpu)gpu.pass('lighting',()=>light.prepare(gl,camera));else light.prepare(gl,camera)}
      monitor.mark('iluminação')
      if (entries?.size) {
        if(gpu)gpu.pass('reflection',()=>{let captured=false;for(const draw of entries)captured=draw(gl,camera,quality)||captured;return captured},Boolean)
        else for(const draw of entries)draw(gl,camera,quality)
      }
      monitor.mark('reflexos')
      light?.main(gl)
    }
    gl.clear()
    monitor.mark('WebGL: limpeza principal')
    selectScenery(scene, camera, gl.getRenderTarget() ?? gl.domElement, 'principal')
    monitor.mark('visibilidade: restante')
    if (mainView) mainView()
    else {
      if(gpu)gpu.pass('world',()=>gl.render(scene,camera));else gl.render(scene, camera)
      if (monitor.active && gl.info?.autoReset) {
        monitor.event('triângulosCena', gl.info.render.triangles)
        monitor.event('desenhosCena', gl.info.render.calls)
      }
    }
    monitor.mark('cena')
  } finally {
    scene.matrixWorldAutoUpdate = auto
  }
}

// Install no hooks and perform no sampling checks in the default renderer.
function renderWorldMeasured(scene,gl,camera,quality,mainView,gpu){
  if(!monitor.wantsDrawSubmissions)return renderWorldNative(scene,gl,camera,quality,mainView,gpu)
  const {result,sample}=captureNativeDrawSubmissions(gl,camera,scope=>{
    // Compose the existing timed stages. The HDR mainView also draws the
    // native viewmodel camera: the sampler distinguishes it by camera identity.
    const stages={pass:(name,draw,didDraw)=>scope(name,()=>gpu?gpu.pass(name,draw,didDraw):draw())}
    return renderWorldNative(scene,gl,camera,quality,
      mainView?()=>scope('world',mainView):undefined,stages)
  })
  if(sample)monitor.recordDrawSubmissions(sample)
  monitor.mark('diagnóstico: recibos de desenho')
  return result
}
export const renderWorld=monitor.drawCategories?renderWorldMeasured:renderWorldNative

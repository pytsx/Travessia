import { registerReflection, reflectionsFor } from './reflection-budget.js'
import { monitor } from './diagnostics.js'
import {captureNativeDrawSubmissions} from './render-submissions.js'
import { selectScenery, hasScenery } from './scenery.js'
import { daylightFor } from './daylight.js'
import {hasFogSkyRadiance,withFogSkyRadiance} from './fog-sky-radiance.js'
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
  const shiftEye = new T.Vector3(),physicalEye=new T.Vector3()
  const color = new T.Color(),
    frustum = new T.Frustum(),
    matrix = new T.Matrix4()
  const target = reflector.getRenderTarget()
  target.texture.type = T.UnsignedByteType
  target.texture.name = 'Water reflection'

  const hidden = [], restores = []
  let captured = false
  function draw(scene, gl, eye, entries) {
    // Move the clip plane a small distance underwater. Moving the input eye by twice
    // that amount keeps its reflected position exactly at the physical mirror.
    plane.coplanarPoint(reflector.position).addScaledVector(plane.normal, -clip)
    reflector.quaternion.setFromUnitVectors(forward, plane.normal)
    reflector.updateMatrixWorld()
    input.matrixWorld.copy(eye.matrixWorld)
    physicalEye.setFromMatrixPosition(eye.matrixWorld)
    shiftEye.copy(physicalEye).addScaledVector(plane.normal, -2 * clip)
    input.matrixWorld.setPosition(shiftEye)
    input.projectionMatrix.copy(eye.projectionMatrix)
    input.far = eye.far
    camera.near = eye.near
    camera.layers.mask = eye.layers.mask
    captured = false
    const old = gl.getRenderTarget(),
      face = gl.getActiveCubeFace?.() ?? 0,
      mip = gl.getActiveMipmapLevel?.() ?? 0,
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
    // Also cover a water mesh nested under a host-owned group.
    for (const {mesh} of entries) if (mesh.visible && mesh.parent !== scene) {
      mesh.visible = false
      hidden.push(mesh)
    }
    try {
      gl.setClearColor(0, 0)
      driver.gl = gl
      driver.oldTarget = old
      driver.oldFace = face
      driver.oldMip = mip
      reflector.onBeforeRender(driver, scene, input)
    } finally {
      driver.gl = null
      driver.oldTarget = null
      reflector.visible = true
      while (restores.length) restores.pop()()
      for (const o of hidden) o.visible = true
      gl.setClearColor(color, alpha)
      if (gl.getRenderTarget() !== old || (gl.getActiveCubeFace?.() ?? 0) !== face ||
          (gl.getActiveMipmapLevel?.() ?? 0) !== mip) gl.setRenderTarget(old, face, mip)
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
      // Three's Reflector restores the target identity but defaults face/layer
      // and mip to 0. Preserve the complete caller attachment in both paths.
      if (value === this.oldTarget) this.gl.setRenderTarget(value, this.oldFace, this.oldMip)
      else this.gl.setRenderTarget(value)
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
      for (const o of scene.children) {
        if (!o.visible) continue
        if (o.count && o.userData.mirrorCull) restores.push(o.userData.mirrorCull(frustum))
        if (o.userData.mirrorSectors) restores.push(o.userData.mirrorSectors(frustum))
      }
      withFogSkyRadiance(scene,gl,camera,()=>gl.render(scene,camera),{role:'mirror',origin:physicalEye})
      captured = true
      monitor.event('reflexo')
    },
  }
  return { target, matrix, draw, dispose() {
    reflector.dispose()
    reflector.geometry.dispose()
  } }
}

export function mirror(scene, mesh, uniforms, plane, clip = .025, bounds) {
  registerReflection(scene, mesh, uniforms, plane, clip, bounds, planarCapture)
}
// An independent camera rig may live outside the rendered scene (Studio,
// preview or a carried camera). Unlike updateMatrixWorld, updateWorldMatrix
// can resolve its ancestors. Update just that chain, not unrelated siblings;
// force propagates a changed parent through manually mounted local matrices.
// A frozen matrixWorld remains authoritative in Three.
function updateExternalEyeAncestors(node) {
  if(node.parent)updateExternalEyeAncestors(node.parent)
  node.updateWorldMatrix(false,false,true)
}
function updateRenderCamera(scene,camera) {
  if(camera.parent){
    let parent=camera.parent
    while(parent&&parent!==scene)parent=parent.parent
    if(!parent){
      updateExternalEyeAncestors(camera.parent)
      camera.updateWorldMatrix(false,true,true)
      return
    }
  }
  // The usual scene traversal below owns scene-mounted cameras. Preserve
  // the original path also for detached/root and manually frozen scenes.
  camera.updateMatrixWorld()
}
// Both cameras sample a single simulation pose. Three normally walks the
// whole scene again on each render, including skeletons and hidden children.
function renderWorldNative(scene, gl, camera, quality, mainView, gpu) {
  const mirrors = reflectionsFor(scene),
    light = daylightFor(scene)
  const auto = scene.matrixWorldAutoUpdate
  try {
    monitor.mark('render: entrada')
    updateRenderCamera(scene,camera)
    monitor.mark('matrizes: câmera')
    const fogSky=!!scene.fog&&hasFogSkyRadiance(scene)
    if (mirrors || light || fogSky || hasScenery(scene)) {
      if (auto) {
        scene.updateMatrixWorld()
        scene.matrixWorldAutoUpdate = false
      }
      // Only the CPU tree call belongs here, not HDR allocation/GL binding.
      monitor.mark('matrizes')
      monitor.event('matrizes: árvore atualizada',auto)
      if(light){
        const lighting=()=>light.prepare(gl,camera)
        if(gpu)gpu.pass('lighting',lighting);else lighting()
      }
      monitor.mark('iluminação')
      if (mirrors) {
        if (gpu) gpu.pass('reflection', () => mirrors.plan(gl, camera, quality), Boolean)
        else mirrors.plan(gl, camera, quality)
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
      const draw=()=>withFogSkyRadiance(scene,gl,camera,()=>gl.render(scene,camera))
      if(gpu)gpu.pass('world',draw);else draw()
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

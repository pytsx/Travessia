import { monitor } from './diagnostics.js'
import { selectScenery, hasScenery } from './scenery.js'
import { daylightFor } from './daylight.js'
import * as T from 'three'

// A shared prepass for surfaces on the same scene. Use projective coordinates
// from the last capture so a skipped refresh doesn't slide the image.
const mirrors = new WeakMap()
export function mirror(scene, mesh, uniforms, plane) {
  const camera = new T.PerspectiveCamera()
  const normal = plane.normal,
    dir = new T.Vector3(),
    at = new T.Vector3(),
    clip = new T.Vector4(),
    q = new T.Vector4()
  const color = new T.Color(),
    frustum = new T.Frustum(),
    matrix = new T.Matrix4()
  const target = new T.WebGLRenderTarget(1, 1)
  target.texture.name = 'Water reflection'
  uniforms.mirrorMap.value = target.texture
  const box = new T.Box3(),
    offset = new T.Vector3(),
    cut = new T.Plane(),
    hidden = [],
    restores = []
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
    camera.position
      .copy(eye.position)
      .addScaledVector(normal, -2 * plane.distanceToPoint(eye.position))
    camera.up.set(0, 1, 0).applyQuaternion(eye.quaternion).reflect(normal)
    eye.getWorldDirection(dir).reflect(normal)
    camera.lookAt(at.copy(camera.position).add(dir))
    camera.near = eye.near
    camera.far = eye.far
    camera.updateMatrixWorld()
    camera.projectionMatrix.copy(eye.projectionMatrix)
    // Replace the near plane with the water plane to reject underwater geometry.
    cut.copy(plane).applyMatrix4(camera.matrixWorldInverse)
    clip.set(cut.normal.x, cut.normal.y, cut.normal.z, cut.constant + 0.025)
    const p = camera.projectionMatrix.elements
    q.set(
      (Math.sign(clip.x) + p[8]) / p[0],
      (Math.sign(clip.y) + p[9]) / p[5],
      -1,
      (1 + p[10]) / p[14],
    )
    const dot = clip.dot(q)
    if (dot <= 0.00001) {
      uniforms.mirrorActive.value = 0
      return
    }
    clip.multiplyScalar(2 / dot)
    p[2] = clip.x
    p[6] = clip.y
    p[10] = clip.z + 1
    p[14] = clip.w
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    uniforms.mirrorVP.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    const old = gl.getRenderTarget(),
      alpha = gl.getClearAlpha(),
      shadow = gl.shadowMap.autoUpdate
    gl.getClearColor(color)
    hidden.length = 0
    for (const o of scene.children)
      if (o.visible && o.userData.excludeReflection) {
        o.visible = false
        hidden.push(o)
      }
    try {
      gl.shadowMap.autoUpdate = false
      gl.setRenderTarget(target)
      gl.setClearColor(0, 0)
      gl.clear()
      // Build from the reflected eye. Only proxies entirely inside the
      // oblique clipping planes can write to this depth pyramid.
      monitor.mark('reflexos: preparação e limpeza')
      selectScenery(scene, camera, target, 'reflexos')
      frustum.setFromProjectionMatrix(uniforms.mirrorVP.value)
      for (const o of scene.children)
        if (o.visible && o.count && o.userData.mirrorCull)
          restores.push(o.userData.mirrorCull(frustum))
      gl.render(scene, camera)
      if (monitor.active && gl.info?.autoReset)
        monitor.event('triângulosReflexo', gl.info.render.triangles)
      uniforms.mirrorActive.value = 1
      mesh.userData.captures++
      monitor.event('reflexo')
    } finally {
      while (restores.length) restores.pop()()
      for (const o of hidden) o.visible = true
      gl.setClearColor(color, alpha)
      gl.setRenderTarget(old)
      gl.shadowMap.autoUpdate = shadow
    }
  }
  mesh.userData.captures = 0
  mesh.userData.excludeReflection = true
  let entries = mirrors.get(scene)
  if (!entries) mirrors.set(scene, (entries = new Set()))
  entries.add(refresh)
  mesh.material.addEventListener('dispose', () => {
    entries.delete(refresh)
    target.dispose()
  })
}
// Both cameras sample a single simulation pose. Three normally walks the
// whole scene again on each render, including skeletons and hidden children.
export function renderWorld(scene, gl, camera, quality, mainView) {
  const entries = mirrors.get(scene),
    light = daylightFor(scene)
  const auto = scene.matrixWorldAutoUpdate
  try {
    camera.updateMatrixWorld()
    if (entries?.size || light || hasScenery(scene)) {
      if (auto) {
        scene.updateMatrixWorld()
        scene.matrixWorldAutoUpdate = false
      }
      monitor.mark('matrizes')
      light?.prepare(gl, camera)
      monitor.mark('iluminação')
      if (entries) for (const draw of entries) draw(gl, camera, quality)
      monitor.mark('reflexos')
      light?.main(gl)
    }
    gl.clear()
    monitor.mark('WebGL: limpeza principal')
    selectScenery(scene, camera, gl.getRenderTarget() ?? gl.domElement, 'principal')
    monitor.mark('visibilidade: restante')
    if (mainView) mainView()
    else {
      gl.render(scene, camera)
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

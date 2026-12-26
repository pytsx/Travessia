import { allScenery, selectScenery } from './scenery.js'
import { Vector3, Box3 } from 'three'
import { LightProbeGridWebGL } from 'three/addons/lighting/LightProbeGridWebGL.js'
import { daylightFor } from './daylight.js'

const profiles = [
  [2, 2, 2],
  [3, 2, 3],
  [4, 3, 4],
]

// One local volume. Never publish a partially written atlas or capture the old grid.
export function createIndirectLighting(
  scene,
  display,
  { enabled = false, size = [24, 8, 24], intensity = 0.35, exclude = () => false } = {},
) {
  const gl = display.gl,
    rig = daylightFor(scene)
  const stats = {
    status: 'off',
    probes: 0,
    active: 0,
    atlasBytes: 0,
    invalidations: 0,
    rebuilds: 0,
    disposals: 0,
    bakeMs: 0,
    maxSliceMs: 0,
    slices: 0,
    updateMs: 0,
    entryMs: null,
    gpuMs: null,
    waitMs: null,
  }
  const idle = { stats, invalidate() {}, update() {}, dispose() {} }
  if (!enabled) return idle
  if (
    !rig ||
    rig.indirect ||
    scene.environment ||
    !gl?.capabilities?.isWebGL2 ||
    !gl.extensions.has('EXT_color_buffer_float') ||
    !gl.extensions.has('OES_texture_float_linear')
  ) {
    stats.status = 'unsupported'
    return idle
  }
  if (
    size.length !== 3 ||
    !size.every((n) => Number.isFinite(n) && n > 0) ||
    !(intensity >= 0 && intensity <= 1)
  )
    throw new RangeError('Invalid probe volume')
  const extent = new Vector3(...size),
    bounds = new Box3(),
    center = new Vector3()
  const direction = new Vector3(),
    weight = rig.uniforms.probeWeight
  let grid,
    cursor = 0,
    quality,
    wet,
    day,
    dirty = true,
    stopped = false,
    started
  function release() {
    if (!grid) return
    grid.removeFromParent()
    grid.dispose()
    grid = null
    weight.value = stats.active = stats.atlasBytes = stats.probes = cursor = 0
    stats.disposals++
  }
  function invalidate(box) {
    if (stopped || dirty || (box && !bounds.intersectsBox(box))) return
    dirty = true
    stats.invalidations++
    stats.status = 'pending'
    release()
  }
  function dispose() {
    if (stopped) return
    stopped = true
    release()
    delete rig.indirect
    stats.status = 'disposed'
    gl.domElement?.removeEventListener('webglcontextrestored', reset)
  }
  function reset() {
    invalidate()
  }
  function update(
    { safe = false, rain = 0, day: daylight = 1 } = {},
    observer = display.cam.position,
  ) {
    if (stopped) return
    const before = performance.now()
    let bake = 0
    try {
      if (scene.environment || daylightFor(scene) !== rig) {
        invalidate()
        return
      }
      if (grid) {
        // Taper the entire contribution before the observer crosses a threshold.
        const drift = Math.max(
          Math.abs(daylight - day) / 0.2,
          Math.abs(rain - wet) / 0.35,
          (1 - direction.dot(rig.uniforms.solarDir.value)) / 0.02,
          Math.abs(observer.x - center.x) / (extent.x * 0.4),
          Math.abs(observer.y - center.y) / (extent.y * 0.45),
          Math.abs(observer.z - center.z) / (extent.z * 0.4),
        )
        if (display.quality !== quality || drift >= 1) invalidate()
        else if (stats.active) weight.value = intensity * Math.min(1, (1 - drift) * 4)
      }
      if (!safe || stats.active) return
      if (dirty) {
        started = before
        quality = display.quality
        wet = rain
        day = daylight
        direction.copy(rig.uniforms.solarDir.value)
        center.copy(observer)
        bounds.setFromCenterAndSize(center, extent)
        const [x, y, z] = profiles[quality]
        grid = new LightProbeGridWebGL(...size, x, y, z)
        grid.position.copy(center)
        grid.updateMatrixWorld()
        stats.probes = x * y * z
        stats.atlasBytes = x * y * 7 * (z + 2) * 16
        stats.status = 'baking'
        dirty = false
      }
      const hidden = []
      const start = performance.now()
      try {
        scene.traverseVisible((o) => {
          if (
            o.isPoints ||
            o.isSprite ||
            o.isSkinnedMesh ||
            o.name === 'Rain' ||
            o.userData.excludeProbes ||
            o.userData.water ||
            o.material?.userData?.water ||
            o.userData.excludeReflection ||
            exclude(o)
          ) {
            hidden.push(o)
            o.visible = false
          }
        })
        allScenery(scene)
        grid.bake(gl, scene, { start: cursor, count: 1, cubemapSize: 8, far: 48 })
      } finally {
        for (const o of hidden) o.visible = true
        if (display.cam) selectScenery(scene, display.cam)
        bake = performance.now() - start
        stats.bakeMs += bake
        stats.maxSliceMs = Math.max(stats.maxSliceMs, bake)
        stats.slices++
      }
      if (++cursor === stats.probes) {
        scene.add(grid)
        weight.value = intensity
        stats.active = 1
        stats.rebuilds++
        stats.entryMs = performance.now() - started
        stats.status = 'ready'
      }
    } catch (error) {
      dispose()
      stats.status = 'failed'
      stats.error = error?.stack || String(error)
    } finally {
      stats.updateMs += performance.now() - before - bake
    }
  }
  rig.indirect = { stats, invalidate, update, dispose }
  gl.domElement?.addEventListener('webglcontextrestored', reset)
  stats.status = 'pending'
  return rig.indirect
}

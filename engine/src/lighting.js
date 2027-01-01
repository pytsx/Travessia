import * as T from 'three'

// Positions and ranges alone determine membership. Flickering an active
// light should not rebuild instance buffers. Distance zero means infinite.
export function pointLightVolumes(scene) {
  const spheres = []
  const position = new T.Vector3()
  let count, changed
  function visit(light) {
    if (!light.isPointLight || light.intensity === 0) return
    light.getWorldPosition(position)
    const radius = light.distance > 0 ? light.distance : Infinity
    let volume = spheres[count]
    if (!volume || volume.radius !== radius || !volume.center.equals(position)) {
      if (!volume) volume = spheres[count] = new T.Sphere()
      volume.set(position, radius)
      changed = true
    }
    count++
  }
  return {
    update() {
      count = 0
      changed = false
      scene.traverseVisible(visit)
      if (count !== spheres.length) changed = true
      spheres.length = count
      return changed
    },
    intersectsBox(box) {
      for (const s of spheres) if (box.intersectsSphere(s)) return true
      return false
    },
    overlaps(bounds) {
      for (const s of spheres) if (s.intersectsSphere(bounds)) return true
      return false
    },
  }
}

// Only skip the direct point-light loop. Preserve hemispheric and directional
// lights, shadows, fog, wind, alpha cutouts and the material's original hooks.
export function unlitByPoints(source) {
  const material = source.clone()
  const key = source.customProgramCacheKey(),
    compile = source.onBeforeCompile
  material.customProgramCacheKey = () => key + '-outside-point-lights'
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(source, shader, renderer)
    const chunk = T.ShaderChunk.lights_fragment_begin,
      loop = '#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )'
    // A receiver such as water-bed-light can expand the native chunk
    // before the sector split. Keep its generated receiver code intact;
    // disable the same point loop whether it is included or expanded.
    shader.fragmentShader = shader.fragmentShader.includes('#include <lights_fragment_begin>')
      ? shader.fragmentShader.replace('#include <lights_fragment_begin>', chunk.replace(loop, '#if 0'))
      : shader.fragmentShader.replace(loop, '#if 0')
  }
  return material
}

// Static geometry, world-space instance matrices. Include the maximum vertex
// displacement (in metres) in both the main and the reflected view.
export function splitInstances(mesh, lights, padding = 0) {
  if (!Number.isFinite(padding) || padding < 0) throw new RangeError('Invalid displacement')
  const geo = mesh.geometry
  if (!geo.boundingSphere) geo.computeBoundingSphere()
  const sphere = new T.Sphere()
  const outside = new T.InstancedMesh(geo, unlitByPoints(mesh.material), mesh.instanceMatrix.count)
  outside.frustumCulled = mesh.frustumCulled
  outside.castShadow = mesh.castShadow
  outside.receiveShadow = mesh.receiveShadow
  outside.userData.excludeReflection = mesh.userData.excludeReflection
  outside.instanceMatrix.setUsage(mesh.instanceMatrix.usage)
  return {
    outside,
    select(matrix) {
      sphere.copy(geo.boundingSphere).applyMatrix4(matrix)
      sphere.radius += padding + 0.001
      return lights.overlaps(sphere) ? mesh : outside
    },
  }
}

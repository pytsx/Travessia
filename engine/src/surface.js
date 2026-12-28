import * as T from 'three'

// Capture the dry finish once, never multiply the previous frame's color.
export function wetFinish(...materials) {
  const finishes = [...new Set(materials)].map((m) => ({
    m,
    color: m.color.clone(),
    shine: m.shininess,
    spec: m.specular.clone(),
  }))
  let last = -1
  return (wet) => {
    if (wet === last) return
    last = wet
    for (const { m, color, shine, spec } of finishes) {
      m.color.copy(color).multiplyScalar(1 - 0.23 * wet)
      if(m.userData.terrainWet){
        m.userData.terrainWet.value=wet
        m.specular.copy(spec).multiplyScalar(1+wet*.45)
      }else{
        m.specular.copy(spec).multiplyScalar(1 + wet * 1.8)
        m.shininess = shine + wet * 44
      }
    }
  }
}

// Heel and toe share one batch. A second batch represents ballistic spray.
export function surfaceEffects(scene, height) {
  function batch(geo, color, capacity, opacity) {
    const mesh = new T.InstancedMesh(
      geo,
      new T.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
      capacity,
    )
    mesh.count = 0
    mesh.visible = false
    mesh.frustumCulled = false
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.userData.excludeReflection = true
    scene.add(mesh)
    return mesh
  }
  const prints =
    height && batch(new T.CircleGeometry(1, 10).rotateX(-Math.PI / 2), 0x281b14, 96, 0.47)
  const drops = batch(new T.OctahedronGeometry(), 0xd7f5ff, 144, 0.72)
  const o = new T.Object3D(),
    up = new T.Vector3(0, 1, 0),
    normal = new T.Vector3()
  function add(m) {
    if (m.count >= m.instanceMatrix.count) return
    o.updateMatrix()
    m.setMatrixAt(m.count++, o.matrix)
  }
  function flush(m) {
    m.visible = m.count > 0
    if (m.visible) {
      m.instanceMatrix.clearUpdateRanges()
      m.instanceMatrix.addUpdateRange(0, m.count * 16)
      m.instanceMatrix.needsUpdate = true
    }
  }
  return (env) => {
    drops.count = 0
    if (prints) prints.count = 0
    for (const a of env.effects) {
      const t = env.time - a.start
      if (t >= a.life) continue
      const fade = Math.min(1, (a.life - t) * 3)
      if (a.type === 'splash') {
        for (let j = 0; j < 6; j++) {
          const angle = j * 2.4 + a.x,
            v = (0.62 + j * 0.13) * a.amount
          const y = a.y + t * (2.15 + 0.13 * j - 4.905 * t)
          if (y < a.y) continue
          o.position.set(a.x + v * t * Math.cos(angle), y, a.z + v * t * Math.sin(angle))
          o.rotation.set(0, angle, 0)
          o.scale.set(0.038, 0.076, 0.038).multiplyScalar(fade)
          add(drops)
        }
      } else if (prints) {
        if (!a.normal) {
          const { x, z } = a
          a.normal = normal
            .set(
              height(x - 0.07, z) - height(x + 0.07, z),
              0.14,
              height(x, z - 0.07) - height(x, z + 0.07),
            )
            .normalize()
            .clone()
        }
        o.position.set(a.x, a.y + 0.023, a.z)
        o.quaternion.setFromUnitVectors(up, a.normal)
        o.rotateY(-a.yaw - 0.09 * a.side)
        o.scale.set(0.068 * fade, 1, 0.093 * fade)
        add(prints)
        o.translateZ(0.144)
        o.scale.set(0.054 * fade, 1, 0.058 * fade)
        add(prints)
      }
    }
    if (prints) flush(prints)
    flush(drops)
  }
}

// Apply a shear along the local up axis. The root stays fixed and the source
// matrix is immutable. The caller copies the scratch result into its instance.
export function brushTransform() {
  const scratch = new T.Matrix4()
  return (matrix, actor) => {
    const m = matrix.elements,
      dx = m[12] - actor.x,
      dz = m[14] - actor.z
    const r2 = dx * dx + dz * dz
    if (r2 >= 1.21 || actor.y > 0.3) return matrix
    const k = 1 - r2 / 1.21,
      weight = k * k * (3 - 2 * k)
    const out = scratch.copy(matrix).elements
    out[4] += dx * weight * m[5] * 1.4
    out[6] += dz * weight * m[5] * 1.4
    out[5] *= 1 - weight * 0.55
    return scratch
  }
}

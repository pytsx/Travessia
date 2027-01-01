import {
  Vector3,
  Quaternion,
  Matrix4,
  InstancedBufferAttribute,
  InstancedMesh,
  MeshBasicMaterial,
  DynamicDrawUsage,
  OctahedronGeometry,
  CircleGeometry,
  PlaneGeometry,
  DoubleSide,
  AdditiveBlending,
  NormalBlending,
} from 'three'

import { uploadInstances } from './instances.js'

const vec = () => new Vector3()
const tau = Math.PI * 2
// Batch surface marks, oriented cards and faceted shards on demand.
// Each family shares one instance buffer per blend. Common scene ceiling.
export function vfxGeometry(scene, capacity, stats) {
  const groups = new Map(),
    axis = vec(),
    scale = vec(),
    rotation = new Quaternion(),
    matrix = new Matrix4()
  const z = vec().set(0, 0, 1)
  function batch(type, blend) {
    const key = type + blend
    if (groups.has(key)) return groups.get(key)
    const geometry =
      type === 'shard'
        ? new OctahedronGeometry(1)
        : type === 'decal'
          ? new CircleGeometry(1, 24)
          : new PlaneGeometry(2, 2)
    const color = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage)
    geometry.setAttribute('color', color)
    const material = new MeshBasicMaterial({
      vertexColors: true,
      depthWrite: false,
      transparent: true,
      side: DoubleSide,
      blending: blend === 'alpha' ? NormalBlending : AdditiveBlending,
      polygonOffset: type === 'decal',
      polygonOffsetFactor: -2,
    })
    material.forceSinglePass = true
    const m = new InstancedMesh(geometry, material, capacity)
    m.instanceMatrix.setUsage(DynamicDrawUsage)
    m.count = 0
    m.name = 'VFX ' + key
    m.renderOrder = 2
    m.userData.excludeReflection = true
    m.frustumCulled = false
    scene.add(m)
    groups.set(key, m)
    return m
  }
  return {
    prepare(components){
      for(const c of components)if(['shard','fragments','decal','sprite'].includes(c.op))batch(c.op==='fragments'?'shard':c.op,c.blend).visible=false
      return groups.size
    },
    begin() {
      stats.instances = 0
      for (const m of groups.values()) m.count = 0
    },
    push(c, p, size, alpha, velocity) {
      if (stats.instances >= capacity) {
        stats.droppedInstances++
        return
      }
      const m = batch(c.op === 'fragments' ? 'shard' : c.op, c.blend)
      axis.copy(velocity ?? c.direction)
      if (axis.lengthSq() < 1e-9) axis.copy(c.direction)
      rotation.setFromUnitVectors(z, axis.normalize())
      scale.set(
        size,
        c.op === 'sprite' ? size * c.aspect : size,
        c.op === 'shard' || c.op === 'fragments' ? size * c.aspect : size,
      )
      m.setMatrixAt(m.count, matrix.compose(p, rotation, scale))
      m.geometry.attributes.color.setXYZW(m.count++, c.color.r, c.color.g, c.color.b, Math.min(1, alpha))
      stats.instances++
    },
    end() {
      for (const m of groups.values()) {
        m.visible = !!m.count
        if (!m.count) continue
        stats.drawCalls++
        // Only the live prefix was written. Preserve any pending dirty span
        // from a frame the native renderer did not upload.
        uploadInstances(m.instanceMatrix, 0, m.count)
        uploadInstances(m.geometry.attributes.color, 0, m.count)
      }
    },
    dispose() {
      for (const m of groups.values()) {
        m.removeFromParent()
        m.geometry.dispose()
        m.material.dispose()
        m.dispose()
      }
      groups.clear()
    },
  }
}

// Tapered, coherent curves. Both endpoints remain exact even under noise.
// Flow samples a moving interval of the same curve instead of a new emitter.
export function strands() {
  const dir = vec(),
    u = vec(),
    v = vec(),
    a = vec(),
    b = vec()
  function sample(out, l, x, phase, t) {
    const c = l.c,
      w = Math.sin(Math.PI * x),
      angle = phase + c.frequency * x * tau + c.spin * t
    const noise = c.noise * Math.sin(phase + 13 * x + t * 3.4) * Math.sin(phase + 7 * x - t * 2.2)
    if (l.control)
      out
        .copy(l.at)
        .multiplyScalar((1 - x) ** 2)
        .addScaledVector(l.control, 2 * x * (1 - x))
        .addScaledVector(l.to, x * x)
    else out.lerpVectors(l.at, l.to, x)
    return out
      .addScaledVector(u, w * (Math.cos(angle) * c.bend + noise))
      .addScaledVector(v, w * (Math.sin(angle) * c.bend + noise * 0.47))
  }
  return function (l, t, size, opacity, batch, reserve) {
    const c = l.c,
      flow = c.op === 'flow',
      n = flow ? 1 : Math.max(2, Math.ceil(c.steps * l.lod))
    const count = Math.ceil(c.strands * l.lod)
    if (!reserve(n * count)) return
    dir.subVectors(l.to, l.at).normalize()
    u.set(0, 1, 0)
    if (Math.abs(dir.y) > 0.95) u.set(1, 0, 0)
    u.cross(dir).normalize()
    v.crossVectors(dir, u)
    for (let j = 0; j < count; j++) {
      const phase = (tau * j) / count + (l.owner.graph.seed % 173) * 0.013
      if (flow) {
        const x = (t * Math.abs(c.frequency) + j * 0.618033989) % 1
        sample(a, l, x, phase, t)
        sample(b, l, Math.max(0, x - 0.12), phase, t)
        batch.segment(a, b, size, c.color, opacity * Math.sin(x * Math.PI), size * c.taper)
      } else {
        a.copy(l.at)
        for (let i = 1; i <= n; i++) {
          const x = i / n
          sample(b, l, x, phase, t)
          batch.segment(
            a,
            b,
            size * (1 + ((c.taper - 1) * (i - 1)) / n),
            c.color,
            opacity,
            size * (1 + (c.taper - 1) * x),
          )
          a.copy(b)
        }
      }
    }
  }
}

import {
  AdditiveBlending, NormalBlending, DynamicDrawUsage, InstancedBufferAttribute,
  InstancedMesh, Matrix4, MeshBasicMaterial, SphereGeometry, Vector3,
} from 'three'
import { vfxGeometry, strands } from './vfx-geometry.js'
import { streakBatch } from './streaks.js'

// A real depth-tested shell with per-instance RGBA. Ordinary Three materials
// keep fog, output transfer and the host's post-processing path intact.
function shells(capacity, mode) {
  const geometry = new SphereGeometry(1, 24, 16)
  const tint = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
  geometry.setAttribute('color', tint.setUsage(DynamicDrawUsage))
  const material = new MeshBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false,
    blending: mode === 'alpha' ? NormalBlending : AdditiveBlending,
  })
  const mesh = new InstancedMesh(geometry, material, capacity)
  mesh.instanceMatrix.setUsage(DynamicDrawUsage)
  mesh.count = 0
  mesh.frustumCulled = false
  mesh.userData.excludeReflection = true
  const matrix = new Matrix4()
  return {
    mesh,
    push(p, size, color, opacity) {
      matrix.makeScale(size,size,size).setPosition(p)
      mesh.setMatrixAt(mesh.count, matrix)
      tint.setXYZW(mesh.count++, color.r, color.g, color.b, opacity)
    },
    end() {
      if (!mesh.count) return
      mesh.instanceMatrix.needsUpdate = tint.needsUpdate = true
    },
  }
}

export function vfxBatches(scene, segments, spheres, stats, instances, height, coverage) {
  const geometry = vfxGeometry(scene, instances, stats), path = strands()
  const a = new Vector3(), b = new Vector3()
  const batches = { additive: streakBatch(segments), alpha: streakBatch(segments, {mode:'alpha'}) }
  const solids = { additive: shells(spheres, 'additive'), alpha: shells(spheres, 'alpha') }
  const modes = ['alpha','additive']
  const all = [solids.alpha.mesh, batches.alpha.mesh, solids.additive.mesh, batches.additive.mesh]
  for (const [i, mesh] of all.entries()) {
    mesh.visible = false
    mesh.name = 'VFX ' + i
    mesh.renderOrder = i + 1
    scene.add(mesh)
  }
  function reserve(n) {
    if (stats.segments + n > segments) {
      stats.droppedSegments += n
      return false
    }
    stats.segments += n
    return true
  }
  function submit(c, p, size, opacity, lod, tail, layer, time, velocity) {
    if (size <= 0 || opacity <= 0) return
    opacity = Math.min(1, opacity)
    // Bounded proxy for screen coverage in squared angular radii, not
    // a GPU counter. Estimate thin sections by length times thickness.
    if (c.op && layer.inverseDistance) {
      const area = c.segments ? Math.PI*2*size*c.width :
        layer.to ? size*(p.distanceTo(layer.to)+size)*c.strands :
        tail ? size*(p.distanceTo(tail)+size) : size*size*c.aspect
      const next=stats.coverage+area*layer.inverseDistance
      if(next>coverage){stats.droppedCoverage++;return}
      stats.coverage=next
    }
    const batch = batches[c.blend]
    if (c.op === 'flow' || c.op === 'filament') path(layer,time,size,opacity,batch,reserve)
    else if (c.op === 'shard' || c.op === 'fragments' || c.op === 'decal' || c.op === 'sprite')
      geometry.push(c,p,size,opacity,velocity)
    else if (c.type === 'sphere') {
      if (stats.spheres >= spheres) { stats.droppedSpheres++; return }
      solids[c.blend].push(p, size, c.color, opacity)
      stats.spheres++
    } else if (c.segments) {
      const n = Math.max(8, Math.ceil(c.segments * lod))
      if (!reserve(n)) return // never leave an open ring on overflow
      a.copy(p).addScaledVector(c.u, size)
      if (c.surface!==undefined) a.y=height(a.x,a.z)+c.surface
      for (let i = 1; i <= n; i++) {
        const t = i * 2 * Math.PI / n
        b.copy(p).addScaledVector(c.u, size * Math.cos(t)).addScaledVector(c.v, size * Math.sin(t))
        if (c.surface!==undefined) b.y=height(b.x,b.z)+c.surface
        batch.segment(a, b, c.width, c.color, opacity)
        a.copy(b)
      }
    } else if (reserve(1)) {
      if (c.type === 'beam') batch.segment(p, a.copy(p).addScaledVector(c.direction,c.length), size, c.color, opacity)
      else if (tail) batch.segment(tail, p, size, c.color, opacity, size * 1.06)
      else batch.point(p, size, c.color, opacity)
    }
  }
  return {
    submit,
    begin() {
      geometry.begin()
      stats.coverage = 0
      stats.drawCalls = stats.segments = stats.spheres = 0
      for (const mode of modes) {
        batches[mode].begin()
        solids[mode].mesh.count = 0
      }
    },
    end() {
      geometry.end()
      for (const mode of modes) {
        const batch = batches[mode], solid = solids[mode]
        batch.end()
        solid.end()
        batch.mesh.visible = batch.stats.count > 0
        if (batch.mesh.visible) stats.uploadRanges++
        solid.mesh.visible = solid.mesh.count > 0
        stats.drawCalls += Number(batch.mesh.visible) + Number(solid.mesh.visible)
      }
    },
    dispose() {
      geometry.dispose()
      for (const mesh of all) {
        mesh.removeFromParent()
        mesh.geometry.dispose()
        mesh.material.dispose()
        if (mesh.isInstancedMesh) mesh.dispose()
      }
    },
  }
}

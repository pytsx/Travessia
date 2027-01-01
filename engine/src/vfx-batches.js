import {
  AdditiveBlending, NormalBlending, DynamicDrawUsage, InstancedBufferAttribute,
  InstancedMesh, Matrix4, MeshBasicMaterial, SphereGeometry, Vector3,
} from 'three'
import { vfxGeometry, strands } from './vfx-geometry.js'
import { streakBatch } from './streaks.js'
import { vfxHalos } from './vfx-halos.js'
import {billowBatch} from './vfx-billow.js'
import { uploadInstances } from './instances.js'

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
      uploadInstances(mesh.instanceMatrix, 0, mesh.count)
      uploadInstances(tint, 0, mesh.count)
    },
  }
}

export function vfxBatches(scene, segments, spheres, stats, instances, height, coverage, haloCapacity=0, textures={}) {
  const halos=vfxHalos(scene,haloCapacity,textures,stats)
  const geometry = vfxGeometry(scene, instances, stats), path = strands()
  const a = new Vector3(), b = new Vector3(), radial = new Vector3()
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
  let billow=null
  function organicSmoke(){
    if(!billow){billow=billowBatch(segments);billow.mesh.visible=false;billow.mesh.renderOrder=2;scene.add(billow.mesh)}
    return billow
  }
  function reserve(n) {
    if (stats.segments + n > segments) {
      stats.droppedSegments += n
      return false
    }
    stats.segments += n
    return true
  }
  function submit(c, p, size, opacity, lod, tail, layer, time, velocity, particleSeed) {
    if (size < 0 || (size === 0&&!c.allowZeroRadius) || opacity <= 0) return
    opacity = Math.min(1, opacity)
    // Bounded proxy for screen coverage in squared angular radii, not
    // a GPU counter. Estimate thin sections by length times thickness.
    if (c.op && layer.inverseDistance) {
      const area = c.op==='radialSpikes'
        ? Math.ceil((c.spikeCount+Number(c.spikeEnd))/c.spikeStride)*
          (((c.spikePattern?c.spikeHeight*c.spikePatternMax:Math.max(c.spikeHeight,c.spikeAlternate)+c.spikeAmplitude)+Math.abs(c.radialOffset)+c.width)*c.width+c.tipSize*c.tipSize)
        : c.segments ? (c.op==='arc'?c.arcSpan:Math.PI*2)*size*c.width :
        layer.to ? size*(p.distanceTo(layer.to)+size)*c.strands :
        tail ? size*(p.distanceTo(tail)+size) : size*size*c.aspect
      const next=stats.coverage+area*layer.inverseDistance
      if(next>coverage){stats.droppedCoverage++;return}
      stats.coverage=next
    }
    const batch = batches[c.blend]
    if(c.op==='billow'){if(reserve(1))organicSmoke().point(p,size,c.color,opacity,particleSeed,time)}
    else if(c.op==='textureHalo')halos.push(c,p,size,opacity)
    else if (c.op === 'flow' || c.op === 'filament') path(layer,time,size,opacity,batch,reserve)
    else if (c.op === 'shard' || c.op === 'fragments' || c.op === 'decal' || c.op === 'sprite')
      geometry.push(c,p,size,opacity,velocity)
    else if (c.type === 'sphere') {
      if (stats.spheres >= spheres) { stats.droppedSpheres++; return }
      solids[c.blend].push(p, size, c.color, opacity)
      stats.spheres++
    } else if(c.op==='radialSpikes'){
      const count=c.spikeCount,stride=c.spikeStride,end=count+(c.spikeEnd?1:0)
      if(!(c.arcSpan>0)||!reserve(Math.ceil(end/stride)*(c.tipSize>0?2:1)))return
      for(let i=0;i<end;i+=stride){
        const angle=c.arcStart+c.spin*time+i*c.arcSpan/count
        radial.copy(c.u).multiplyScalar(Math.cos(angle)).addScaledVector(c.v,Math.sin(angle))
        a.copy(p).addScaledVector(radial,size)
        if(c.surface!==undefined)a.y=height(a.x,a.z)+c.surface
        b.copy(a).addScaledVector(radial,c.radialOffset)
        b.y+=c.spikePattern?c.spikeHeight*c.spikePattern[i/stride]:(i%2?c.spikeAlternate:c.spikeHeight)+c.spikeAmplitude*Math.abs(Math.sin(c.spikeFrequency*angle+c.spikePhase))
        batch.segment(a,b,c.width,c.color,opacity,c.spikeTipWidth??c.width)
        if(c.tipSize>0)batch.point(b,c.tipSize,c.tipColor,c.tipOpacity)
      }
    } else if (c.segments) {
      const n = Math.max(8, Math.ceil(c.segments * lod))
      const partial=c.op==='arc'
      const span=partial?c.arcSpan:Math.PI*2
      const start=partial?c.arcStart+c.spin*time:0
      if(partial&&!(span>0))return
      if (!reserve(n)) return // never leave an open ring/arc on overflow
      if(partial)a.copy(p).addScaledVector(c.u,size*Math.cos(start)).addScaledVector(c.v,size*Math.sin(start))
      else a.copy(p).addScaledVector(c.u, size)
      if (c.surface!==undefined) a.y=height(a.x,a.z)+c.surface
      for (let i = 1; i <= n; i++) {
        const t = partial?start+i*span/n:i*2*Math.PI/n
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
    prepare(components){if(components.some(c=>c.op==='billow'))organicSmoke();return Object.freeze({geometryBatches:geometry.prepare(components),haloSlots:halos.prepare(components)})},
    begin() {
      geometry.begin()
      halos.begin()
      billow?.begin()
      stats.coverage = 0
      stats.drawCalls = stats.segments = stats.spheres = 0
      for (const mode of modes) {
        batches[mode].begin()
        solids[mode].mesh.count = 0
      }
    },
    end() {
      geometry.end()
      halos.end()
      if(billow){billow.end();billow.mesh.visible=billow.stats.count>0;if(billow.mesh.visible){stats.drawCalls++;stats.uploadRanges++}}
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
      halos.dispose()
      billow?.dispose()
      for (const mesh of all) {
        mesh.removeFromParent()
        mesh.geometry.dispose()
        mesh.material.dispose()
        if (mesh.isInstancedMesh) mesh.dispose()
      }
    },
  }
}

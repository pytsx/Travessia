import { Vector3 } from 'three'
import { graphState, prepareLayer, sampleGraph, colour } from './vfx-bindings.js'
export { vfxHands } from './vfx-bindings.js'
export { vfxProperties, vfxOperators } from './vfx-graph.js'
import { random } from './physics.js'
import { isVfxRecipe } from './vfx-recipe.js'
import { vfxBatches } from './vfx-batches.js'
import {validateVfxTextures} from './vfx-halos.js'
export {createVfxHalo} from './vfx-halos.js'
export {createVfxMotes,createVfxFlames} from './vfx-ambient.js'
export {createVfxEmberOrb} from './vfx-ember-orb.js'
export {ambientFlameWeatherProfile,resolveAmbientFlameWeather} from './ambient-flame-weather.js'
export { compileVfx, vfxCatalog } from './vfx-recipe.js'

const vec = () => new Vector3()
const valid = p => Number.isFinite(p?.x) && Number.isFinite(p?.y) && Number.isFinite(p?.z)
const origin = Object.freeze({ x:0, y:0, z:0 })
function curve(keys, t) {
  const x = Math.min(1, Math.max(0,t)) * (keys.length - 1)
  const i = Math.min(keys.length - 2, Math.floor(x))
  return keys[i] + (keys[i + 1] - keys[i]) * (x - i)
}
function envelope(c, t) {
  const incoming = c.fadeIn ? t / c.fadeIn : 1
  const outgoing = c.fadeOut ? (c.duration - t) / c.fadeOut : 1
  return Math.max(0, Math.min(1, incoming, outgoing))
}
function sample(layer, dt=0) {
  if (layer.owner.graph) return sampleGraph(layer,dt,curve)
  const { target, at, c } = layer
  if (target.isObject3D) target.getWorldPosition(at)
  else at.copy(target)
  if (!valid(at)) return false
  at.add(c.position)
  return true
}
function spread(out, c, rng, angle) {
  const z = 1 - rng() * (1 - Math.cos(angle))
  const r = Math.sqrt(Math.max(0, 1 - z*z)), a = rng() * 2 * Math.PI
  return out.copy(c.direction).multiplyScalar(z)
    .addScaledVector(c.u, r * Math.cos(a)).addScaledVector(c.v, r * Math.sin(a))
}
function initParticle(p, l, t, age, opacity, scratch) {
  const { c, rng } = l
  p.layer = l
  l.live++
  p.age = age
  p.opacity = opacity
  p.base.lerpVectors(l.previous, l.at, t)
  p.velocity.set(0,0,0)
  p.variation = 1
  if (c.type === 'trail') {
    p.end.copy(l.last)
    l.last.copy(p.base)
    return
  }
  if (c.shape === 'sphere') {
    p.base.addScaledVector(spread(scratch,c,rng,Math.PI), c.radius * Math.cbrt(rng()))
  } else if (c.shape !== 'point') {
    const a = rng() * Math.PI * 2, r = c.radius * (c.shape === 'ring' ? 1 : Math.sqrt(rng()))
    p.base.addScaledVector(c.u, r * Math.cos(a)).addScaledVector(c.v, r * Math.sin(a))
  }
  spread(p.velocity,c,rng,c.spread).multiplyScalar(c.speed * (.65 + rng() * .7))
  if (c.turbulence) p.phase = rng()*Math.PI*2
  p.variation = .65 + rng() * .7
}
function capacity(n, max) {
  if (!Number.isInteger(n) || n < 1 || n > max) throw RangeError('VFX budget')
  return n
}

// The host supplies elapsed presentation time and world-space bindings.
// Nothing here advances an actor, camera, contact, projectile or game clock.
export function createVfx(scene, {
  particles = 512, effects = 16, segments = 1024, spheres = 32, instances = 128, light, height, coverage = 32, near = 14, far = 60, halos=0, textures={},
} = {}) {
  capacity(particles, 8192)
  capacity(effects, 128)
  capacity(segments, 16384)
  capacity(spheres, 256)
  capacity(instances, 2048)
  if(!Number.isInteger(halos)||halos<0||halos>512)throw RangeError('VFX halo budget')
  textures=validateVfxTextures(textures)
  if (!Number.isFinite(coverage) || coverage <= 0 || coverage > 1000) throw RangeError('VFX coverage')
  if (!Number.isFinite(far) || !Number.isFinite(near) || near <= 0 || far <= near)
    throw RangeError('VFX LOD')
  const stats = {
    coverage:0, droppedCoverage:0, halos:0, droppedHalos:0,
    instances:0, droppedInstances:0, lostAnchors:0, clamped:0, duplicates:0,
    particles:0, peakParticles:0, effects:0, emitted:0, lodSkipped:0,
    droppedParticles:0, droppedEffects:0, droppedSegments:0, droppedSpheres:0,
    drawCalls:0, segments:0, spheres:0, rngAllocations:0, uploadRanges:0,
  }
  // Dense live prefix, swap-remove on expiry. No vector/slot allocation on update.
  const pool = Array.from({length:particles}, () => ({ base:vec(), velocity:vec(), end:vec() }))
  const slots = Array.from({length:effects}, () => ({
    id:0, point:vec(), layers:Array.from({length:16}, () => ({
      at:vec(), previous:vec(), last:vec(),
    })),
  }))
  const allocations = Object.freeze({
    particleSlots:pool.length, effectSlots:slots.length, layerSlots:effects * 16,
    vectors:particles * 3 + effects * 49 + 2,
  })
  const batches = vfxBatches(scene, segments, spheres, stats, instances, height, coverage,halos,textures)
  const point = vec(), tail = vec()
  let serial = 0, frozen = false, disposed = false
  function lodAt(p, eye) {
    if (!eye) return 1
    const d = p.distanceToSquared(eye)
    return d >= far * far ? 0 : d > near * near ? .5 : 1
  }
  function release(slot) {
    for (let i = 0; i < slot.count; i++) {
      const l = slot.layers[i]
      l.target = l.c = l.base = l.to = l.control = l.rng = null
    }
    slot.graph = slot.event = null
    slot.id = 0
    stats.effects--
  }
  function expire(i) {
    const p = pool[i]
    p.layer.live--
    p.layer = null
    pool[i] = pool[--stats.particles]
    pool[stats.particles] = p
  }
  function play(recipe, {position = origin, follow, sockets, values, event, seed = recipe?.seed} = {}) {
    if (disposed || frozen) return 0
    if (!isVfxRecipe(recipe) || !valid(position) || !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)
      throw RangeError('Invalid VFX playback')
    if (event !== undefined) {
      if (typeof event !== 'string' || !event.length || event.length>96) throw RangeError('VFX event')
      for (const item of slots) if (item.id && item.event===event) { stats.duplicates++; return item.id }
    }
    let slot
    for (const item of slots) if (!item.id) { slot = item; break }
    if (!slot) { stats.droppedEffects++; return 0 }
    slot.point.copy(position)
    const items = recipe.components
    if(recipe.version===2 && !height && items.some(c=>c.surface!==undefined))throw RangeError('Missing VFX surface')
    if(recipe.version===2&&items.some(c=>c.texture!==undefined&&(!halos||!Object.hasOwn(textures,c.texture))))throw RangeError('Missing VFX texture/budget')
    const graph = recipe.version === 2 ? graphState(recipe,sockets,values,stats,seed) : null
    for (const c of items) {
      if (graph && c.socket) continue
      const target = c.socket ? sockets?.[c.socket] : follow ?? slot.point
      if (!(target?.isObject3D && typeof target.getWorldPosition === 'function') && !valid(target))
        throw RangeError('Missing VFX binding ' + (c.socket || 'follow'))
    }
    slot.graph = graph
    slot.event = event
    slot.id = ++serial
    slot.count = items.length
    slot.time = 0
    stats.effects++
    for (let i = 0; i < items.length; i++) {
      const c = items[i], l = slot.layers[i]
      l.owner = slot
      if (graph) prepareLayer(l,c)
      else l.c = c
      l.target = c.socket && !graph ? sockets[c.socket] : follow ?? slot.point
      l.live = l.remainder = l.lod = 0
      l.started = false
      l.valid = sample(l)
      l.last.copy(l.at)
      if (c.emits) {
        l.rng = random((seed + Math.imul(c.seed, 0x9e3779b1)) >>> 0)
        stats.rngAllocations++
      }
    }
    return slot.id
  }
  function emit(l, before, now, dt) {
    const c = l.c
    const burst = l.started ? 0 : c.burst
    l.started = true
    const from = Math.max(0, before), to = Math.min(now, c.duration)
    const rate = c.rate * l.lod
    const accrued = l.remainder + (to - from) * rate
    const count = Math.floor(accrued + 1e-9)
    const first = 1 - l.remainder
    l.remainder = Math.max(0, accrued - count)
    const shots = Math.ceil(burst * l.lod)
    stats.lodSkipped += burst - shots
    if (!l.lod) { l.last.copy(l.at); return }
    for (let j = -shots; j < count; j++) {
      if (stats.particles >= particles || l.live >= c.limit) {
        stats.droppedParticles += count - j
        l.last.copy(l.at)
        return
      }
      const time = j < 0 ? 0 : Math.min(to, from + (first + j) / rate)
      const age = now - time
      if (age >= c.life) continue
      const alpha = j < 0 ? 1 : envelope(c, time)
      initParticle(pool[stats.particles++], l, dt ? 1 - age/dt : 1, age, alpha, point)
      stats.emitted++
    }
  }
  function advance(dt, observer) {
    // Reserve space for every active core before spending the entire pool
    // on high-detail filaments and bursts of the first few actors.
    const density = Math.min(1, Math.max(3, segments / 512) / Math.max(1, stats.effects))
    for (let i = stats.particles - 1; i >= 0; i--) {
      const p = pool[i]
      if ((p.age += dt) + 1e-9 >= p.layer.c.life) expire(i)
    }
    for (const slot of slots) {
      if (!slot.id) continue
      let active = false
      slot.time += dt
      slot.graph?.update(dt)
      for (let i = 0; i < slot.count; i++) {
        const l = slot.layers[i], c = l.c
        const now = slot.time - c.start, before = now - dt
        if (l.live || now < c.duration) active = true
        if (before >= c.duration) {
          if (l.live && l.valid) l.lod = lodAt(l.at, observer)
          continue
        }
        l.previous.copy(l.at)
        const wasValid = l.valid
        l.valid = sample(l,dt)
        l.lod = l.valid ? lodAt(l.at, observer) : 0
        if (slot.graph) {
          l.lod *= density
          l.inverseDistance = l.valid && observer ? 1 / Math.max(.01, l.at.distanceToSquared(observer)) : 0
        }
        if (!wasValid || now < 0 || !l.lod) {
          l.previous.copy(l.at)
          l.last.copy(l.at)
        }
        if (now >= 0 && c.emits) {
          emit(l, before, now, dt)
          if (l.live) active = true
        }
      }
      if (!active) release(slot)
    }
    stats.peakParticles = Math.max(stats.peakParticles, stats.particles)
  }
  function draw() {
    batches.begin()
    if (light) light.intensity=0
    for (const slot of slots) {
      if (!slot.id) continue
      for (let i = 0; i < slot.count; i++) {
        const l = slot.layers[i], c = l.c, t = slot.time - c.start
        if (!l.lod || c.emits || t < 0 || t >= c.duration) continue
        const u = t / c.duration
        if(light && c.power){
          const power=c.power*envelope(c,t)*curve(c.opacityCurve,u)
          if(power>light.intensity){
            light.position.copy(l.at)
            light.color.copy(c.color)
            light.intensity=power
          }
        }
        batches.submit(c,l.at,c.size * curve(c.sizeCurve,u),c.opacity * envelope(c,t) * curve(c.opacityCurve,u),l.lod,undefined,l,t)
      }
    }
    for (let i = 0; i < stats.particles; i++) {
      const p = pool[i], l = p.layer, c = l.c, t = p.age
      if (!l.lod) continue
      point.copy(p.base).addScaledVector(p.velocity,t).addScaledVector(c.acceleration,.5*t*t)
      if (l.owner.graph) {
        const u = t/c.life
        colour(l,u)
        if (c.turbulence) {
          const m = c.turbulence * Math.sin(Math.PI*u)
          point.x += m*Math.sin(p.phase+t*7)
          point.z += m*Math.cos(p.phase+t*5)
        }
        if (c.attraction) point.lerp(l.to ?? l.at,c.attraction*u*u)
      }
      let end
      if (c.type === 'trail') end = p.end
      else if (c.stretch) end = tail.copy(point).addScaledVector(p.velocity,-c.stretch)
        .addScaledVector(c.acceleration,-t*c.stretch)
      const size = c.size * p.variation * curve(c.sizeCurve,t/c.life)
      const fade = c.burst ? envelope(c, t * c.duration / c.life) : 1
      batches.submit(c,point,size,c.opacity * p.opacity * fade * curve(c.opacityCurve,t/c.life),l.lod,end,l,t,p.velocity,p.variation)
    }
    batches.end()
  }
  function reset() {
    if (disposed) return
    while (stats.particles) expire(stats.particles - 1)
    for (const slot of slots) if (slot.id) release(slot)
    for (const key of Object.keys(stats)) stats[key] = 0
    frozen = false
    draw()
  }
  return {
    stats, allocations, play, reset,
    // Optional explicit scene preparation. Preallocate only resource types
    // used by these validated plans (deduplicated by operator/blend), before
    // any gameplay event can trigger Three UUID/geometry allocation. No
    // effects, particles, random simulation draws or clock are advanced.
    prepare(recipes){
      if(disposed||serial!==0||!Array.isArray(recipes)||recipes.length>64||recipes.some(r=>!isVfxRecipe(r)))throw RangeError('VFX prepare before playback')
      const components=recipes.flatMap(r=>r.components)
      for(const c of components){
        if(c.surface!==undefined&&!height)throw RangeError('Missing VFX surface')
        if(c.op==='textureHalo'&&(!halos||!textures[c.texture]))throw RangeError('Missing VFX halo resource')
      }
      return batches.prepare(components)
    },
    inspect(id) {
      const slot = slots.find(s=>s.id && s.id===id)
      return slot ? { time:slot.time, missing:slot.graph?.missing ?? null, paused:frozen } : null
    },
    freeze(value = true) { frozen = !!value },
    update(dt, observer) {
      if (disposed || frozen) return
      if (!Number.isFinite(dt) || dt < 0 || dt > 1 || (observer && !valid(observer)))
        throw RangeError('Invalid VFX sample')
      advance(dt, observer)
      draw()
    },
    stopMany(ids) {
      if (disposed) return 0
      if (!Array.isArray(ids) || ids.length>effects) throw RangeError('VFX stopMany')
      const requested=new Set(ids)
      let count=0
      for(let i=stats.particles-1;i>=0;i--)
        if(requested.has(pool[i].layer.owner.id))expire(i)
      for(const slot of slots) if(slot.id && requested.has(slot.id)){release(slot);count++}
      if(count)draw()
      return count
    },
    stop(id) {
      if (!id || disposed) return false
      for (const slot of slots) if (slot.id === id) {
        for (let i = stats.particles - 1; i >= 0; i--)
          if (pool[i].layer.owner === slot) expire(i)
        release(slot)
        draw()
        return true
      }
      return false
    },
    // Add the same signed translation as the world. External transforms
    // belong to the host, including when presentation is frozen.
    rebase(delta) {
      if (disposed) return
      if (!valid(delta)) throw RangeError('VFX rebase')
      for (const slot of slots) if (slot.id) {
        slot.graph?.rebase(delta)
        slot.point.add(delta)
        for (let i = 0; i < slot.count; i++) {
          const l = slot.layers[i]
          l.at.add(delta)
          l.previous.add(delta)
          l.last.add(delta)
        }
      }
      for (let i = 0; i < stats.particles; i++) {
        pool[i].base.add(delta)
        pool[i].end.add(delta)
      }
      draw()
    },
    dispose() {
      if (disposed) return
      reset()
      disposed = true
      batches.dispose()
    },
  }
}

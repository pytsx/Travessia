import * as T from 'three'
import { specularEnvironment } from './specular-environment.js'
import { monitor } from './diagnostics.js'

const policies = new WeakMap()
const registries = new WeakMap()
const widths = [256, 512, 768], periods = [4, 2, 1]
const standard = Object.freeze({ version: 1, maxCaptures: 1, reuse: 1, specular: false })

// An explicit opt-in to extending (never replacing) the quality cadence.
// The limit counts actual attempts, including a rejected oblique projection.
export function configureReflections(scene, profile) {
  if (!profile || profile.version !== 1 ||
      Object.keys(profile).some(k => !Object.hasOwn(standard, k))) throw RangeError('Reflection budget')
  const policy = { ...standard, ...profile }
  if (!Number.isInteger(policy.maxCaptures) || policy.maxCaptures < 1 || policy.maxCaptures > 8 ||
      !Number.isFinite(policy.reuse) || policy.reuse < 1 || policy.reuse > 3 ||
      typeof policy.specular !== 'boolean') throw RangeError('Reflection budget')
  policies.set(scene, Object.freeze(policy))
  registries.get(scene)?.configure(policy)
}

export function invalidateReflections(scene) {
  registries.get(scene)?.reset()
}

export function reflectionsFor(scene) {
  return registries.get(scene)
}

const clamp = x => Math.max(0, Math.min(1, x))
function fade(x) {
  const t = clamp(x)
  return 1 - t * t * (3 - 2 * t)
}

// Clip the *rest* footprint against the eye and viewport before taking its
// area. A river crossing the near plane must not wrap around or go infinite.
// This is a conservative footprint estimate, not a count of unoccluded pixels.
function footprint() {
  const pool = () => Array.from({ length: 12 }, () => new T.Vector4())
  let a = pool(), b = pool()
  function side(v, i) {
    switch (i) {
      case 0: return v.w - 1e-4
      case 1: return v.w + v.x
      case 2: return v.w - v.x
      case 3: return v.w + v.y
      default: return v.w - v.y
    }
  }
  return (box, plane, vp) => {
    const n = plane.normal
    if (Math.abs(n.y) < 1e-5) return 1
    let count = 4
    for (let i = 0; i < 4; i++) {
      const x = i === 1 || i === 2 ? box.max.x : box.min.x
      const z = i < 2 ? box.min.z : box.max.z
      const y = -(plane.constant + n.x*x + n.z*z) / n.y
      a[i].set(x, y, z, 1).applyMatrix4(vp)
    }
    for (let edge = 0; edge < 5; edge++) {
      let prev = a[count-1], d = side(prev, edge), size = 0
      for (let i = 0; i < count; i++) {
        const v = a[i], next = side(v, edge)
        if ((d >= 0) !== (next >= 0)) b[size++].lerpVectors(prev, v, d/(d-next))
        if (next >= 0) b[size++].copy(v)
        prev = v
        d = next
      }
      if (size < 3) return 0
      const temp = a
      a = b
      b = temp
      count = size
    }
    let area = 0, prev = a[count-1]
    for (let i = 0; i < count; i++) {
      const v = a[i]
      area += (prev.x*v.y - prev.y*v.x) / (prev.w*v.w)
      prev = v
    }
    return clamp(Math.abs(area)/8)
  }
}

function visibleIn(scene, mesh, eye) {
  if (!mesh.material.visible || !mesh.layers.test(eye.layers) || mesh.geometry.drawRange.count === 0) return false
  for (let o = mesh; o; o = o.parent) {
    if (!o.visible) return false
    if (o === scene) return true
  }
  return false
}

// Subpixel lens easing is common after a cinematic. A change of identity,
// off-axis projection, near/far or a larger zoom still requires a new draw.
// Never change the projection paired with already captured texels.
function compatibleProjection(a, b, w, h) {
  if (a.equals(b)) return true
  for (let i=0; i<16; i++) {
    const x = a.elements[i], y = b.elements[i]
    if (x === y) continue
    if (i !== 0 && i !== 5) return false
    if (Math.abs(x-y) * (i === 0 ? w : h) > 2*Math.abs(x)) return false
  }
  return true
}

function createRegistry(scene, createPass) {
  const groups = new Set(), entries = new Set()
  const matrix = new T.Matrix4(), frustum = new T.Frustum(), origin = new T.Vector3()
  const rotation = new T.Quaternion(), offset = new T.Vector3(), box = new T.Box3()
  const coverage = footprint()
  let environment
  let frame = 0, renderer
  function reset() {
    environment?.reset()
    for (const g of groups) g.valid = false
    for (const e of entries) {
      e.previous = e.uniforms.mirrorActive.value = 0
      e.recovering = false
    }
  }
  function attach(e) {
    let group
    for (const g of groups) {
      if (g.clip === e.clip && g.plane.equals(e.plane)) { group = g; break }
    }
    if (!group) {
      const plane = e.plane.clone()
      group = {
        plane, clip:e.clip, pass:createPass(plane, e.clip), refs:0, last:0, wait:0, valid:false,
        origin:new T.Vector3(), rotation:new T.Quaternion(), projection:new T.Matrix4(),
        sun:new T.Vector3(), glow:new T.Color(), horizon:new T.Color(),
      }
      groups.add(group)
    }
    e.previous = 0
    e.published = -1
    e.recovering = false
    group.refs++
    e.group = group
    e.uniforms.mirrorMap.value = group.pass.target.texture
    e.uniforms.mirrorActive.value = 0
  }
  function detach(e) {
    const g = e.group
    e.uniforms.mirrorActive.value = 0
    e.uniforms.mirrorMap.value = null
    if (g.leader === e) g.leader = null
    if (--g.refs === 0) {
      groups.delete(g)
      g.pass.dispose()
    }
  }
  function bindEnvironment(material, enabled) {
    if (enabled === !!material.defines.LOCAL_SPECULAR) return
    if (enabled) {
      environment ??= specularEnvironment(scene)
      Object.assign(material.uniforms, environment.uniforms)
      material.defines.LOCAL_SPECULAR = 1
    } else {
      delete material.defines.LOCAL_SPECULAR
      for (const key of Object.keys(environment.uniforms)) delete material.uniforms[key]
    }
    material.needsUpdate = true
  }
  function configure(policy) {
    for (const e of entries) bindEnvironment(e.material, policy.specular)
    reset()
  }
  function add(mesh, uniforms, plane, clip, bounds) {
    bindEnvironment(mesh.material, !!policies.get(scene)?.specular)
    const stats = {visible:false, coverage:0, distance:0, fresnel:0, age:0, period:0, state:'hidden'}
    const entry = {mesh, uniforms, plane, clip, bounds, stats, material:mesh.material, previous:0, recovering:false}
    entries.add(entry)
    attach(entry)
    mesh.userData.captures = 0
    mesh.userData.reflectionStats = stats
    mesh.userData.excludeReflection = true
    function release() {
      entry.material.removeEventListener('dispose', release)
      entries.delete(entry)
      detach(entry)
      if (!entries.size) {
        renderer?.domElement?.removeEventListener?.('webglcontextrestored', reset)
        registries.delete(scene)
      }
    }
    mesh.material.addEventListener('dispose', release)
  }

  function assess(g, eye, quality, policy, w, h) {
    const {uniforms:u} = g.leader, target = g.pass.target
    const move = g.origin.distanceToSquared(origin), turn = Math.abs(g.rotation.dot(rotation))
    const steady = !g.valid || (move < .01 && turn > .99999)
    const base = periods[quality] + (steady && u.rain.value > .5 ? 1 : 0)
    const travel = !g.valid ? 0 : Math.max(Math.sqrt(move)/.44, Math.sqrt(Math.max(0, 1-turn)/.002))
    // A short walk near a river can move a reflected lamp several texels
    // before the rotation threshold is reached. Use the same representative
    // ray as the Fresnel estimate. Recover native cadence at five texels.
    const focal = .5 * w * Math.abs(eye.projectionMatrix.elements[0])
    const parallax = g.valid ? Math.sqrt(move) * focal / g.depth : 0
    const factor = g.sharp || parallax >= 5 ? 1 : 1 + (policy.reuse-1)*fade((travel-.45)/.55)
    g.period = Math.round(base * factor)
    g.age = frame - g.last
    const elapsed = g.valid ? u.clock.value - g.time : 0
    const changed = !g.valid || g.eye !== eye || !compatibleProjection(g.projection,eye.projectionMatrix,w,h) ||
      w !== target.width || h !== target.height || g.mask !== eye.layers.mask ||
      elapsed < 0 || elapsed > .25 || move >= 4 || turn <= .988
    const weather = !g.valid ? 0 : Math.max(Math.abs(g.rain-u.rain.value), Math.abs(g.light-u.waterLight.value),
      Math.abs(g.night-u.night.value), g.sun.distanceTo(u.starDir.value),
      colorChange(g.glow,u.glow.value),colorChange(g.horizon,u.horizon.value), Math.abs(g.overcast-u.overcast.value))
    const urgent = changed || weather > .065 || travel > 1 || elapsed > .14
    const lifetime = Math.max(8, g.period+4)
    g.weight = changed ? 0 : Math.min(fade((g.age-lifetime+4)/4), fade((elapsed-.14)/.11),
      fade((Math.sqrt(move)-.5)/1.5), fade((1-turn-.002)/.01), fade((weather-.08)/.24))
    g.due = urgent || g.age >= g.period
    g.reason = changed ? 'invalid' : weather > .065 ? 'light' : travel > 1 ? 'motion' :
      elapsed > .14 ? 'time' : g.due ? (parallax >= 5 ? 'parallax' : 'age') : 'cached'
    // Bounded salience + unbounded waiting prevents starvation.
    g.score = g.priority + g.area*.25 + (urgent ? .8 : 0) + Math.min(1, travel)*.25 +
      Math.min(1,g.age/g.period)*.2 + g.wait*.5
  }

  function publish(policy) {
    let fallback
    for (const e of entries) {
      const {uniforms:u,group:g,stats:s,weight} = e
      if (!s.visible || !weight) continue
      if (g.valid && e.published !== g.last) {
        u.mirrorVP.value.copy(g.pass.matrix)
        e.published = g.last
      }
      // If a *previously valid* capture expired while waiting, ease back in.
      // Never show an incompatible target to simulate a cross-fade.
      const confidence = weight*g.weight
      if (!confidence && e.published >= 0) e.recovering = true
      s.confidence = e.recovering ? Math.min(confidence, e.previous+.34) : confidence
      e.previous = u.mirrorActive.value = s.confidence
      if (s.confidence >= 1) e.recovering = false
      if (u.mirrorActive.value < 1 && (!fallback || g.priority>fallback.priority)) fallback = g
      s.reason = g.reason
      s.age = g.age
      s.period = g.period
      s.state = !g.weight ? 'fallback' : g.selected ? (g.leader === e ? 'capture' : 'shared') : g.due ? 'deferred' : 'reuse'
    }
    if (fallback && policy.specular) environment?.update(frame,origin,fallback.plane)
  }

  function record(visible, distant, shared, deferred, captures, pixels, calls, triangles, w, h, policy) {
    if (captures) {
      monitor.event('triângulosReflexo', triangles)
      monitor.event('desenhosReflexo', calls)
    }
    if (monitor.detailed) {
      const decisions = []
      for (const e of entries) {
        if (decisions.length === 16) break
        decisions.push(e.stats)
      }
      monitor.event('reflexos: superfícies', decisions)
      const {colorBytes,depthNominalBytes} = resources()
      monitor.event('reflexos', { visible, distant, shared, deferred, captures, pixels, calls, triangles,
        width:w, height:h, nominalBytes:colorBytes+depthNominalBytes, budget:policy.maxCaptures })
    }
  }

  function plan(gl, eye, quality) {
    if (gl !== renderer) {
      renderer?.domElement?.removeEventListener?.('webglcontextrestored', reset)
      renderer = gl
      gl.domElement.addEventListener?.('webglcontextrestored', reset)
      reset()
    }
    frame++
    const policy = policies.get(scene) ?? standard
    const w = Math.max(1, Math.min(gl.domElement.width, Math.round(widths[quality] * Math.min(1, eye.aspect))))
    const h = Math.max(1, Math.round(w / eye.aspect))
    matrix.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse)
    frustum.setFromProjectionMatrix(matrix)
    origin.setFromMatrixPosition(eye.matrixWorld)
    rotation.setFromRotationMatrix(eye.matrixWorld)
    // A host may edit one formerly shared plane in place.
    for (const e of entries) if (!e.group.plane.equals(e.plane)) { detach(e); attach(e) }
    for (const g of groups) {
      g.visible = 0
      g.priority = 0
      g.selected = false
      g.leader = null
      g.area = 0
      g.sharp = false
      g.depth = Infinity
    }
    let visible = 0, distant = 0
    for (const e of entries) {
      const {mesh, uniforms:u, group:g, stats:s} = e
      // Existing warm-up and streaming hosts can explicitly invalidate the
      // previously published image by clearing this uniform between frames.
      if (e.previous > 0 && u.mirrorActive.value === 0) g.valid = false
      const height = g.plane.distanceToPoint(origin)
      s.visible = false
      s.reason = null
      s.state = 'hidden'
      s.coverage = s.distance = s.fresnel = s.period = s.age = 0
      s.calls = s.triangles = s.pixels = s.confidence = 0
      s.cpuMs = null
      if (height <= Math.max(g.clip,1e-6) || !visibleIn(scene, mesh, eye)) {
        e.previous = u.mirrorActive.value = 0
        continue
      }
      const shift = u.offsetXZ.value
      box.copy(e.bounds && !e.bounds.isEmpty() ? e.bounds : mesh.geometry.boundingBox)
        .translate(offset.set(shift.x, 0, shift.y))
      if (!frustum.intersectsBox(box)) {
        e.previous = u.mirrorActive.value = 0
        continue
      }
      s.visible = true
      visible++
      s.distance = Math.max(height, box.distanceToPoint(origin))
      s.coverage = coverage(box, g.plane, matrix)
      // Use the grazing contribution of a representative ray, not pixel Fresnel.
      const angle = Math.abs(g.plane.normal.dot(offset.setFromMatrixColumn(eye.matrixWorld,2)))
      const depth = Math.max(s.distance, height / Math.max(.05, angle))
      s.fresnel = .135 + .79 * (1 - height / depth) ** 4
      const roughness = clamp(u.roughness.value)
      const pixels = s.coverage*w*h
      const importance = Math.sqrt(s.coverage) * (.5 + s.fresnel) * (1 - .5*roughness) / (1 + s.distance/60)
      // Suppress sub-texel distant patches only. Taper in both area and distance.
      e.weight = 1 - fade((pixels-1)/15) * (1 - fade((s.distance-32)/32))
      if (e.weight === 0) {
        distant++
        s.state = 'distant'
        e.previous = u.mirrorActive.value = 0
        continue
      }
      if (u.ice.value || roughness < .22) g.sharp = true
      g.depth = Math.min(g.depth, depth)
      g.visible++
      g.area = Math.min(1, g.area + s.coverage)
      if (!g.leader || importance > g.priority) {
        g.priority = importance
        g.leader = e
      }
    }
    for (const g of groups) {
      if (!g.leader) { g.wait = 0; continue }
      assess(g, eye, quality, policy, w, h)
    }
    let captures = 0, calls = 0, triangles = 0, pixels = 0
    for (let i=0; i<policy.maxCaptures; i++) {
      let winner
      for (const g of groups)
        if (g.leader && !g.selected && g.due && (!winner || g.score > winner.score)) winner = g
      if (!winner) break
      const g = winner, {target} = g.pass, u = g.leader.uniforms
      g.selected = true
      g.valid = false
      g.weight = 0
      if (target.width !== w || target.height !== h) target.setSize(w,h)
      const info = gl.info?.render
      const beforeCalls = gl.info?.autoReset ? 0 : info?.calls
      const beforeTriangles = gl.info?.autoReset ? 0 : info?.triangles
      // A cleared or failed target must never be sampled as its previous image.
      for (const e of entries) if (e.group === g) e.uniforms.mirrorActive.value = 0
      const detail = monitor.detailed && monitor.active
      const start = detail ? performance.now() : 0
      if (!g.pass.draw(scene, gl, eye, entries)) continue
      const stats = g.leader.stats
      if (detail) stats.cpuMs = performance.now()-start
      stats.pixels = w*h
      if (info) {
        stats.calls = info.calls-beforeCalls
        stats.triangles = info.triangles-beforeTriangles
        calls += stats.calls
        triangles += stats.triangles
      }
      g.last = frame
      g.eye = eye
      g.mask = eye.layers.mask
      g.projection.copy(eye.projectionMatrix)
      g.origin.copy(origin)
      g.rotation.copy(rotation)
      g.sun.copy(u.starDir.value)
      g.glow.copy(u.glow.value)
      g.horizon.copy(u.horizon.value)
      g.overcast = u.overcast.value
      g.rain = u.rain.value
      g.light = u.waterLight.value
      g.night = u.night.value
      g.time = u.clock.value
      g.valid = true
      g.weight = 1
      g.age = 0
      g.leader.mesh.userData.captures++
      captures++
      pixels += w*h
    }
    let shared = 0, deferred = 0
    for (const g of groups) {
      if (!g.leader) continue
      shared += g.visible - 1
      if (g.due && !g.selected) { g.wait++; deferred++ }
      else g.wait = 0
    }
    publish(policy)
    if (monitor.active) record(visible, distant, shared, deferred, captures, pixels, calls, triangles, w, h, policy)
    return captures > 0
  }
  function resources() {
    let count = 0, pixels = 0
    for (const g of groups) if (g.last) {
      count++
      pixels += g.pass.target.width*g.pass.target.height
    }
    return {count, colorBytes:pixels*4, depthNominalBytes:pixels*4}
  }
  return {add,plan,reset,configure,resources}
}

function colorChange(a,b) {
  return Math.max(Math.abs(a.r-b.r), Math.abs(a.g-b.g), Math.abs(a.b-b.b))
}

export function registerReflection(scene, mesh, uniforms, plane, clip, bounds, createPass) {
  let registry = registries.get(scene)
  if (!registry) registries.set(scene, registry = createRegistry(scene, createPass))
  registry.add(mesh, uniforms, plane, clip, bounds)
}

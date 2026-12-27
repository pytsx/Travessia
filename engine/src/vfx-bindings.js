import { Vector3, Quaternion, Color, MathUtils } from 'three'
import { handInteractionAnchor } from './spell-hands.js'

const vec = () => new Vector3()
const valid = (p) => Number.isFinite(p?.x) && Number.isFinite(p?.y) && Number.isFinite(p?.z)
const point = () => ({ p: vec(), q: new Quaternion(), valid: false })
function read(t, r) {
  if (!t || t.available === false) return false
  if (t.isObject3D) {
    t.getWorldPosition(r.p)
    t.getWorldQuaternion(r.q)
  } else if (valid(t)) {
    r.p.copy(t)
    r.q.identity()
  } else return false
  return valid(r.p) && Number.isFinite(r.q.lengthSq())
}

// Resolve the native hand interaction after posing. The host selects a rig,
// profile and cameras. It never computes a midpoint or a view-space correction.
export function vfxHands({ l, r, fromCamera, toCamera, primary = 'r' }) {
  const a = point(),
    b = point(),
    palms = { l: a.p, r: b.p },
    focus = vec(),
    launch = vec(),
    tail = vec(),
    projected = vec(),
    direction = vec()
  const sockets = { l, r, focus, launch, tail, projected }
  return {
    sockets,
    update(state, shot, age = 0, bridge = 0.075, linger = 0.15, length = 2.45) {
      if (!read(l, a) || !read(r, b)) {
        sockets.projected = sockets.focus = sockets.launch = sockets.tail = null
        return false
      }
      sockets.projected = projected
      sockets.focus = focus
      if (!handInteractionAnchor(state, palms, focus)) focus.lerpVectors(a.p, b.p, 0.5)
      projected.copy(primary === 'r' ? b.p : a.p)
      if (fromCamera && toCamera) projected.project(fromCamera).unproject(toCamera)
      if (!shot) {
        sockets.launch = sockets.tail = null
        return true
      }
      const hand = projected
      launch.copy(shot)
      if (age < bridge) launch.lerp(hand, 1 - age / bridge)
      direction.set(shot.vx, shot.vy, shot.vz)
      const span = Math.min(length, Math.max(0.01, age * direction.length()))
      if (age < linger) tail.copy(hand)
      else tail.copy(launch).addScaledVector(direction.normalize(), -span)
      sockets.launch = launch
      sockets.tail = tail
      return valid(launch) && valid(tail)
    },
  }
}

export function graphState(recipe, sockets, values, stats, seed) {
  const points = Object.create(null),
    params = {},
    offset = vec()
  for (const k of recipe.external) points[k] = point()
  for (const a of recipe.anchors) points[a.id] = point()
  const keys = Object.keys(recipe.channels)
  const state = {
    params,
    points,
    seed,
    stats,
    missing: null,

    update(dt) {
      state.missing = null
      for (const k of keys) {
        const d = recipe.channels[k],
          v = values?.[k]
        if (v !== undefined && (!Number.isFinite(v) || v < d.min || v > d.max)) stats.clamped++
        params[k] = Number.isFinite(v) ? MathUtils.clamp(v, d.min, d.max) : d.default
      }
      for (const k of recipe.external) {
        const out = points[k]
        out.valid = read(sockets?.[k], out)
        if (!out.valid) {
          state.missing ??= k
          if (!out.lost) stats.lostAnchors++
          out.lost = true
        } else out.lost = false
      }
      for (const a of recipe.anchors) {
        const r = points[a.id],
          p = points[a.from],
          q = a.to ? points[a.to] : p
        if (!p.valid || !q.valid) {
          r.valid = false
          continue
        }
        const f = a.smooth && r.valid ? 1 - Math.exp(-dt / a.smooth) : 1
        r.q.slerpQuaternions(p.q, q.q, a.mix)
        offset.copy(a.offset)
        if (a.local) offset.applyQuaternion(r.q)
        offset.addScaledVector(p.p, 1 - a.mix).addScaledVector(q.p, a.mix)
        r.p.lerp(offset, f)
        r.valid = true
      }
    },
    rebase(delta) {
      // layer.to/control reference these cached points directly. Rebase
      // both endpoint and derived anchor snapshots exactly once so an
      // immediate redraw (even frozen) cannot span old and new origins.
      // Resolve bounded position roles only on this rare seam operation;
      // no new graph playback/tick allocation, no direction-only axes or
      // normals translated, and no mutation of borrowed host sockets.
      const positions = new Set()
      for (const a of recipe.anchors) {
        positions.add(a.id)
        positions.add(a.from)
        if (a.to) positions.add(a.to)
      }
      for (const c of recipe.components)
        for (const k of [c.socket, c.to, c.control]) if (k) positions.add(k)
      for (const k of positions) points[k].p.add(delta)
    },
  }
  state.update(0)
  return state
}
export function prepareLayer(layer, source) {
  layer.base = source
  layer.c = {
    ...source,
    color: new Color(),
    direction: source.direction.clone(),
    u: source.u?.clone(),
    v: source.v?.clone(),
  }
  layer.tick = -1
}
const limits = {
  size: 100,
  rate: 1200,
  opacity: 1,
  speed: 500,
  radius: 100,
  energy: 4,
  power: 32,
  noise: 10,
  bend: 10,
  width: 10,
  spin: 40,
  frequency: 40,
  arcStart: Math.PI*2,
  arcSpan: Math.PI*2,
  segments:96,
  spikeCount:96,
  spikeHeight:10,
  spikeAlternate:10,
  spikePhase:Math.PI*2,
}
export function sampleGraph(layer, dt, curve) {
  const {
      base: s,
      c,
      at,
      owner: { graph: g, time },
    } = layer,
    points = g.points
  const source = s.socket ? points[s.socket] : null,
    target = s.to ? points[s.to] : null,
    control = s.control ? points[s.control] : null,
    normal = s.normal ? points[s.normal] : null,
    basisU=s.basisU?points[s.basisU]:null,
    basisV=s.basisV?points[s.basisV]:null
  if (
    source?.valid === false ||
    target?.valid === false ||
    control?.valid === false ||
    normal?.valid === false || basisU?.valid===false || basisV?.valid===false
  )
    return false
  if (source) at.copy(source.p)
  else if (layer.target.isObject3D) layer.target.getWorldPosition(at)
  else at.copy(layer.target)
  at.add(s.position)
  if (!valid(at)) return false
  layer.to = target?.p
  layer.control = control?.p
  if (normal) {
    if (normal.p.lengthSq() < 1e-9) return false
    c.direction.copy(normal.p).normalize()
    if (c.u) {
      c.u.set(1, 0, 0)
      if (Math.abs(c.direction.x) > 0.9) c.u.set(0, 1, 0)
      c.u.cross(c.direction).normalize()
      c.v.crossVectors(c.direction, c.u)
    }
  }
  // Explicit bounded axes are directions/scales, not positions. Preserve
  // caller's actual billboard/ellipse basis without rebuilding geometry.
  if(basisU&&basisV){
    const u=basisU.p,v=basisV.p
    const ul=u.lengthSq(),vl=v.lengthSq()
    if(ul<.0025||vl<.0025||ul>4||vl>4||
        ul*vl-u.dot(v)**2<1e-6)return false
    c.u.copy(u);c.v.copy(v)
  }
  const p = g.params
  p.age = MathUtils.clamp((time - s.start) / s.duration, 0, 1)
  p.time = time
  p.distance = target ? at.distanceTo(target.p) : 0
  p.speed = layer.valid && dt ? at.distanceTo(layer.previous) / dt : 0
  for (const b of s.bind) c[b.field] = s[b.field]
  for (const b of s.bind) {
    let x = MathUtils.clamp((p[b.input] - b.lo) / (b.hi - b.lo), 0, 1)
    const enabled = x >= b.when[0] && x <= b.when[1]
    if (b.ease === 'smooth') x = x * x * (3 - 2 * x)
    if (b.ease === 'step') x = x === 1 ? 1 : 0
    const cap = limits[b.field]
    c[b.field] = MathUtils.clamp(c[b.field] * (enabled ? curve(b.curve, x) : 0), -cap, cap)
  }
  if(s.bind.some(b=>b.field==='segments'))c.segments=Math.max(8,Math.round(c.segments))
  if(s.bind.some(b=>b.field==='spikeCount'))c.spikeCount=Math.max(1,Math.round(c.spikeCount))
  colour(layer, p.age)
  return true
}
export function colour(l, u) {
  const { c, base } = l,
    keys = c.gradient
  if(c.linearTint){
    const [r,g,b]=c.linearTint, params=l.owner.graph.params
    c.color.setRGB(params[r],params[g],params[b])
  } else if (keys) {
    const x = MathUtils.clamp(u, 0, 1) * (keys.length - 1),
      i = Math.min(keys.length - 2, Math.floor(x))
    c.color.lerpColors(keys[i], keys[i + 1], x - i)
  } else c.color.copy(base.color)
  return c.color.multiplyScalar(c.energy)
}

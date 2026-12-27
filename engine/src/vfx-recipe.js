import { lowerVfxGraph } from './vfx-graph.js'
import { Color, Vector3 } from 'three'

const up = [0, 1, 0], zero = [0, 0, 0]
const fade = [1, .85, 0], grow = [.3, .78, 1], flat = [1, 1]
const cloud = { blend: 'alpha', shape: 'disc', sizeCurve: grow, opacityCurve: [0, 1, .68, 0] }
function freeze(value) {
  if (value && typeof value === 'object') {
    for (const item of Object.values(value)) freeze(item)
    Object.freeze(value)
  }
  return value
}

// Defaults are also the palette presented by editors. Distances in metres,
// time in seconds, RGB in sRGB. Every emitter uses the same particle pool.
export const vfxCatalog = freeze({
  sphere: { size: .14, color: '#e2fbff', opacity: .95 },
  core: { size: .29, color: '#edffff' },
  halo: { size: .85, opacity: .39, color: '#62bcff' },
  ring: { size: .48, width: .025, segments: 40 },
  wave: { size: 1.3, width: .06, segments: 48, sizeCurve: [.05, .72, 1], opacityCurve: fade },
  beam: { size: .06, length: 1.6, direction: [1, 0, 0] },
  particles: { rate: 35, spread: .4, speed: 1, life: .7, size: .05, opacityCurve: fade },
  trail: { rate: 60, life: .46, size: .11, sizeCurve: [1, .62, 0], opacityCurve: fade },
  sparks: { burst: 22, speed: 2, spread: 1.1, gravity: -4, life: .62, size: .032,
    stretch: .055, color: '#ffc272', opacityCurve: fade },
  smoke: { ...cloud, radius: .24, rate: 24, speed: .49, life: 1.6, size: .5,
    spread: .45, color: '#92989f', opacity: .14 },
  dust: { ...cloud, radius: .34, burst: 30, speed: .56, life: 1.15, size: .32,
    spread: 1.38, color: '#d7bc92', opacity: .22, gravity: -.3 },
  mist: { ...cloud, radius: 1.1, rate: 20, speed: .07, life: 2.2, size: .76,
    color: '#b7ccda', opacity: .075 },
  dissipate: { shape: 'sphere', radius: .12, burst: 24, speed: .78, spread: Math.PI,
    life: .56, size: .055, sizeCurve: fade, opacityCurve: fade },
})

const emitters = new Set(['particles','trail','sparks','dust','smoke','mist','dissipate'])
const common = 'type start duration fadeIn fadeOut position socket direction color size opacity sizeCurve opacityCurve blend'
const emitter = ' shape radius rate burst spread speed life gravity wind limit seed stretch'
const allowed = {
  ring: ' width segments', wave: ' width segments', beam: ' length',
}
function check(ok, key) {
  if (!ok) throw RangeError('Invalid VFX ' + key)
}
function record(obj, keys) {
  check(obj && Object.getPrototypeOf(obj) === Object.prototype, 'object')
  if (keys) for (const key of Object.keys(obj)) check(keys.includes(key), key)
}
function number(v, min, max, key, integer = false) {
  check(Number.isFinite(v) && v >= min && v <= max && (!integer || Number.isInteger(v)), key)
  return v
}
function vector(a, key) {
  check(Array.isArray(a) && a.length === 3, key)
  for (const v of a) number(v, -10000, 10000, key)
  return new Vector3().fromArray(a)
}
function curve(values, key) {
  check(Array.isArray(values) && values.length >= 2 && values.length <= 16, key)
  for (const v of values) number(v, 0, 4, key)
  return values.slice()
}
function name(id) {
  check(typeof id === 'string' && /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(id), 'name')
  return id
}
const uint = v => number(v, 0, 0xffffffff, 'seed', true)
const compiled = new WeakSet()
export const isVfxRecipe = recipe => compiled.has(recipe)

// Compilation is a load/edit operation. Markers are local offsets, not
// callbacks, clocks or commands. The host owns playback and event acceptance.
export function compileVfx(doc, overrides = {}) {
  if (doc?.version === 2) {
    const graph = freeze(lowerVfxGraph(doc,overrides,compileVfx))
    compiled.add(graph)
    return graph
  }
  record(doc, ['version','components','seed','parameters','markers'])
  check(doc.version === 1, 'version')
  check(Array.isArray(doc.components) && doc.components.length > 0 && doc.components.length <= 16, 'components')
  const params = doc.parameters === undefined ? {} : doc.parameters
  record(params)
  check(Object.keys(params).length <= 32, 'parameters')
  record(overrides, Object.keys(params))
  const values = { ...params, ...overrides }
  for (const [key, value] of Object.entries(values)) {
    name(key)
    check(Number.isFinite(value) || (typeof value === 'string' && value.length <= 64), key)
  }
  const markers = doc.markers === undefined ? [] : doc.markers
  check(Array.isArray(markers) && markers.length <= 32, 'markers')
  const offsets = new Map()
  for (const m of markers) {
    record(m, ['id','at'])
    check(!offsets.has(m.id), 'duplicate marker')
    offsets.set(name(m.id), number(m.at, 0, 60, 'marker'))
  }
  let duration = 0
  const components = Array.from(doc.components, (input, i) => {
    record(input)
    const type = input.type
    check(typeof type === 'string' && Object.hasOwn(vfxCatalog, type), 'type')
    const emits = emitters.has(type)
    record(input, (common + (emits ? emitter : allowed[type] || '')).split(' '))
    const c = { position:zero, direction:up, size:.1, color:'#65cfff', opacity:1,
      start:0, duration:1, fadeIn:0, fadeOut:0, opacityCurve:flat, sizeCurve:flat,
      blend:'additive', ...vfxCatalog[type], ...input, emits }
    for (const [key, value] of Object.entries(input)) {
      if (typeof value !== 'string' || !value.startsWith('$')) continue
      const id = value.slice(1)
      check(Object.hasOwn(values, id), 'parameter ' + id)
      c[key] = values[id]
    }
    if (typeof c.start === 'string') c.start = offsets.get(c.start)
    number(c.start, 0, 60, 'start')
    number(c.duration, .001, 60, 'duration')
    number(c.fadeIn, 0, c.duration, 'fadeIn')
    number(c.fadeOut, 0, c.duration, 'fadeOut')
    if (c.socket !== undefined) name(c.socket)
    c.position = vector(c.position, 'position')
    c.direction = vector(c.direction, 'direction').normalize()
    check(c.direction.lengthSq() > .99, 'direction')
    number(c.size, .0001, 100, 'size')
    number(c.opacity, 0, 1, 'opacity')
    c.sizeCurve = curve(c.sizeCurve, 'sizeCurve')
    c.opacityCurve = curve(c.opacityCurve, 'opacityCurve')
    check(typeof c.color === 'string' && /^#[0-9a-f]{6}$/i.test(c.color), 'color')
    c.color = new Color(c.color)
    check(c.blend === 'additive' || c.blend === 'alpha', 'blend')
    if (emits || type === 'wave' || type === 'ring') {
      const ref = Math.abs(c.direction.y) > .9 ? new Vector3(1,0,0) : new Vector3(0,1,0)
      c.u = ref.cross(c.direction).normalize()
      c.v = new Vector3().crossVectors(c.direction, c.u)
    }
    if (emits) {
      c.shape ??= 'point'
      check(['point','disc','sphere','ring'].includes(c.shape), 'shape')
      c.seed = uint(c.seed ?? i)
      c.acceleration = vector(c.wind ?? zero, 'wind')
      c.acceleration.y += number(c.gravity ?? 0, -100, 100, 'gravity')
      delete c.wind
      c.limit = number(c.limit ?? 256, 1, 8192, 'limit', true)
      c.rate = number(c.rate ?? 0, 0, 1200, 'rate')
      c.burst = number(c.burst ?? 0, 0, 1024, 'burst', true)
      c.radius = number(c.radius ?? 0, 0, 100, 'radius')
      c.spread = number(c.spread ?? 0, 0, Math.PI, 'spread')
      c.life = number(c.life ?? 1, .001, 20, 'life')
      c.speed = number(c.speed ?? 0, 0, 500, 'speed')
      c.stretch = number(c.stretch ?? 0, 0, 1, 'stretch')
    } else if (type === 'wave' || type === 'ring') {
      number(c.width, .0001, 10, 'width')
      number(c.segments, 8, 96, 'segments', true)
    } else if (type === 'beam') number(c.length, .001, 500, 'length')
    duration = Math.max(duration, c.start + c.duration + (emits ? c.life : 0))
    return c
  })
  const recipe = freeze({ components, duration, seed: uint(doc.seed ?? 1) })
  compiled.add(recipe)
  return recipe
}

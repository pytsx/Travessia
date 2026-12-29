import { Color, Vector3 } from 'three'

// Lower the extension to the existing v1 palette. No expression language.
// All fan-out, including unused declarations, is checked at edit time.
export const vfxOperators = Object.freeze({
  filament: 'core',
  flow: 'core',
  shard: 'sphere',
  fragments: 'sparks',
  decal: 'core',
  sprite: 'core',
  arc: 'ring',
  radialSpikes: 'ring',
  textureHalo: 'core',
  billow: 'smoke',
})
const inputs = ['age', 'time', 'distance', 'speed']
const fields = [
  'size',
  'opacity',
  'rate',
  'radius',
  'speed',
  'width',
  'power',
  'energy',
  'bend',
  'noise',
  'frequency',
  'spin',
  'arcStart',
  'arcSpan',
  'segments',
  'spikeCount',
  'spikeHeight',
  'spikeAlternate',
  'spikePhase',
]
export const vfxProperties = Object.freeze({
  fields: Object.freeze(fields),
  derived: Object.freeze(inputs),
  operators: vfxOperators,
  layers: 16,
  anchors: 32,
  channels: 16,
  gradientStops: 8,
})
function check(ok, key) {
  if (!ok) throw RangeError('VFX graph: ' + key)
}
function name(v) {
  check(typeof v === 'string' && /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(v) && !(v in Object.prototype), 'id')
  return v
}
function object(o, allowed) {
  check(o && Object.getPrototypeOf(o) === Object.prototype, 'object')
  if (allowed) for (const k of Object.keys(o)) check(allowed.includes(k), k)
  return o
}
function list(a, max, min = 0) {
  check(Array.isArray(a) && a.length <= max && a.length >= min, 'list')
  return a
}
function num(v, min, max) {
  check(Number.isFinite(v) && v >= min && v <= max, 'number ' + min + '..' + max)
  return v
}
function vec(a) {
  list(a, 3, 3)
  for (const x of a) num(x, -500, 500)
  return new Vector3().fromArray(a)
}
function tint(v) {
  check(typeof v === 'string' && /^#[a-f0-9]{6}$/i.test(v), 'color')
  return new Color(v)
}
function entries(o, max) {
  const pairs = Object.entries(object(o))
  check(pairs.length <= max, 'capacity')
  for (const [k] of pairs) name(k)
  return pairs
}

export function lowerVfxGraph(doc, overrides, compile) {
  object(doc, [
    'version',
    'id',
    'seed',
    'parameters',
    'channels',
    'anchors',
    'markers',
    'presets',
    'components',
  ])
  name(doc.id)
  const params = doc.parameters ?? {}
  entries(params, 32)
  object(overrides, Object.keys(params))
  const values = { ...params, ...overrides }
  function value(v) {
    if (typeof v !== 'string' || !v.startsWith('$')) return v
    const k = name(v.slice(1))
    check(Object.hasOwn(values, k), 'parameter ' + k)
    return values[k]
  }
  for (const [k, v] of entries(params, 32)) {
    for (const item of [v, values[k]]) typeof v === 'string' ? tint(item) : num(item, -10000, 10000)
  }
  const channels = {}
  for (const [k, d] of entries(doc.channels ?? {}, 16)) {
    object(d, ['min', 'max', 'default'])
    check(!inputs.includes(k) && num(d.min, -10000, 10000) < num(d.max, -10000, 10000), 'channel ' + k)
    channels[k] = { min: d.min, max: d.max, default: num(d.default, d.min, d.max) }
  }
  const anchors = [],
    seen = new Set()
  for (const a of list(doc.anchors ?? [], 32)) {
    object(a, ['id', 'from', 'to', 'mix', 'offset', 'space', 'smooth'])
    check(!seen.has(name(a.id)), 'duplicate anchor')
    check(a.space === undefined || ['world', 'local'].includes(a.space), 'space')
    anchors.push({
      id: a.id,
      from: name(a.from),
      to: a.to === undefined ? null : name(a.to),
      mix: num(value(a.mix ?? 0.5), 0, 1),
      offset: vec(a.offset ?? [0, 0, 0]),
      local: a.space === 'local',
      smooth: num(a.smooth ?? 0, 0, 2),
    })
    seen.add(a.id)
  }
  const external = new Set(),
    sorted = [],
    active = new Set(),
    done = new Set()
  function visit(k) {
    if (!k || done.has(k)) return
    if (!seen.has(k)) {
      external.add(k)
      return
    }
    check(!active.has(k), 'cycle ' + k)
    active.add(k)
    const a = anchors.find((a) => a.id === k)
    visit(a.from)
    visit(a.to)
    active.delete(k)
    done.add(k)
    sorted.push(a)
  }
  for (const a of anchors) visit(a.id)
  const presets = doc.presets ?? {},
    raw = [],
    ids = new Set()
  const extensions =
    'id to control bind gradient energy power surface frequency spin bend noise taper steps strands turbulence attraction aspect normal basisU basisV arcStart arcSpan spikeCount spikeStride spikeEnd spikeHeight spikeAlternate spikeAmplitude spikeFrequency spikePhase radialOffset tipSize tipColor tipOpacity spikePattern spikeTipWidth allowZeroRadius linearTint texture'.split(
      ' ',
    )
  function expand(nodes, prefix = '', depth = 0) {
    check(depth <= 4, 'depth')
    for (const n of list(nodes, 16, 1)) {
      object(n)
      const id = prefix + name(n.id)
      check(!ids.has(id) && ids.size < 64, 'duplicate or excessive nodes ' + id)
      ids.add(id)
      if (n.children) {
        object(n, ['id', 'children'])
        expand(n.children, id + '/', depth + 1)
      } else {
        let layer = n
        if (n.use !== undefined) {
          object(n, ['id', 'use', 'override'])
          check(Object.hasOwn(presets, name(n.use)), 'preset')
          const replace = object(n.override ?? {})
          check(!['id', 'type', 'use', 'children'].some((k) => Object.hasOwn(replace, k)), 'override')
          layer = { ...presets[n.use], ...replace }
        }
        check(raw.length < 16, 'layers')
        raw.push({ ...layer, id })
      }
    }
  }
  function lower(layer) {
    const op = name(layer.type),
      base = {},
      custom = {}
    for (const [k, v] of Object.entries(layer)) {
      check(k !== '__proto__', 'key')
      ;(extensions.includes(k) ? custom : base)[k] = value(v)
    }
    base.type = vfxOperators[op] ?? op
    if(op==='billow')check(base.blend===undefined||base.blend==='alpha','billow alpha blend')
    if (custom.surface !== undefined) check(['ring','wave','arc','radialSpikes'].includes(op), 'surface operator')
    const halo=op==='textureHalo'
    if(custom.texture!==undefined||halo){check(halo,'halo operator');name(custom.texture)}
    const spike=op==='radialSpikes',arc=op==='arc'||spike
    const spikeFields=['spikeCount','spikeStride','spikeEnd','spikeHeight','spikeAlternate','spikeAmplitude','spikeFrequency','spikePhase','radialOffset','tipSize','tipColor','tipOpacity','spikePattern','spikeTipWidth']
    if(spikeFields.some(k=>custom[k]!==undefined))check(spike,'spike operator')
    if(spike){
      check(Number.isInteger(custom.spikeCount??8)&&Number.isInteger(custom.spikeStride??1),'spike count/stride')
      check(custom.spikeEnd===undefined||typeof custom.spikeEnd==='boolean','spike end')
    }
    if(custom.allowZeroRadius!==undefined)check(arc&&typeof custom.allowZeroRadius==='boolean','zero radius operator')
    if(custom.linearTint!==undefined){
      check(!custom.gradient,'linear tint and gradient are exclusive')
      for(const key of list(custom.linearTint,3,3)){
        name(key);const c=channels[key];check(c&&c.min>=0&&c.max<=8,'linear tint channel')
      }
    }
    if(custom.spikePattern!==undefined){
      const count=custom.spikeCount??8,stride=custom.spikeStride??1
      num(count,1,96);num(stride,1,96)
      const expected=Math.ceil((count+Number(custom.spikeEnd??false))/stride)
      const pattern=list(custom.spikePattern,97,expected)
      check(pattern.length===expected,'spike pattern sample count')
      for(const v of pattern)num(v,0,1)
      check(['spikeAmplitude','spikeAlternate','spikeFrequency','spikePhase'].every(k=>custom[k]===undefined),'sampled spike profile is exclusive')
    }
    const axes=custom.basisU!==undefined||custom.basisV!==undefined
    if(axes)check(arc&&custom.basisU!==undefined&&custom.basisV!==undefined&&custom.normal===undefined,'arc basis')
    if(axes){name(custom.basisU);name(custom.basisV)}
    if(custom.arcStart!==undefined||custom.arcSpan!==undefined)check(arc,'arc operator')
    if (custom.power !== undefined) check(['core', 'halo', 'sphere'].includes(op), 'light operator')
    const link = op === 'filament' || op === 'flow'
    if (base.socket !== undefined) name(base.socket)
    if (link) name(custom.to)
    if (custom.to !== undefined) name(custom.to)
    if (custom.control !== undefined) {
      check(link, 'control')
      name(custom.control)
    }
    if (custom.normal !== undefined) name(custom.normal)
    const bind = list(custom.bind ?? [], 12).map((b) => {
      object(b, ['field', 'input', 'range', 'curve', 'ease', 'when'])
      check(fields.includes(b.field), 'field')
      if(['arcStart','arcSpan'].includes(b.field))check(arc,'arc binding')
      if(b.field.startsWith('spike'))check(spike,'spike binding')
      if(custom.spikePattern!==undefined)check(!['spikeCount','spikeAlternate','spikePhase'].includes(b.field),'sampled spike binding')
      if(b.field==='segments')check(['ring','wave','arc'].includes(op),'segments binding')
      check(inputs.includes(b.input) || Object.hasOwn(channels, name(b.input)), 'input ' + b.input)
      const { min = 0, max = 1 } = channels[b.input] ?? {}
      const [lo, hi] = list(b.range ?? [min, max], 2, 2)
      check(num(lo, -10000, 10000) < num(hi, -10000, 10000), 'range')
      const ease = b.ease ?? 'linear'
      check(['linear', 'smooth', 'step'].includes(ease), 'ease')
      const when = b.when ?? [0, 1]
      list(when, 2, 2)
      check(num(when[0], 0, 1) <= num(when[1], 0, 1), 'condition')
      const curve = list(b.curve, 16, 2).map((k) => num(value(k), 0, 8))
      return { field: b.field, input: b.input, lo, hi, ease, curve, when: [...when] }
    })
    const steps = num(custom.steps ?? 16, 2, 64),
      strands = num(custom.strands ?? 1, 1, 32)
    check(
      Number.isInteger(steps) &&
        Number.isInteger(strands) &&
        (!link || op === 'flow' || steps * strands <= 384),
      'tessellation',
    )
    return {
      base,
      extra: {
        id: layer.id,
        op,
        bind,
        to: custom.to,
        control: custom.control,
        normal: custom.normal,
        ...(halo?{texture:custom.texture}:{}),
        ...(custom.linearTint?{linearTint:[...custom.linearTint]}:{}),
        ...(arc?{allowZeroRadius:custom.allowZeroRadius??false,arcStart:num(custom.arcStart??0,-Math.PI*2,Math.PI*2),arcSpan:num(custom.arcSpan??Math.PI*2,.001,Math.PI*2),basisU:custom.basisU,basisV:custom.basisV}:{}),
        ...(spike?{
          spikeCount:num(custom.spikeCount??8,1,96),spikeStride:num(custom.spikeStride??1,1,96),spikeEnd:custom.spikeEnd??false,
          spikeHeight:num(custom.spikeHeight??.25,0,10),spikeAlternate:num(custom.spikeAlternate??custom.spikeHeight??.25,0,10),
          spikeAmplitude:num(custom.spikeAmplitude??0,0,10),spikeFrequency:num(custom.spikeFrequency??0,0,96),
          spikePhase:num(custom.spikePhase??0,-Math.PI*2,Math.PI*2),radialOffset:num(custom.radialOffset??0,-10,10),
          ...(custom.spikePattern?{spikePattern:[...custom.spikePattern],spikePatternMax:Math.max(...custom.spikePattern)}:{}),
          ...(custom.spikeTipWidth!==undefined?{spikeTipWidth:num(custom.spikeTipWidth,0,10)}:{}),
          tipSize:num(custom.tipSize??0,0,10),tipOpacity:num(custom.tipOpacity??1,0,1),tipColor:tint(custom.tipColor??'#ffffff'),
        }:{}),
        gradient:
          custom.gradient === undefined ? null : list(custom.gradient, 8, 2).map((x) => tint(value(x))),
        power: num(custom.power ?? 0, 0, 32),
        surface: custom.surface === undefined ? undefined : num(custom.surface, -2, 2),
        energy: num(custom.energy ?? 1, 0, 4),
        frequency: num(custom.frequency ?? 1, -40, 40),
        spin: num(custom.spin ?? 0, -40, 40),
        bend: num(custom.bend ?? 0, -10, 10),
        noise: num(custom.noise ?? 0, 0, 10),
        steps,
        strands,
        taper: num(custom.taper ?? 0.15, 0, 2),
        aspect: num(custom.aspect ?? 1, 0.01, 50),
        turbulence: num(custom.turbulence ?? 0, 0, 20),
        attraction: num(custom.attraction ?? 0, -2, 2),
      },
    }
  }
  const header = { version: 1, markers: doc.markers, seed: doc.seed }
  for (const [, p] of entries(presets, 16)) {
    object(p)
    check(!Object.hasOwn(p, 'id'), 'preset id')
    compile({ ...header, components: [lower(p).base] })
  }
  expand(doc.components)
  const layers = raw.map(lower)
  const root = compile({ ...header, components: layers.map((l) => l.base) })
  const components = root.components.map((c, i) => {
    const x = layers[i].extra
    for (const k of [c.socket, x.to, x.control, x.normal, x.basisU, x.basisV]) visit(k)
    for (const b of x.bind) check(Number.isFinite(c[b.field] ?? x[b.field]), 'unsupported field ' + b.field)
    return { ...c, ...x }
  })
  return {
    version: 2,
    id: doc.id,
    seed: root.seed,
    duration: root.duration,
    components,
    channels,
    anchors: sorted,
    external: [...external],
  }
}

import { noise } from './physics.js'
import {finishSteps} from './preparation.js'
import { wade } from './waves.js'
import { terrainMaterialReliefSteps } from './terrain.js'
import {terrainSurfaceDepositSteps} from './terrain-surface-deposit.js'

const mix = (a, b, t) => a + (b - a) * t
// The immutable authored river owns this separability contract. A custom
// or wrapped bank callback has no token, so it is sampled exactly as before.
const riverColumn = Symbol('native river column')
export function cacheRiverBankColumns(bank,limit=257){
  if(typeof bank!=='function'||!Number.isInteger(limit)||limit<1||limit>2049)throw new TypeError('Expected bank and bounded grid columns')
  const create=bank[riverColumn]
  if(!create)return bank
  const columns=new Map()
  return (x,z)=>{
    let sample=columns.get(x)
    if(!sample){
      if(columns.size>=limit)return bank(x,z)
      sample=create(x);columns.set(x,sample)
    }
    return sample(z)
  }
}
function ease(t) {
  t = Math.min(1, Math.max(0, t))
  return t * t * (3 - 2 * t)
}
// C1 rounded absolute: identical outside the authored noise-domain band;
// both value and slope match at the boundary, zero slope at the ridge crest.
// Roundness 0 preserves the legacy recipe bit-for-bit.
export function roundedRidge(value, roundness = 0) {
  const a = Math.abs(value)
  return 1 - (roundness > 0 && a < roundness ? (a*a/roundness+roundness)*.5 : a)
}
// A river with a road, arched crossing and optional upstream grade.
// Distances are metres. The bed, walking surface and camera share one layout.
export function riverValley(spec,generate){return finishSteps(riverValleySteps(spec,function*(...args){return generate(...args)}))}
// Shared layout authority for authored bridge admission and the native valley.
export function riverCrossingCenter({seed,valley:{variant=0,crossingOffset=17}}) {
  return crossingOffset + Math.round(noise(seed ^ Math.imul(variant, 0x9e3779b9))(12, 71) * 5)
}
export function* riverValleySteps(spec, generate) {
  const { seed, valley, size } = spec
  const { variant: i = 0, amplitude, radius: width, frozen = false, grade: slope = 0,
    ridges = 'none', pathEnd = 43, start = 42, end = -43, ridgeRoundness = 0,
    rockRelief=0,earthRelief=0,reliefPatchSize=6,surfaceDeposit } = valley
  const n = noise(seed ^ Math.imul(i, 0x9e3779b9)),
    a = (seed % 65536) * 0.000096 + i * 1.3,
    b = (seed >>> 16) * 0.000096 + i * 2.3
  const crossing = riverCrossingCenter(spec)
  const river = (x) =>
    crossing +
    ease((Math.abs(x) - 3) / 14) *
      (6 * Math.sin(x * 0.113 + a) + 4 * n(x / 17, 7) + 2.2 * Math.cos(x * 0.21 + b))
  const radius = (x) =>
    width +
    ease((Math.abs(x) - 3) / 6) *
      (1.15 * n(x / 8, 22) + 0.54 * n(x / 2.8, 3) + 0.27 * n(x / 0.96, 4))
  const surface = (x) => -0.012 * x
  const bank = (x, z) => Math.abs(z - river(x)) - radius(x)
  Object.defineProperty(bank,riverColumn,{value:x=>{
    const center=river(x),width=radius(x)
    return z=>Math.abs(z-center)-width
  }})
  const path = (z) =>
    ease((Math.abs(z - crossing) - 6) / 14) *
    ease((pathEnd - Math.abs(z)) / 12) *
    4.8 *
    Math.sin(z * 0.134 + b)
  const bridge = (x, z) => Math.abs(x) <= 2.05 && Math.abs(z - crossing) <= 8
  const stair = (x, z) => (Math.abs(z - crossing) < 8 ? Math.max(0, Math.abs(x) - 2.05) : 4)
  const deck = (z) => 0.89 + 0.44 * Math.cos(((z - crossing) * Math.PI) / 16)
  function sample(x, z, reach) {
    const edge = Math.max(Math.abs(x) - size[0]/2, Math.abs(z) - size[1]/2)
    // A streaming host can continue the very same valley beyond its authored
    // bounds. Keep the relief noise in world space, including between rivers.
    const r = reach ? reach.bank : bank(x, z)
    const flank = ease((Math.abs(reach ? reach.lateral : x) - 6) / 34)
    const mountain =
      n(x / 24, z / 24) * 0.52 +
      n(x / 13, z / 13) * 0.26 +
      n(x / 6, z / 6) * 0.12 +
      n(x / 2.8, z / 2.8) * 0.035
    const rawRidge = n(x / 19 + 21, z / 17 - 7)
    let ridge = roundedRidge(rawRidge)
    if (ridgeRoundness > 0 && Math.abs(rawRidge) < ridgeRoundness) {
      // Do not alter the travel corridor, water/shore, bridge or abutments.
      // The native smooth falloffs ease into the original highland recipe.
      const strength = ease((Math.abs(x-path(z))-3)/3)*ease((r-2.5)/5.5)
      ridge = mix(ridge,roundedRidge(rawRidge,ridgeRoundness),strength)
    }
    const detail = 0.13 * n(x / 3, z / 3) + 0.045 * n(x, z)
    const grade = (reach ? reach.rise : crossing - z) * slope
    let y =
      1.45 +
      grade +
      detail +
      mountain * (1.7 + flank * amplitude) +
      flank * (ridge * ridge * amplitude * 0.6 + 2.5)
    const ramp = reach ? 0 : ease((edge + 7) / 21)
    if (ridges === 'rings') y += flank * 2.5 * Math.sin(Math.hypot(x, z) * 0.36 + a)
    if (frozen) y = mix(0.68 + detail * 0.28, y, ease((Math.hypot(x, z + 7) - 16) / 20))
    if (ridges === 'waves') y += flank * 1.5 * Math.sin(0.17 * z + a)
    if (ridges === 'radial') y += flank * 2.2 * Math.cos(Math.atan2(z, x) * 6)
    y += ramp * (8 + amplitude * (0.84 + mountain))
    const plateau = Math.min(1, Math.hypot(x, z - end) / 9, Math.hypot(x, z - start) / 7)
    y = mix(1.45 + grade, y, ease((plateau - 0.46) * 1.85))
    const level = reach ? reach.level : surface(x)
    const bed = level + (frozen ? -0.13 : -0.69) + 0.08 * n(x / 3, z / 2)
    const coast = level + 0.41 + 0.12 * n(x * 0.5, z * 0.5)
    let h = mix(bed, coast, ease((r + 1.4) / 2.35))
    h = mix(h, y, ease((r - 0.65) / 9))
    if (reach) return h
    // Abutments meet the arched deck. Water continues beneath the span.
    const abut =
      ease((Math.abs(z - crossing) - 5.4) / 2.25) *
      (1 - ease((Math.abs(z - crossing) - 8) / 5)) *
      (1 - ease((Math.abs(x) - 2.3) / 4))
    // Limit the exit grade so the capsule can climb beyond the abutment.
    const rampHeight = mix(h,0.89,abut)
    if (!slope || z >= crossing-8) return rampHeight
    const distance = crossing-8-z
    return mix(rampHeight, Math.min(rampHeight,0.89+distance*0.69),
      1-ease((Math.abs(x)-4)/8))
  }
  const geology=noise(seed^0xa51e1d)
  // Stable substrate mask from the *unmodified* grid, plus broad geological
  // outcrops. Feather the effect outside authored routes, crossing, water and
  // entrance/exit neighborhoods. No physical sand layer is implied here.
  function classify(x,z,normalY,out,slopeSafety){
    const distance=Math.abs(x-path(z)),r=bank(x,z)
    const route=ease((distance-4)/4)*ease((Math.abs(x)-4)/4)
    const coast=ease((r-6)/4.5)
    const abutment=ease((Math.max(Math.abs(x)-7,Math.abs(z-crossing)-12))/4)
    const entrance=ease((Math.max(Math.abs(x),Math.abs(z-start))-14.5)/5)
    const exit=ease((Math.max(Math.abs(x),Math.abs(z-end))-8)/5)
    const rim=ease((size[0]/2-Math.abs(x)-3)/6)*ease((size[1]/2-Math.abs(z)-3)/6)
    const strength=route*coast*abutment*entrance*exit*rim
    const trail=1-Math.min(1,Math.max(0,(distance-1.14+.23*Math.sin(x*4.2+z*1.6))*.83))
    const cliff=Math.min(1,Math.max(0,(.977-normalY)*3.5))
    const old=Math.max(cliff,1-Math.min(1,Math.max(0,(r-.5)/2.8)),trail*.76)
    const patch=ease((geology(x/reliefPatchSize,z/reliefPatchSize)-.04)/.48)
    // Broad patches reveal the same substrate that displaces the native mesh.
    // Preserve already steep exposed rock; graphics still supplies its detail.
    out[0]=Math.max(old,patch*strength*slopeSafety);out[1]=strength
  }
  const world = yield* generate(spec, { sample,
    ...(!frozen&&(rockRelief>0||earthRelief>0||surfaceDeposit)?{prepareField:function*(field){
      if(rockRelief>0||earthRelief>0)yield* terrainMaterialReliefSteps(field,{rockRelief,earthRelief,classify,alignment:field.resolution%2===0?2:1})
      if(surfaceDeposit)yield* terrainSurfaceDepositSteps(field,{profile:surfaceDeposit,seed,
        bounds:{x:size[0]/2,z:size[1]/2},bank,path,surface})
    }}:{}) })
  const { height: bed, water: swell } = world
  function depth(x, z) {
    return bank(x, z) < 2 ? Math.max(0, surface(x) - bed(x, z)) : 0
  }
  function height(x, z) {
    if (bridge(x, z)) return deck(z)
    const h = bed(x, z),
      land = frozen && bank(x, z) < 2 ? Math.max(h, surface(x)) : h
    const offset = stair(x, z)
    if (offset < 2.8) {
      // Match the eight 35 cm treads rendered on each side of the bridge.
      const cap = deck(z) - (1.99 * (Math.floor(offset / 0.35) + 0.5)) / 8
      return Math.max(land, cap)
    }
    return land
  }
  const current = world.spec.water.current ?? [0, 0]
  function submerged(body, time, scale = 1) {
    const { x, z } = body
    // Grounded KCC reports the same feet-relative offset either separately
    // (split support) or also in y (non-split). Never add it twice; absent,
    // airborne and legacy observations retain the original relative y.
    const relative=body.y||0,feet=body.grounded===true&&Number.isFinite(body.support)&&body.support>0?Math.max(relative,body.support):relative
    if (frozen || bridge(x, z) || bank(x, z) > 1 || feet > 0.95) return 0
    const depth = surface(x) - height(x, z)
    if (depth <= 0) return 0
    return Math.max(
      0,
      depth + swell.at(x, z, time, scale) * ease((depth - 0.01) / 0.37) - feet,
    )
  }
  function drift(body, time, dt, scale = 1) {
    return wade(submerged(body, time, scale), current, dt)
  }
  function pace(x, z) {
    if (frozen || bridge(x, z) || Math.abs(z - crossing) > 20) return 1
    return 1 - 0.43 * ease(Math.min(depth(x, z), surface(x) - height(x, z)) / 0.57)
  }
  return {
    ...world,
    // Presentation-only analytic extension. Physics and authored terrain still
    // read the immutable sampled bed, including clamped bounds.
    visualSample: (x,z) => sample(x,z),
    valleySample: sample,
    crossing,
    river,
    radius,
    bank,
    bridge,
    deck,
    path,
    bed,
    height,
    depth,
    cameraHeight: (x, z) => Math.max(height(x, z), depth(x, z) > 0 ? surface(x) : -Infinity),
    pace,
    surface,
    frozen,
    swell,
    current,
    submerged,
    drift,
  }
}

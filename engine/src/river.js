import { noise } from './physics.js'
import {finishSteps} from './preparation.js'
import { wade } from './waves.js'

const mix = (a, b, t) => a + (b - a) * t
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
export function* riverValleySteps(spec, generate) {
  const { seed, valley, size } = spec
  const { variant: i = 0, amplitude, radius: width, frozen = false, grade: slope = 0,
    ridges = 'none', crossingOffset = 17, pathEnd = 43, start = 42, end = -43, ridgeRoundness = 0 } = valley
  const n = noise(seed ^ Math.imul(i, 0x9e3779b9)),
    a = (seed % 65536) * 0.000096 + i * 1.3,
    b = (seed >>> 16) * 0.000096 + i * 2.3
  const crossing = crossingOffset + Math.round(n(12, 71) * 5)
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
  const path = (z) =>
    ease((Math.abs(z - crossing) - 6) / 14) *
    ease((pathEnd - Math.abs(z)) / 12) *
    4.8 *
    Math.sin(z * 0.134 + b)
  const bridge = (x, z) => Math.abs(x) <= 2.05 && Math.abs(z - crossing) <= 8
  const stair = (x, z) => (Math.abs(z - crossing) < 8 ? Math.max(0, Math.abs(x) - 2.05) : 4)
  const deck = (z) => 0.89 + 0.44 * Math.cos(((z - crossing) * Math.PI) / 16)
  function sample(x, z) {
    const edge = Math.max(Math.abs(x) - size[0]/2, Math.abs(z) - size[1]/2)
    const r = bank(x, z)
    const flank = ease((Math.abs(x) - 6) / 34)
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
    const grade = (crossing - z) * slope
    let y =
      1.45 +
      grade +
      detail +
      mountain * (1.7 + flank * amplitude) +
      flank * (ridge * ridge * amplitude * 0.6 + 2.5)
    const ramp = ease((edge + 7) / 21)
    if (ridges === 'rings') y += flank * 2.5 * Math.sin(Math.hypot(x, z) * 0.36 + a)
    if (frozen) y = mix(0.68 + detail * 0.28, y, ease((Math.hypot(x, z + 7) - 16) / 20))
    if (ridges === 'waves') y += flank * 1.5 * Math.sin(0.17 * z + a)
    if (ridges === 'radial') y += flank * 2.2 * Math.cos(Math.atan2(z, x) * 6)
    y += ramp * (8 + amplitude * (0.84 + mountain))
    const plateau = Math.min(1, Math.hypot(x, z - end) / 9, Math.hypot(x, z - start) / 7)
    y = mix(1.45 + grade, y, ease((plateau - 0.46) * 1.85))
    const bed = surface(x) + (frozen ? -0.13 : -0.69) + 0.08 * n(x / 3, z / 2)
    const coast = surface(x) + 0.41 + 0.12 * n(x * 0.5, z * 0.5)
    let h = mix(bed, coast, ease((r + 1.4) / 2.35))
    h = mix(h, y, ease((r - 0.65) / 9))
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
  const world = yield* generate(spec, { sample })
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
    if (frozen || bridge(x, z) || bank(x, z) > 1 || body.y > 0.95) return 0
    const depth = surface(x) - height(x, z)
    if (depth <= 0) return 0
    return Math.max(
      0,
      depth + swell.at(x, z, time, scale) * ease((depth - 0.01) / 0.37) - (body.y || 0),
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
    visualSample: sample,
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

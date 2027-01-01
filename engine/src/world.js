import { noise, random } from './physics.js'
import { terrainGridSteps } from './terrain.js'
import {finishSteps} from './preparation.js'
import { waves } from './waves.js'
import { riverValleySteps } from './river.js'
import { climate } from './climate.js'
import { spatialClimate } from './spatial-climate.js'
import {surfaceDepositProfile} from './terrain-surface-deposit.js'
import {regionalClimatologyRecipe,createRegionalClimatology,climatologyHabitat,matchesClimatologyHabitat} from './regional-climatology.js'

export function validateWorld(spec) {
  const validSize = Array.isArray(spec?.size) && spec.size.length === 2 &&
    spec.size.every(n => Number.isFinite(n) && n > 0)
  if (!validSize || !Number.isInteger(spec.seed) || spec.seed < 0 || spec.seed > 0xffffffff ||
      !['terrain', 'scene'].includes(spec.generator) || !spec.biome || typeof spec.biome !== 'string' ||
      !['auto', 'clear', 'rain', 'fog', 'storm'].includes(spec.weather) ||
      !Number.isFinite(spec.hour) || spec.hour < 0 || spec.hour >= 24 ||
      (spec.daySeconds != null && !(Number.isFinite(spec.daySeconds) && spec.daySeconds > 0)))
    throw new RangeError('Invalid world settings')
  if (spec.generator === 'terrain' && (!Number.isInteger(spec.resolution) ||
      spec.resolution < 1 || spec.resolution > 2048)) throw new RangeError('Invalid terrain resolution')
  for (const layer of spec.relief ?? []) {
    if (![layer.amplitude, layer.frequency, layer.x ?? 0, layer.z ?? 0].every(Number.isFinite) ||
        layer.frequency <= 0) throw new RangeError('Invalid relief layer')
  }
  if (spec.margin != null && (!Number.isFinite(spec.margin) || spec.margin < 0)) throw new RangeError('Invalid margin')
  if (spec.valley != null) {
    const { variant = 0, amplitude, radius, grade = 0, ridges = 'none', crossingOffset = 17,
      pathEnd = 43, start = 42, end = -43, frozen = false, ridgeRoundness = 0, rockRelief=0, earthRelief=0, reliefPatchSize=6 } = spec.valley
    if (!spec.water || spec.generator !== 'terrain' || !Number.isInteger(variant) || typeof frozen !== 'boolean' ||
        ![radius, amplitude, grade, crossingOffset, pathEnd, start, end].every(Number.isFinite) ||
        radius <= 0 || amplitude < 0 || !Number.isFinite(ridgeRoundness) || ridgeRoundness < 0 || ridgeRoundness > .25 ||
        ![rockRelief,earthRelief].every(v=>Number.isFinite(v)&&v>=0&&v<=.25)||!Number.isFinite(reliefPatchSize)||reliefPatchSize<3||reliefPatchSize>20||
        !['none', 'rings', 'waves', 'radial'].includes(ridges))
      throw new RangeError('Invalid river valley')
    if(spec.valley.surfaceDeposit!==undefined){if(frozen)throw RangeError('Frozen terrain deposit unsupported');surfaceDepositProfile(spec.valley.surfaceDeposit)}
  }
  if (spec.districts) {
    const { cell, edge, splitChance, laneChance, laneWidth, floorRange } = spec.districts
    if (spec.generator !== 'terrain' || ![cell,edge,splitChance,laneChance,laneWidth].every(Number.isFinite) ||
        cell <= 0 || edge < 0 || laneWidth < 0 || cell <= 2 * (edge + laneWidth) ||
        !spec.size.every(size => Number.isInteger(size / (2 * cell)) && size / cell <= 100) ||
        ![splitChance,laneChance].every(n => n >= 0 && n <= 1) ||
        floorRange?.length !== 4 || !floorRange.every(n => Number.isInteger(n) && n > 0))
      throw new RangeError('Invalid district configuration')
  }
  if (spec.water) {
    const { components, sharpness, level, current } = spec.water
    waves(components, sharpness)
    if ((level != null && !Number.isFinite(level)) || (current != null &&
      (!Array.isArray(current) || current.length !== 2 || !current.every(Number.isFinite))))
      throw new RangeError('Invalid water configuration')
  }
  for (const item of spec.structures ?? []) {
    if (typeof item.asset !== 'string' || ![item.x, item.y ?? 0, item.z, item.yaw ?? 0].every(Number.isFinite) ||
        (item.radius != null && !(Number.isFinite(item.radius) && item.radius > 0)) ||
        (item.scale != null && !(Number.isFinite(item.scale) && item.scale > 0)))
      throw new RangeError('Invalid structure')
  }
  for (const path of spec.paths ?? []) {
    if (!Number.isFinite(path.width) || path.width <= 0 || ![path.from, path.to].every(point =>
      Array.isArray(point) && point.length === 2 && point.every(Number.isFinite))) throw new RangeError('Invalid path')
  }
  if (spec.vegetation && (!Number.isInteger(spec.vegetation.count) || spec.vegetation.count < 0 ||
    spec.vegetation.count > 100000 || !spec.vegetation.asset)) throw new RangeError('Invalid vegetation')
  if(spec.climatology!==undefined)regionalClimatologyRecipe(spec.climatology)
  if(spec.vegetation?.habitat!==undefined){
    if(spec.climatology===undefined)throw new RangeError('Habitat requires climatology')
    climatologyHabitat(spec.vegetation.habitat)
  }
}

export function worldClimate(spec, {spatial} = {}) {
  if(spec.climatology!==undefined){
    const recipe=regionalClimatologyRecipe(spec.climatology)
    if(!spatial||spatial.climatology!==undefined)throw new RangeError('Authored climatology requires one spatial weather field')
    if((spatial.originX??recipe.originX)!==recipe.originX||(spatial.originZ??recipe.originZ)!==recipe.originZ)throw new RangeError('Climatology origin must match world')
    spatial={...spatial,originX:recipe.originX,originZ:recipe.originZ,climatology:recipe}
  }
  const macro=spatial?.frontProfile==='air-mass-v2'
  const clock = climate({...spec,...(macro?{automaticSpanScale:3,automaticSeed:spatial.seed??spec.seed}:{}),...(spatial?.checkpoint?.base?{checkpoint:spatial.checkpoint.base}:{})})
  if (spec.weather !== 'auto'&&clock.state.time===0) clock.set(spec.weather)
  return spatial ? spatialClimate(clock,spatial) : clock
}

function onPath(x, z, { from: [a,b], to: [c,d], width }) {
  const dx = c - a, dz = d - b
  const t = Math.max(0, Math.min(1, ((x-a)*dx + (z-b)*dz) / (dx*dx + dz*dz || 1)))
  return Math.hypot(x-a-t*dx, z-b-t*dz) < width / 2
}

// A scene may supply authored collision heights. It never allocates a terrain grid.
export function generateWorld(spec, options = {}) {return finishSteps(generateWorldSteps(spec,options))}
export function* generateWorldSteps(spec,options={}){
  // Own the admitted recipe across every yield; host callbacks stay in options.
  spec=structuredClone(spec)
  validateWorld(spec)
  return spec.valley ? yield* riverValleySteps(spec,generateFieldSteps) : yield* generateFieldSteps(spec,options)
}

function* generateFieldSteps(spec, { sample, height = () => 0, prepareField }) {
  const { seed, size, resolution, relief = [], paths = [] } = spec
  // Initialized before terrain generation; explicit terrain recipes may also
  // consume the exported sampler before constructing their world spec.
  const climatology=spec.climatology===undefined?null:createRegionalClimatology(spec.climatology).local
  const habitat=spec.vegetation?.habitat===undefined?null:climatologyHabitat(spec.vegetation.habitat),habitatSample={}
  const bounds = { x: size[0] / 2, z: size[1] / 2 }
  const n = noise(seed)
  function layers(x, z) {
    let y = 0
    for (const layer of relief) {
      y += layer.amplitude * n(x * layer.frequency + (layer.x ?? 0), z * layer.frequency + (layer.z ?? 0))
    }
    return y
  }
  const field = spec.generator === 'terrain'
    ? yield* terrainGridSteps(Math.max(bounds.x, bounds.z) + (spec.margin ?? 0), resolution, sample ?? layers)
    : { height }
  if(climatology)field.climatology=climatology
  if(prepareField)yield* prepareField(field)
  if (spec.districts) Object.assign(field, districts({ ...field, seed, bounds }, spec.districts))
  const water = spec.water ? waves(spec.water.components, spec.water.sharpness) : null
  const structures = (spec.structures ?? []).map(o => ({ ...o, y: o.y ?? field.height(o.x, o.z) }))
  const vegetation = []
  const rng = random(seed ^ 0x51ff32)
  for (let i = 0; i < (spec.vegetation?.count ?? 0); i++) {
    if(i>0&&i%256===0)yield
    const x = (rng() - 0.5) * size[0], z = (rng() - 0.5) * size[1]
    const y = field.height(x, z)
    if (field.occupied?.(x,z,1) || paths.some(path => onPath(x,z,path)) || (water && y < (spec.water.level ?? 0)) ||
        structures.some(o => Math.hypot(x-o.x, z-o.z) < (o.radius ?? 1))) continue
    const yaw=rng()*Math.PI*2
    // Preserve RNG sequence so habitat is only a subset of the original
    // candidate positions, never a random re-scatter of accepted plants.
    if(habitat&&!matchesClimatologyHabitat(climatology.sampleAt(x,z,habitatSample),habitat))continue
    vegetation.push({ asset: spec.vegetation.asset, x, y, z, yaw })
  }
  return { ...field, spec, seed, bounds, structures, vegetation, water, paths }
}


// Deterministic subdivisions with per-cell random streams and shared foundations.
function districts(terrain, { cell, edge, splitChance, laneChance, laneWidth, floorRange }) {
  const { seed, bounds } = terrain
  const columns = bounds.x / cell, rows = bounds.z / cell
  const lots = new Map()
  for (let x = -columns; x < columns; x++)
    for (let z = -rows; z < rows; z++) {
      const rng = random(seed ^ Math.imul(x, 73856093) ^ Math.imul(z, 19349663))
      const blocks = []
      const count = rng() < splitChance ? 2 : 3
      const lane = rng() < laneChance ? laneWidth : 0
      const size = (cell - 2 * edge - lane * (count - 1)) / count
      const district = Number(x >= 0) + 2 * Number(z >= 0)
      for (let i = 0; i < count; i++)
        for (let j = 0; j < count; j++) {
          const u = x * cell + edge + (i + 0.5) * size + i * lane,
            v = z * cell + edge + (j + 0.5) * size + j * lane
          const floors = 2 + Math.floor(rng() * floorRange[district])
          const footing = terrain.foundation(u, v, size, size, terrain.height(u, v) + 0.16, 4)
          blocks.push({
            footing,
            floors,
            lane,
            east: i === count - 1,
            west: !i,
            north: !j,
            south: j === count - 1,
          })
        }
      lots.set(x + ',' + z, blocks)
    }
  // Adjacent cuts can lower shared edge vertices. Fit supports after all cuts.
  for (const blocks of lots.values())
    for (const lot of blocks) {
      const { x, z, width, depth, level } = lot.footing
      lot.footing = terrain.foundation(x, z, width, depth, level, 0)
    }
  function occupied(x, z, r) {
    const blocks = lots.get(Math.floor(x / cell) + ',' + Math.floor(z / cell))
    return (
      blocks?.some(
        ({ footing: f }) =>
          Math.abs(f.x - x) < f.width / 2 + r && Math.abs(f.z - z) < f.depth / 2 + r,
      ) ?? false
    )
  }
  return { lots, occupied }
}

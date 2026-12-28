import * as T from 'three'
import { alloy } from './graphics.js'
import catalog from './pbr-presets.json' with { type: 'json' }
import { paint } from './pbr-texture.js'

const base = { metalness: 0, opacity: 1, variation: 0.7, dirt: 0, wear: 0, normal: 1, scale: 1 }
const names = Object.keys(catalog.presets)
export const surfacePresets = Object.freeze(
  Object.fromEntries(names.map((id) => [id, Object.freeze({ ...base, ...catalog.presets[id] })])),
)
const keys = Object.keys(surfacePresets.wood)
const allowed = new Set(['version', 'seed', 'preset', 'blend', 'amount', 'detail', ...keys])
function requireRange(value, lo, hi, key) {
  if (!Number.isFinite(value) || value < lo || value > hi)
    throw RangeError('Parâmetro inválido · ' + key)
  return value
}
const defaults = Object.freeze({
  meters: 3,
  direction: 0,
  macro: 1,
  meso: 1,
  micro: 1,
  contrast: 1,
  cut: 0,
  stains: 0,
  oxidation: 0,
  chips: 0,
  deposits: 0,
})
function detailRecipe(d) {
  if (
    !d ||
    Array.isArray(d) ||
    d.version !== 1 ||
    Object.keys(d).some((k) => k !== 'version' && k !== 'gravel' && !Object.hasOwn(defaults, k))
  )
    throw RangeError('Detalhe v1 inválido')
  const out = { version: 1 }
  for (const [k, v] of Object.entries(defaults)) {
    const value = Object.hasOwn(d, k) ? d[k] : v
    const hi =
      k === 'direction'
        ? 360
        : k === 'meters'
          ? 12
          : ['contrast', 'macro', 'meso', 'micro'].includes(k)
            ? 2
            : 1
    out[k] = requireRange(value, k === 'meters' ? 0.25 : k === 'direction' ? -360 : 0, hi, k)
  }
  // Optional terrain morphology; omit when absent to preserve v1 identities.
  if (Object.hasOwn(d,'gravel')) out.gravel=requireRange(d.gravel,0,1,'gravel')
  return Object.freeze(out)
}

export function surfaceRecipe(input) {
  if (
    !input ||
    input.version !== catalog.version ||
    Array.isArray(input) ||
    Object.keys(input).some((k) => !allowed.has(k))
  )
    throw RangeError('Receita PBR v1 inválida')
  const { version, preset, blend = null, amount = blend === null ? 0 : 0.5, seed = 1 } = input
  if (
    !names.includes(preset) ||
    (blend !== null && !names.includes(blend)) ||
    (blend === null && amount !== 0)
  )
    throw RangeError('Mistura inválida')
  requireRange(amount, 0, 1, 'amount')
  if (!Number.isInteger(seed)) throw RangeError('Seed inválida')
  requireRange(seed, 0, 4294967295, 'seed')
  const out = { version, preset, blend, amount, seed }
  const a = surfacePresets[preset],
    b = surfacePresets[blend ?? preset]
  for (const k of keys) {
    const color = k === 'color' || k === 'accent'
    const value = Object.hasOwn(input, k)
      ? input[k]
      : color
        ? '#' + new T.Color(a[k]).lerp(new T.Color(b[k]), amount).getHexString()
        : a[k] * (1 - amount) + b[k] * amount
    if (color) {
      if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)) throw RangeError('Cor inválida')
      out[k] = value.toLowerCase()
    } else
      out[k] = requireRange(
        value,
        k === 'scale' ? 0.125 : k === 'opacity' ? 0.05 : 0,
        k === 'scale' ? 16 : k === 'normal' ? 2 : 1,
        k,
      )
  }
  if (Object.hasOwn(input, 'detail')) {
    out.detail = detailRecipe(input.detail)
    if(out.detail.gravel>0&&(!['soil','stone'].includes(preset)||(blend!==null&&!['soil','stone'].includes(blend))))
      throw RangeError('Cascalho exige superfície mineral')
  }
  return Object.freeze(out)
}

const resolutions = [128, 256, 512]
function sizeFor(q) {
  if (!Number.isInteger(q) || !resolutions[q]) throw RangeError('Qualidade inválida')
  return resolutions[q]
}
export function surfaceBytes(quality) {
  const n = sizeFor(quality)
  // Three RGBA8 mip chains, including 1x1.
  return (12 * (4 * n * n - 1)) / 3
}
function tile(data, n, scale) {
  const map = new T.DataTexture(data, n, n)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.repeat.set(scale, scale)
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}
function build(recipe, quality) {
  const n = sizeFor(quality)
  const maps = paint(recipe, n).map((bytes) =>
    tile(bytes, n, recipe.scale / (recipe.detail?.meters ?? 1)),
  )
  const [color, normal, orm] = maps
  if (recipe.detail)
    for (const map of maps) {
      map.rotation = (recipe.detail.direction * Math.PI) / 180
      map.anisotropy = 4
    }
  color.colorSpace = T.SRGBColorSpace
  const mat = recipe.metalness > 0 || recipe.opacity < 1 ? alloy(0xffffff) : new T.MeshStandardMaterial()
  mat.setValues({
    map: color,
    normalMap: normal,
    roughnessMap: orm,
    metalnessMap: orm,
    metalness: 1,
    roughness: 1,
    opacity: recipe.opacity,
    transparent: recipe.opacity < 1,
    depthWrite: recipe.opacity === 1,
  })
  mat.normalScale.setScalar(recipe.normal)
  mat.name = 'PBR / ' + recipe.preset
  return {
    material: mat,
    dispose() {
      mat.dispose()
      for (const map of [color, normal, orm]) map.dispose()
    },
  }
}

// Explicit ownership. A caller borrows a shared immutable material until release.
export function surfacePool({ budgetBytes = 16 * 1024 * 1024 } = {}) {
  if (!Number.isSafeInteger(budgetBytes) || budgetBytes < 0) throw RangeError('Orçamento inválido')
  const live = new Map()
  let bytes = 0,
    closed = false
  function drop(key, item) {
    if (!live.delete(key)) return
    bytes -= item.cost
    item.dispose()
  }
  return {
    get stats() {
      return { materials: live.size, textures: 3 * live.size, bytes, budgetBytes }
    },
    acquire(input, quality = 1) {
      if (closed) throw Error('Pool encerrado')
      const recipe = surfaceRecipe(input),
        cost = surfaceBytes(quality)
      const key = quality + JSON.stringify(recipe)
      let item = live.get(key)
      if (!item) {
        if (bytes + cost > budgetBytes) throw RangeError('Orçamento de mapas excedido')
        item = { ...build(recipe, quality), cost, users: 0 }
        live.set(key, item)
        bytes += cost
      }
      item.users++
      let released = false
      return {
        recipe,
        quality,
        material: item.material,
        release() {
          if (released) return
          released = true
          if (--item.users === 0) drop(key, item)
        },
      }
    },
    dispose() {
      closed = true
      for (const [key, item] of live) drop(key, item)
    },
  }
}

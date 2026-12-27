import { clamp } from './physics.js'
import {finishSteps} from './preparation.js'

// Square height grid. Triangles share the diagonal between +X and +Z.
export function terrainGrid(extent, resolution, sample) {return finishSteps(terrainGridSteps(extent,resolution,sample))}
export function* terrainGridSteps(extent,resolution,sample,rows=8) {
  if (!(extent > 0 && Number.isFinite(extent) && Number.isInteger(resolution) && resolution > 0))
    throw new RangeError('Invalid terrain dimensions')
  const step = (2 * extent) / resolution,
    stride = resolution + 1
  const heights = new Float32Array(stride * stride)
  if(!Number.isInteger(rows)||rows<1)throw new RangeError('Invalid terrain row budget')
  for (let j = 0; j < stride; j++) {
    for (let i = 0; i < stride; i++)
      heights[j * stride + i] = sample(i * step - extent, j * step - extent)
    if((j+1)%rows===0)yield
  }

  function height(x, z) {
    const u = clamp((x + extent) / step, 0, resolution)
    const v = clamp((z + extent) / step, 0, resolution)
    const i = Math.min(resolution - 1, Math.floor(u)),
      j = Math.min(resolution - 1, Math.floor(v))
    const f = u - i,
      g = v - j,
      k = j * stride + i
    const a = heights[k],
      b = heights[k + 1],
      c = heights[k + stride],
      d = heights[k + stride + 1]
    return f + g <= 1 ? a + (b - a) * f + (c - a) * g : d + (c - d) * (1 - f) + (b - d) * (1 - g)
  }

  // Cut all vertices of intersecting triangles, including partial edge cells.
  // Leave low ground intact and size a continuous footing down to its lowest point.
  function foundation(x, z, width, depth, level = height(x, z), apron = step) {
    if (
      ![x, z, width, depth, level, apron].every(Number.isFinite) ||
      width <= 0 ||
      depth <= 0 ||
      apron < 0 ||
      Math.abs(x) + width / 2 > extent ||
      Math.abs(z) + depth / 2 > extent
    )
      throw new RangeError('Invalid footprint')
    const lo = (n) => Math.floor((extent + n) / step)
    const hi = (n) => Math.ceil((extent + n) / step)
    const left = lo(x - width / 2),
      right = hi(x + width / 2),
      top = lo(z - depth / 2),
      bottom = hi(z + depth / 2)
    const margin = Math.ceil(apron / step)
    let base = level
    for (let j = Math.max(0, top - margin); j <= Math.min(resolution, bottom + margin); j++)
      for (let i = Math.max(0, left - margin); i <= Math.min(resolution, right + margin); i++) {
        const k = j * stride + i
        const distance =
          Math.hypot(Math.max(0, left - i, i - right), Math.max(0, top - j, j - bottom)) * step
        const t = distance === 0 ? 1 : Math.max(0, 1 - distance / apron)
        if (!distance) base = Math.min(base, heights[k])
        heights[k] -= Math.max(0, heights[k] - level) * t * t * (3 - 2 * t)
      }
    return support(x, z, width, depth, level, base - 0.08)
  }
  return { height, heights, foundation, step, resolution }
}

export function support(x, z, width, depth, level, base) {
  if (!(level > base && width > 0 && depth > 0)) throw new RangeError('Invalid support')
  return { x, z, width, depth, level, y: (level + base) / 2, height: level - base }
}

import * as T from 'three'

// Conservative software Hi-Z. Write only cells fully covered by an opaque
// quad, using the farthest view depth. Empty cells stay at infinity.
const center = new T.Vector3(),
  extent = new T.Vector3()
const proxies = new WeakMap()
export function occluder(root, width, height, x = 0, y = 0, z = 0) {
  if (!(width > 0 && height > 0)) throw new RangeError('occluder extent')
  // A centred XY rectangle inside a closed opaque solid. Store in root
  // coordinates before instancing removes the individual source meshes.
  let list = proxies.get(root)
  if (!list) proxies.set(root, (list = []))
  list.push([
    new T.Vector3(x - width / 2, y - height / 2, z),
    new T.Vector3(x + width / 2, y - height / 2, z),
    new T.Vector3(x + width / 2, y + height / 2, z),
    new T.Vector3(x - width / 2, y + height / 2, z),
  ])
}
export function collectOccluders(root, mesh, matrix) {
  const quads = proxies.get(mesh)
  if (root === mesh || !quads) return
  let list = proxies.get(root)
  if (!list) proxies.set(root, (list = []))
  for (const quad of quads) list.push(quad.map((p) => p.clone().applyMatrix4(matrix)))
}
export class DepthPyramid {
  constructor() {
    this.levels = Array.from({ length: 6 }, (_, i) => new Float32Array((128 >> i) * (64 >> i)))
    this.points = Array.from({ length: 4 }, () => new T.Vector4())
    this.matrix = new T.Matrix4()
    this.edges = new Float64Array(12)
  }
  build(roots, vp, width, height) {
    this.levels[0].fill(Infinity)
    this.written = 0
    this.rejected = 0
    if (!(width > 0 && height > 0)) return false
    for (const root of roots) {
      const quads = proxies.get(root)
      if (!quads || !root.visible || !root.parent) continue
      let parent = root.parent
      while (parent && parent.visible) parent = parent.parent
      if (parent) continue
      this.matrix.multiplyMatrices(vp, root.matrixWorld)
      for (const quad of quads) this.raster(quad, 128 / width, 64 / height)
    }
    if (!this.written) return false
    for (let l = 1; l < this.levels.length; l++) {
      const a = this.levels[l - 1],
        b = this.levels[l],
        stride = 128 >> (l - 1)
      for (let y = 0, k = 0; y < 64 >> l; y++)
        for (let x = 0; x < stride; x += 2) {
          const i = y * 2 * stride + x
          b[k++] = Math.max(a[i], a[i + 1], a[i + stride], a[i + stride + 1])
        }
    }
    return true
  }
  raster(quad, padX, padY) {
    const p = this.points,
      e = this.edges
    let left = 128,
      right = 0,
      top = 64,
      bottom = 0,
      far = 0
    for (let i = 0; i < 4; i++) {
      const v = p[i].copy(quad[i]).applyMatrix4(this.matrix)
      if (v.w <= 0 || v.z <= -v.w || v.z >= v.w) return
      far = Math.max(far, v.w)
      v.x = 64 * (v.x / v.w + 1)
      v.y = 32 * (v.y / v.w + 1)
      left = Math.min(left, v.x)
      right = Math.max(right, v.x)
      top = Math.min(top, v.y)
      bottom = Math.max(bottom, v.y)
    }
    if (right - left < 1 || bottom - top < 1) return
    const sign = Math.sign(
      (p[1].x - p[0].x) * (p[2].y - p[0].y) - (p[1].y - p[0].y) * (p[2].x - p[0].x),
    )
    if (!sign) return
    for (let i = 0; i < 4; i++) {
      const a = p[i],
        b = p[(i + 1) % 4],
        nx = sign * (a.y - b.y),
        ny = sign * (b.x - a.x)
      e[i * 3] = nx
      e[i * 3 + 1] = ny
      e[i * 3 + 2] =
        -nx * a.x -
        ny * a.y +
        Math.min(0, nx) +
        Math.min(0, ny) -
        Math.abs(nx) * padX -
        Math.abs(ny) * padY
    }
    const base = this.levels[0]
    // Restrict rasterization to valid cells; projected quads can extend far off-screen.
    const xEnd = Math.min(128, Math.floor(right))
    const yEnd = Math.min(64, Math.floor(bottom))
    for (let y = Math.max(0, Math.ceil(top)); y < yEnd; y++) {
      outer: for (let x = Math.max(0, Math.ceil(left)); x < xEnd; x++) {
        for (let j = 0; j < 12; j += 3) if (e[j] * x + e[j + 1] * y + e[j + 2] <= 0) continue outer
        const k = y * 128 + x
        base[k] = Math.min(base[k], far)
        this.written++
      }
    }
  }
  hidden(box, matrix) {
    const c = box.getCenter(center)
    const r = box.getSize(extent).multiplyScalar(0.5)
    const m = matrix.elements
    const w = m[3] * c.x + m[7] * c.y + m[11] * c.z + m[15]
    const dw = Math.abs(m[3]) * r.x + Math.abs(m[7]) * r.y + Math.abs(m[11]) * r.z
    const near = w - dw
    if (near <= 0) return false
    const x = m[0] * c.x + m[4] * c.y + m[8] * c.z + m[12]
    const y = m[1] * c.x + m[5] * c.y + m[9] * c.z + m[13]
    const dx = Math.abs(m[0]) * r.x + Math.abs(m[4]) * r.y + Math.abs(m[8]) * r.z
    const dy = Math.abs(m[1]) * r.x + Math.abs(m[5]) * r.y + Math.abs(m[9]) * r.z
    const far = w + dw
    const left = 64 * (1 + (x - dx) / (x < dx ? near : far)),
      right = 64 * (1 + (x + dx) / (x > -dx ? near : far))
    const top = 32 * (1 + (y - dy) / (y < dy ? near : far)),
      bottom = 32 * (1 + (y + dy) / (y > -dy ? near : far))
    if (!(left >= 0 && top >= 0 && right < 128 && bottom < 64)) return false
    const level = Math.min(5, Math.max(0, 31 - Math.clz32(Math.max(right - left, bottom - top))))
    const z = this.levels[level],
      stride = 128 >> level
    for (let j = top >> level; j <= bottom >> level; j++)
      for (let i = left >> level; i <= right >> level; i++)
        if (z[j * stride + i] + 0.002 >= near) return false
    this.rejected++
    return true
  }
}

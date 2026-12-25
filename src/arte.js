import { plants } from './flora.js'
import trail from '../assets/forest_ground_04.webp'
import moss from '../assets/mossy_rock.webp'
import grass from '../assets/rocky_terrain_02.webp'
import { actors } from './corpo.js'
import * as T from 'three'
import armorURI from '../assets/trajes.webp'
import skyURI from '../assets/ceus.webp'
import stoneURI from '../assets/pedra.webp'
import castURI from '../assets/rostos.webp'
export { castURI, skyURI }
export const PI = Math.PI,
  Y = new T.Vector3(0, 1, 0)
export function canvas(size, draw) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  draw(c.getContext('2d'), size)
  const tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}
export async function atlas() {
  const castData = actors(),
    forest = plants()
  const [sky, cast, stone, armor, ...soil] = await Promise.all(
    [skyURI, castURI, stoneURI, armorURI, trail, moss, grass].map(async (src) => {
      const img = new Image()
      img.src = src
      await img.decode()
      return img
    }),
  )
  const cut = (img, cols, rows, count, size) =>
    Array.from({ length: count }, (_, i) =>
      canvas(size, (ctx, n) => {
        const w = img.width / cols,
          h = img.height / rows
        ctx.drawImage(img, (i % cols) * w + 3, Math.floor(i / cols) * h + 3, w - 6, h - 6, 0, 0, n, n)
      }),
    )
  const tiles = cut(stone, 2, 2, 4, 640)
  for (const image of soil) {
    const tile = new T.Texture(image)
    tile.colorSpace = T.SRGBColorSpace
    tile.needsUpdate = true
    tile.anisotropy = 4
    tiles.push(tile)
  }
  for (const tile of tiles) tile.wrapS = tile.wrapT = T.MirroredRepeatWrapping
  return {
    tiles,
    actors: await castData,
    plants: await forest,
    armor: cut(armor, 2, 2, 4, 512),
    cast: cut(cast, 3, 2, 6, 384),
    sky: new T.Texture(
      sky,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      T.SRGBColorSpace,
    ),
    light: canvas(128, (ctx, n) => {
      const r = n / 2,
        g = ctx.createRadialGradient(r, r, 0, r, r, r)
      for (const [a, v] of [
        [0, 1],
        [0.09, 0.8],
        [0.25, 0.35],
        [0.52, 0.11],
        [1, 0],
      ])
        g.addColorStop(a, 'rgba(255,255,255,' + v + ')')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, n, n)
    }),
  }
}
export function group(parent, x = 0, y = 0, z = 0) {
  const g = new T.Group()
  g.position.set(x, y, z)
  parent.add(g)
  return g
}
export class Art {
  constructor(tex) {
    this.tex = tex
    this.tex.sky.needsUpdate = true
    this.g = {
      ball: new T.SphereGeometry(1, 14, 10),
      small: new T.SphereGeometry(1, 7, 5),
      rock: new T.DodecahedronGeometry(1, 0),
      diamond: new T.OctahedronGeometry(1),
      box: new T.BoxGeometry(1, 1, 1),
      rod: new T.CylinderGeometry(1, 1, 1, 12),
      limb: new T.CylinderGeometry(0.68, 1, 1, 9),
      spike: new T.ConeGeometry(1, 1, 9),
      ring: new T.TorusGeometry(1, 0.026, 6, 48),
      band: new T.TorusGeometry(1, 0.085, 6, 20),
    }
    this.mats = new Map()
  }
  mat(id) {
    if (typeof id === 'object') return id
    if (this.mats.has(id)) return this.mats.get(id)
    const emissive = id[0] === '!',
      metal = id[0] === '@'
    const m = emissive
      ? new T.MeshBasicMaterial({ color: id.slice(1) })
      : new T.MeshPhongMaterial({
          color: metal ? id.slice(1) : id,
          shininess: metal ? 62 : 7,
          specular: metal ? 0xbca987 : 0x14121a,
        })
    if (!emissive) {
      const [cloth, leather, steel, brass] = this.tex.armor
      if (metal) {
        m.map = ['@#e3aa53', '@#ba8951', '@#8c603f'].includes(id) ? brass : steel
        m.color.multiplyScalar(m.map === brass ? 1.21 : 1.09)
        m.bumpMap = m.map
        m.bumpScale = 0.012
        m.specular.set(0x81745e)
      } else if (['#38251f', '#181b25', '#61221c', '#392321'].includes(id)) {
        m.map = leather
        m.color.multiplyScalar(3.4)
      } else if (['#243e56', '#f0debe', '#482c26', '#741929', '#f0e7d4', '#371825'].includes(id)) {
        m.map = cloth
        m.color.multiplyScalar(2.38)
      } else {
        m.map = this.tex.tiles[1]
        m.color.multiplyScalar(2.55)
      }
    }
    this.mats.set(id, m)
    return m
  }
  mesh(p, type, color, x, y, z, sx = 1, sy = sx, sz = sx) {
    const m = new T.Mesh(typeof type === 'string' ? this.g[type] : type, this.mat(color))
    m.position.set(x, y, z)
    m.scale.set(sx, sy, sz)
    p.add(m)
    m.receiveShadow = m.castShadow = !m.material.isMeshBasicMaterial
    return m
  }
  beam(p, a, b, r, col, type = 'limb') {
    const v = new T.Vector3(...a),
      d = new T.Vector3(...b).sub(v)
    v.addScaledVector(d, 0.5)
    const o = this.mesh(p, type, col, v.x, v.y, v.z, r, d.length(), r)
    o.quaternion.setFromUnitVectors(Y, d.normalize())
    return o
  }
  glow(p, color, x, y, z, size, opacity = 0.7) {
    const m = new T.SpriteMaterial({
      map: this.tex.light,
      color,
      blending: T.AdditiveBlending,
      depthWrite: false,
      opacity,
      transparent: true,
    })
    const o = new T.Sprite(m)
    p.add(o)
    o.position.set(x, y, z)
    o.scale.set(size, size, 1)
    return o
  }
  panel(p, points, c) {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(points.flat(), 3))
    const half = Math.max(...points.map((p) => Math.abs(p[0]))) || 1
    const length = Math.max(...points.map((p) => Math.abs(p[1]))) || 1
    geo.setAttribute(
      'uv',
      new T.Float32BufferAttribute(
        points.flatMap(([x, y]) => [0.5 + (0.49 * x) / half, Math.abs(y) / length]),
        2,
      ),
    )
    const ids = []
    for (let k = 2; k < points.length; k++) ids.push(0, k - 1, k)
    geo.setIndex(ids)
    geo.computeVertexNormals()
    const m = this.mat(c)
    m.side = T.DoubleSide
    return this.mesh(p, geo, m, 0, 0, 0)
  }
  dynamic(root, trees) {
    // The joint hierarchy drives matrices. The renderer submits repeated parts in batches.
    const buckets = new Map()
    for (const tree of trees)
      tree.traverse((o) => {
        if (!o.isMesh || o.isSkinnedMesh || o.material.transparent || !o.visible) return
        const key = o.material.id + '-' + o.geometry.id
        if (!buckets.has(key)) buckets.set(key, [])
        buckets.get(key).push(o)
      })
    const updates = []
    for (const group of buckets.values()) {
      if (group.length < 3) continue
      const f = group[0],
        draw = new T.InstancedMesh(f.geometry, f.material, group.length)
      draw.instanceMatrix.setUsage(T.DynamicDrawUsage)
      draw.castShadow = f.castShadow
      draw.receiveShadow = f.receiveShadow
      draw.frustumCulled = false
      for (const item of group) item.visible = false
      root.add(draw)
      updates.push(() => {
        let j = 0
        for (const item of group) {
          let p = item.parent
          while (p && p.visible) p = p.parent
          if (!p) draw.setMatrixAt(j++, item.matrixWorld)
        }
        draw.count = j
        draw.instanceMatrix.needsUpdate = true
      })
    }
    return () => {
      for (const t of trees) t.updateMatrixWorld(true)
      for (const fn of updates) fn()
    }
  }
  instance(root) {
    // Collapse static columns, trees and stonework into draws per geometry and finish.
    root.updateMatrixWorld()
    const buckets = new Map()
    root.traverse((o) => {
      if (!o.isMesh || o.isSkinnedMesh || o.material.transparent) return
      const id = o.geometry.id + '-' + o.material.id
      if (!buckets.has(id)) buckets.set(id, [])
      buckets.get(id).push(o)
    })
    for (const list of buckets.values()) {
      if (list.length < 2) continue
      const first = list[0],
        batch = new T.InstancedMesh(first.geometry, first.material, list.length)
      batch.castShadow = first.castShadow
      batch.receiveShadow = first.receiveShadow
      list.forEach((o, i) => {
        batch.setMatrixAt(i, o.matrixWorld)
        o.removeFromParent()
      })
      root.add(batch)
    }
  }
}
export function dispose(root, shared) {
  const free = new Set()
  root.traverse((o) => {
    if (o.isInstancedMesh) free.add(o)
    if (o.isSkinnedMesh) free.add(o.skeleton)
    if (o.geometry && !o.isSprite) free.add(o.geometry)
    if (o.material) free.add(o.material)
    if (o.material?.map && !shared.has(o.material.map)) free.add(o.material.map)
    if (o.shadow) free.add(o.shadow)
  })
  for (const r of free) r.dispose()
}

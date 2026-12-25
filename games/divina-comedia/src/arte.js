import { alloy } from '@travessia/engine/graphics'
import { waveTexture, volume, canvas, group, dynamic, instance } from '@travessia/engine/graphics'
export { canvas, group, dispose } from '@travessia/engine/graphics'
import { plants } from './flora.js'
import trail from '../assets/forest_ground_04.webp'
import moss from '../assets/mossy_rock.webp'
import grass from '../assets/rocky_terrain_02.webp'
import { actors } from './corpo.js'
import * as T from '@travessia/engine/three'
import armorURI from '../assets/trajes.webp'
import skyURI from '../assets/ceus.webp'
import stoneURI from '../assets/pedra.webp'
import { castURI, portraitTextures } from '@travessia/engine/humans'
export { castURI, skyURI }
export const PI = Math.PI,
  Y = new T.Vector3(0, 1, 0)
export async function atlas() {
  const castData = actors(),
    forest = plants()
  const faces = portraitTextures()
  const [stone, armor, ...soil] = await Promise.all(
    [stoneURI, armorURI, trail, moss, grass].map(async (src) => {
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
        ctx.drawImage(
          img,
          (i % cols) * w + 3,
          Math.floor(i / cols) * h + 3,
          w - 6,
          h - 6,
          0,
          0,
          n,
          n,
        )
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
    cast: await faces,
    sky: volume(),
    water: waveTexture(),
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
export class Art {
  constructor(tex) {
    this.tex = tex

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
      : metal
        ? alloy(id.slice(1))
        : new T.MeshPhongMaterial({
            color: id,
            shininess: 7,
            specular: 0x14121a,
          })
    if (!emissive) {
      const [cloth, leather, steel, brass] = this.tex.armor
      if (metal) {
        m.map = ['@#e3aa53', '@#ba8951', '@#8c603f'].includes(id) ? brass : steel
        m.color.multiplyScalar(m.map === brass ? 1.21 : 1.09)
        m.bumpMap = m.map
        m.bumpScale = 0.012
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
  dynamic(...args) {
    return dynamic(...args)
  }
  instance(root) {
    instance(root)
  }
}

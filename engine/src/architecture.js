import {
  BoxGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  mergeGeometries,
} from './three.js'
import { random } from './physics.js'
import { components, kinds, deckHeight } from './architecture-parts.js'
export { architectureCutaway, isBuilding } from './architecture-cutaway.js'

export const constructionKinds = kinds
export const constructionLimits = Object.freeze({ elements: 64, colliders: 120, triangles: 2400 })
export const finishes = Object.freeze({
  wall: '#f2dfbd',
  stone: '#bcab91',
  frame: '#285853',
  metal: '#374b50',
  wood: '#ae623a',
  tile: '#b74c32',
  glass: '#70bfc6',
})
const directions = {
  left: [-1, 0, 0],
  right: [1, 0, 0],
  bottom: [0, -1, 0],
  top: [0, 1, 0],
  back: [0, 0, -1],
  front: [0, 0, 1],
}
const eps = 1e-7
const check = (ok, message) => {
  if (!ok) throw new RangeError(message)
}
const number = (v, min, max) => Number.isFinite(v) && v >= min && v <= max
const integer = (v, min, max) => Number.isInteger(v) && number(v, min, max)
const record = (o) => o && Object.getPrototypeOf(o) === Object.prototype
function fields(o, allowed) {
  check(record(o) && Object.keys(o).every((k) => allowed.includes(k)), 'Campos inválidos')
}
function triple(v, min, max) {
  check(
    Array.isArray(v) && v.length === 3 && [0, 1, 2].every((i) => number(v[i], min, max)),
    'Vetor ou medida inválida',
  )
  return v
}
const add = (a, b) => a.map((v, i) => v + b[i])
const sub = (a, b) => a.map((v, i) => v - b[i])
const turn = ([x, y, z], q) =>
  [
    [x, y, z],
    [z, y, -x],
    [-x, y, -z],
    [-z, y, x],
  ][q]
function locate(e, prior, deck) {
  const q = e.turn ?? 0
  check(
    integer(q, 0, 3) && Object.hasOwn(e, 'at') !== Object.hasOwn(e, 'join'),
    'Use at ou join e uma rotação de 0 a 3',
  )
  const ports = {}
  for (const [name, n] of Object.entries(directions)) {
    ports[name] = {
      normal: turn(n, q),
      point: turn(
        n.map((v, i) => ((v + Number(i === 1)) * e.size[i]) / 2),
        q,
      ),
    }
  }
  if (deck !== null) {
    const low = e.kind === 'ramp' || e.kind === 'stairs' ? 0 : deck
    ports.start = { normal: ports.left.normal.slice(), point: turn([-e.size[0] / 2, low, 0], q) }
    ports.end = { normal: ports.right.normal.slice(), point: turn([e.size[0] / 2, deck, 0], q) }
  }
  let at
  if ('join' in e) {
    const j = e.join
    fields(j, ['to', 'face', 'via', 'offset'])
    const parent = prior.get(j.to)
    check(
      parent &&
        typeof j.face === 'string' &&
        typeof j.via === 'string' &&
        Object.hasOwn(parent.ports, j.face) &&
        Object.hasOwn(ports, j.via),
      'Encaixe desconhecido ou fora de ordem',
    )
    const dest = parent.ports[j.face],
      src = ports[j.via]
    const offset = turn(triple(j.offset === undefined ? [0, 0, 0] : j.offset, -64, 64), parent.turn)
    check(
      add(dest.normal, src.normal).every((v) => v === 0) &&
        offset[dest.normal.findIndex(Boolean)] === 0,
      'Faces incompatíveis ou afastadas',
    )
    at = sub(add(dest.point, offset), src.point)
  } else at = triple(e.at, -512, 512).slice()
  triple(at, -512, 512)
  for (const port of Object.values(ports)) port.point = add(port.point, at)
  return { at, turn: q, ports }
}
function boxBounds(c) {
  return { min: [c.x - c.halfX, c.bottom, c.z - c.halfZ], max: [c.x + c.halfX, c.top, c.z + c.halfZ] }
}
const spans = (a, b) => a.min.map((v, i) => Math.min(a.max[i], b.max[i]) - Math.max(v, b.min[i]))
function touches(a, b, port) {
  const i = port.normal.findIndex(Boolean),
    sign = port.normal[i]
  const face = (box, s) => (s > 0 ? box.max[i] : box.min[i])
  return (
    Math.abs(face(a, sign) - port.point[i]) < eps &&
    Math.abs(face(b, -sign) - port.point[i]) < eps &&
    spans(a, b).every((v, k) => k === i || v > eps)
  )
}
// Pure, bounded compilation. No scene objects, WASM or GPU allocations.
export function planArchitecture(doc, { firstId = 1, limits = {} } = {}) {
  fields(doc, ['version', 'seed', 'palette', 'elements'])
  check(doc.version === 1 && integer(doc.seed, 0, 4294967295), 'Versão ou seed inválida')
  fields(limits, Object.keys(constructionLimits))
  const budget = { ...constructionLimits, ...limits }
  for (const [key, max] of Object.entries(constructionLimits))
    check(integer(budget[key], 1, max), 'Orçamento inválido')
  check(integer(firstId, 1, Number.MAX_SAFE_INTEGER - budget.colliders), 'ID inicial inválido')
  check(
    Array.isArray(doc.elements) && doc.elements.length && doc.elements.length <= budget.elements,
    'Orçamento de elementos',
  )
  if (doc.palette !== undefined) {
    fields(doc.palette, Object.keys(finishes))
    for (const color of Object.values(doc.palette))
      check(typeof color === 'string' && /^#[a-f0-9]{6}$/i.test(color), 'Cor inválida')
  }
  const palette = { ...finishes, ...doc.palette },
    rng = random(doc.seed),
    sampleJoint = random(doc.seed ^ 0x6e3249ac)
  const prior = new Map(),
    colliders = [],
    bounds = [],
    parts = [],
    elements = []
  let volume = 0,
    triangles = 0,
    maxError = 0
  for (const e of doc.elements) {
    check(record(e) && typeof e.kind === 'string' && Object.hasOwn(kinds, e.kind), 'Elemento inválido')
    fields(e, ['id', 'kind', 'size', 'turn', 'at', 'join', 'bind', ...kinds[e.kind]])
    check(
      typeof e.id === 'string' && /^[a-z][a-z0-9-]{0,31}$/.test(e.id) && !prior.has(e.id),
      'ID inválido ou repetido',
    )
    for (const key of ['open', 'rails', 'trim'])
      if (key in e) check(typeof e[key] === 'boolean', 'Opção inválida')
    if ('turn' in e) check(integer(e.turn, 0, 3), 'Rotação inválida')
    if ('bind' in e) {
      fields(e.bind, Object.keys(finishes))
      for (const slot of Object.values(e.bind))
        check(typeof slot === 'string' && Object.hasOwn(finishes, slot), 'Material inválido')
    }
    const size = triple(e.size, 0.04, 32).slice()
    const deck = deckHeight(e)
    const { at, turn: q, ports } = locate(e, prior, deck)
    const item = {
      id: e.id,
      kind: e.kind,
      at,
      turn: q,
      size,
      ports,
      volume: 0,
      first: parts.length,
      count: 0,
    }
    let contact = !e.join
    const slotFor = (s) => e.bind?.[s] ?? s
    components(
      e,
      (p) => {
        const { x, y, z, width: w, height: h, depth: d, topDelta: t, bottomDelta: b, cap } = p
        check(
          Math.min(w, d, h, h + t - b) >= 0.001 && Math.min(h, h + t - b) >= 0.01,
          'Detalhe abaixo da resolução',
        )
        triangles += cap ? 24 : 12
        check(
          triangles <= budget.triangles && colliders.length < budget.colliders,
          'Orçamento de triângulos ou colisores excedido',
        )
        const [cx, cy, cz] = add(at, turn([x + w / 2 - size[0] / 2, y, z + d / 2 - size[2] / 2], q))
        const bottom = cy + b / 2,
          top = cy + h + t / 2
        const c = {
          id: firstId + parts.length,
          element: e.id,
          shape: 'box',
          x: cx,
          y: bottom,
          z: cz,
          bottom,
          top,
          height: top - bottom,
          halfX: (q % 2 ? d : w) / 2,
          halfZ: (q % 2 ? w : d) / 2,
        }
        // Conservative visual envelope as well as the midpoint physics proxy.
        const box = boxBounds(c)
        box.min[1] -= Math.abs(b) / 2
        box.max[1] += Math.abs(t) / 2
        for (let i = 0; i < bounds.length; i++) {
          check(
            !spans(box, bounds[i]).every((v) => v > eps),
            'Sobreposição entre ' + colliders[i].element + ' e ' + e.id,
          )
          if (!contact && colliders[i].element === e.join.to) {
            const port = ports[e.join.via]
            contact = touches(boxBounds(c), boxBounds(colliders[i]), port)
          }
        }
        const amount = w * d * c.height
        const error = Math.max(Math.abs(b), Math.abs(t)) / 2
        maxError = Math.max(maxError, error)
        item.volume += amount
        item.count++
        volume += amount
        parts.push({
          ...p,
          slot: slotFor(p.slot),
          cap: cap ? { ...cap, slot: slotFor(cap.slot) } : null,
          at: [cx, cy, cz],
          turn: q,
          tone: 0.88 + rng() * 0.21,
          error,
        })
        colliders.push(c)
        bounds.push(box)
      },
      sampleJoint,
      deck,
    )
    check(contact, 'Encaixe sem contato em ' + e.id)
    prior.set(e.id, item)
    elements.push(item)
  }
  return {
    version: 1,
    seed: doc.seed,
    palette,
    elements,
    parts,
    colliders,
    volume,
    maxError,
    triangles,
  }
}

function prism(p, cap) {
  const { width: w, depth: d, height: h, topDelta: t, bottomDelta: b } = p
  const g = new BoxGeometry(w, 1, d)
  const { position, uv, normal } = g.attributes
  const colors = []
  for (let i = 0; i < position.count; i++) {
    const u = position.getX(i) > 0 ? 1 : 0,
      high = position.getY(i) > 0
    const top = h + t * u
    const seam = top - (p.cap?.thickness ?? 0)
    const low = cap ? seam : b * u
    const y = high ? (cap ? top : seam) : low
    position.setY(i, y)
    // Preserve metric UV scale for host-provided tileable textures.
    uv.setXY(i, uv.getX(i) * (normal.getX(i) ? d : w), normal.getY(i) ? uv.getY(i) * d : y)
    colors.push(p.tone, p.tone, p.tone)
  }
  g.setAttribute('color', new Float32BufferAttribute(colors, 3))
  g.computeVertexNormals()
  g.rotateY((p.turn * Math.PI) / 2)
  g.translate(...p.at)
  return g
}
// Batch static geometry by slot. Only fallback materials belong to this instance.
export function buildArchitecture(doc, { materials = {}, cutaway, section, ...options } = {}) {
  const plan = planArchitecture(doc, options)
  fields(materials, Object.keys(finishes))
  for (const mat of Object.values(materials)) check(mat?.isMaterial, 'Material Three inválido')
  const root = new Group(),
    owned = new Set(),
    batches = new Map()
  let disposed = false, untrack
  function dispose() {
    if (disposed) return
    disposed = true
    untrack?.()
    root.removeFromParent()
    root.clear()
    for (const resource of owned) resource.dispose()
    owned.clear()
  }
  try {
    // A roof and a wall can share timber, glass or stone. Only opt-in
    // instances need independently drawable elements within a finish.
    const sections = []
    for (const element of plan.elements) {
      const meshes = []
      if (cutaway) sections.push({ element, meshes })
      for (let i = element.first; i < element.first + element.count; i++) {
        const p = plan.parts[i]
        for (const layer of p.cap ? [p, p.cap] : [p]) {
          const slot = layer.slot
          const key = cutaway ? element.id + '/' + slot : slot
          if (!batches.has(key)) batches.set(key, { slot, meshes, element, list: [] })
          batches.get(key).list.push(prism(p, layer === p.cap))
        }
      }
    }
    for (const { slot, list, meshes, element } of batches.values()) {
      const g = mergeGeometries(list)
      owned.add(g)
      let m = materials[slot]
      if (!m) {
        const glass = slot === 'glass'
        m = new MeshStandardMaterial({
          color: new Color(plan.palette[slot]),
          vertexColors: true,
          roughness: glass ? 0.19 : 0.76,
          metalness: slot === 'metal' ? 0.42 : 0,
          transparent: glass,
          opacity: glass ? 0.68 : 1,
          depthWrite: !glass,
        })
        owned.add(m)
      }
      const mesh = new Mesh(g, m)
      if (cutaway) mesh.userData.architectureKind = element.kind
      mesh.name = slot
      mesh.castShadow = slot !== 'glass'
      mesh.receiveShadow = true
      meshes.push(mesh)
      root.add(mesh)
    }
    if (cutaway) untrack = cutaway.register(root, sections, section)
    return { root, plan, dispose }
  } catch (err) {
    dispose()
    throw err
  } finally {
    for (const { list } of batches.values()) for (const g of list) g.dispose()
  }
}

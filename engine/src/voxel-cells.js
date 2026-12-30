import { refineCellEdges } from './voxel-cell-edges.js'
import { excavationGrades } from './voxel-grades.js'
import { materialEditWork } from './physical-materials.js'
import { cellConnections, dataRow, structuralProfiles } from './voxel-structure.js'

const freeze = Object.freeze
const integer = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max
const dense = (a, size) =>
  Array.isArray(a) &&
  a.length === size &&
  Reflect.ownKeys(a).length === size + 1 &&
  Array.from({ length: size }, (_, i) =>
    Object.hasOwn(Object.getOwnPropertyDescriptor(a, i) ?? {}, 'value'),
  ).every(Boolean)
const byId = ([a], [b]) => a - b
const kind = 'voxel-cells'
export function cellRecipe(terrain, profiles) {
  return freeze({ kind, version: 1, terrain, structure: structuralProfiles(terrain, profiles) })
}

// Lattice points are centres of half-open dual cells. The original positive
// centres are also unique immutable material identities. Only exceptions to
// the implicit identity permutation and outstanding transfers are serialized.
export function cellField(input, stored, base, meshChunk, budget, maxRevision, page = null) {
  if (
    !dataRow(input, ['kind', 'version', 'terrain', 'structure']) ||
    input.version !== 1 ||
    input.kind !== kind ||
    input.structure === undefined
  )
    throw RangeError('Invalid cell recipe')
  const { recipe, dims, position, lattice, keys } = base
  const contract = cellRecipe(recipe, input.structure),
    recipeKey = JSON.stringify(contract)
  const [nx, ny, nz] = dims,
    stride = nx + 1,
    plane = stride * (ny + 1)
  const volumeM3 = recipe.cellSize ** 3
  const editable = (p) => p.every((v, i) => integer(v, 1, dims[i] - 1))
  const address = ([x, y, z]) => x + y * stride + z * plane
  const point = (id) => freeze([id % stride, Math.floor(id / stride) % (ny + 1), Math.floor(id / plane)])
  const validId = (id) => integer(id, 0, plane * (nz + 1) - 1) && editable(point(id))
  const check = (p) => {
    if (!dense(p, 3) || !editable(p)) throw RangeError('Invalid or protected cell')
    return address(p)
  }
  const initial = (id) => (base.sample(...point(id))[0] > 0 ? (page ? page.key(point(id)) : id) : null)
  const owner = (state, id) => (state.has(id) ? state.get(id) : initial(id))
  let revision = 0,
    lastChange = null,
    placed = new Map(),
    carried = new Map()
  const identity = (home) => {
    if (page) return page.identity(home)
    const origin = point(home),
      [shapeQ, index] = base.sample(...origin)
    const material = recipe.materials[index]
    return {
      home,
      origin,
      shapeQ,
      material,
      volumeM3,
      massKg: volumeM3 * recipe.mechanics.profiles[material].densityKgM3,
    }
  }
  const record = (ticket, home, from) => freeze({ version: 1, ticket, from: point(from), ...identity(home) })
  function read(p) {
    const id = check(p),
      home = owner(placed, id)
    return freeze({
      id,
      center: point(id),
      occupied: home !== null,
      ...(home === null ? { home, material: null, volumeM3: 0, massKg: 0 } : identity(home)),
    })
  }
  const graph = cellConnections({ read, editable, address, revision: () => revision })

  function load(s) {
    const bad = () => {
      throw RangeError('Invalid or unbalanced cell snapshot')
    }
    if (
      !dataRow(s, ['kind', 'version', 'recipeKey', 'revision', 'deltas', 'carried']) ||
      s.kind !== kind ||
      s.version !== 1 ||
      s.recipeKey !== recipeKey ||
      !integer(s.revision, 0, maxRevision) ||
      !Array.isArray(s.deltas) ||
      !Array.isArray(s.carried) ||
      s.deltas.length + s.carried.length > budget.maxDeltas ||
      s.deltas.length > s.revision ||
      s.revision + s.carried.length > maxRevision ||
      (s.revision - s.carried.length) % 2 ||
      !dense(s.deltas, s.deltas.length) ||
      !dense(s.carried, s.carried.length)
    )
      bad()
    // Every displaced positive base ID must be accounted for exactly once.
    // Reject fabricated matter, duplicate custody and disappeared inventory.
    const displaced = new Set()
    let prev = -1
    for (const row of s.deltas) {
      if (!dense(row, 2)) bad()
      const [id, home] = row
      if (!validId(id) || id <= prev || (home !== null && !validId(home))) bad()
      const old = initial(id)
      if (home === old) bad()
      if (old !== null) displaced.add(id)
      placed.set(id, home)
      prev = id
    }
    for (const home of placed.values()) if (home !== null && !displaced.delete(home)) bad()
    prev = 0
    for (const row of s.carried) {
      if (!dense(row, 3)) bad()
      const [ticket, home, from] = row
      if (!integer(ticket, prev + 1, s.revision) || !validId(from) || !displaced.delete(home)) bad()
      carried.set(ticket, record(ticket, home, from))
      prev = ticket
    }
    if (displaced.size) bad()
    revision = s.revision
  }
  if (page) {
    // Private projection of an already balanced global permutation. Local
    // lattice addresses still drive the exact same brush, stencil and mesh.
    revision = page.revision
    placed = new Map(page.rows.map(([p, home]) => [check(p), home]))
    carried = new Map(page.cargo)
  } else if (stored !== null) load(stored)
  const snapshot = () => ({
    kind,
    version: 1,
    recipeKey,
    revision,
    deltas: [...placed].sort(byId),
    carried: [...carried.values()].map((r) => [r.ticket, r.home, address(r.from)]),
  })

  // Derived, disposable one-ring signed stencil. A fresh surface follows
  // the local occupancy; untouched relief retains its 1/256-cell samples.
  // Distances are round(256 * (sqrt(k) - .5625)), k = 1,2,3. A sign change
  // never spreads to another cell. Shared points use the same global ID.
  const ring = []
  for (let z = -1; z <= 1; z++)
    for (let y = -1; y <= 1; y++)
      for (let x = -1; x <= 1; x++) {
        const k = x * x + y * y + z * z
        if (k) ring.push([x + y * stride + z * plane, [0, 112, 218, 299][k]])
      }
  function sampler(state) {
    if (!state.size) return base.sample
    return (x, y, z) => {
      const raw = base.sample(x, y, z)
      if (!x || !y || !z || x === nx || y === ny || z === nz) return raw
      const id = x + y * stride + z * plane
      if (state.has(id)) {
        const home = state.get(id)
        return home === null ? [-144, raw[1]] :
          [144, page ? recipe.materials.indexOf(identity(home).material) : base.sample(...point(home))[1]]
      }
      let q = raw[0]
      for (const [offset, span] of ring) {
        const other = state.get(id + offset)
        if (other === undefined) continue
        if (other === null) q = Math.min(q, span)
        else q = Math.max(q, -span)
      }
      return [q, raw[1]]
    }
  }
  let sample = sampler(placed)
  const chunks = new Map(keys.map((key) => [key, key.split(',').map(Number)]))
  function mesh(key, get, state) {
    const chunk = chunks.get(key)
    if (!chunk) throw RangeError('Unknown cell chunk')
    // The native mesher reads six finite differences per corner. Bound
    // this temporary memo to one chunk + halo and discard on return.
    const memo = new Map()
    const grades=page && state.size>1 ? excavationGrades(state,point,base) : null
    function sampled(x,y,z) {
      const id = x + y * stride + z * plane
      if (!memo.has(id)) {
        const value = get(x,y,z),h = grades?.cut(x,z)
        const raw=h==null&&grades?.near(x,z)&&!state.has(id)?base.sample(x,y,z):value
        memo.set(id,h==null||!y||y===ny||((h>y)!==(value[0]>0))?raw:[(h-y)*256,value[1]])
      }
      return memo.get(id)
    }
    if(grades)sampled.constrain=grades.constrain
    return meshChunk(
      chunk,
      sampled,
      position,
      dims,
      recipe.materials.length,
      meshChunk.dual?null:refineCellEdges(state, address, base, chunk, budget.chunkCells,grades),
    )
  }
  function prepare(request) {
    const dig = request?.mode === 'dig',
      fields = ['revision', 'mode', 'center', 'workBudget']
    if (!dig) fields.push('ticket')
    if (
      !dataRow(request, fields) ||
      (!dig && request.mode !== 'fill') ||
      request.revision !== revision ||
      revision >= maxRevision ||
      !Number.isFinite(request.workBudget) ||
      request.workBudget < 0 ||
      request.workBudget > 1e13
    )
      throw RangeError('Invalid or stale cell request')
    const id = check(request.center),
      p = point(id),
      existing = owner(placed, id)
    const from = revision,
      target = from + 1
    if (dig ? existing === null : existing !== null) throw RangeError(dig ? 'Empty cell' : 'Occupied cell')
    const cargo = dig ? record(target, existing, id) : carried.get(request.ticket)
    if (!cargo) throw RangeError('Unknown or spent matter ticket')
    const { material } = cargo
    const requiredJ = materialEditWork(recipe.mechanics.profiles[material], request.mode, volumeM3)
    const materials = freeze([freeze({ id: material, volumeM3, workJ: requiredJ })])
    const effort = freeze({ requiredJ, spentJ: 0, volumeM3, materials })
    if (requiredJ > request.workBudget)
      return freeze({
        denied: true,
        from,
        target: from,
        effort,
        keys: freeze([]),
        changed: 0,
        commit() {
          throw Error('Insufficient work')
        },
      })

    const next = new Map(placed),
      inventory = new Map(carried)
    const home = dig ? null : cargo.home
    if (home === initial(id)) next.delete(id)
    else next.set(id, home)
    if (dig) inventory.set(target, cargo)
    else inventory.delete(cargo.ticket)
    // Reserve one row and one revision for every possible future deposit.
    if (next.size + inventory.size > budget.maxDeltas || target + inventory.size > maxRevision)
      throw RangeError('Cell transfer budget')
    const get = sampler(next)
    // Changed centres ±1 stencil, ±1 incident cube, ±1 gradient halo.
    const centres = [p]
    // Joining or splitting a trench can activate or retire a grade one
    // column away. Include that column's stencil too, even on another page.
    if (page && (placed.size > 1 || next.size > 1)) {
      const before = excavationGrades(placed, point, base)
      const after = excavationGrades(next, point, base)
      for (const [dx, dz] of [[-1,0],[1,0],[0,-1],[0,1]]) {
        const x = p[0] + dx, z = p[2] + dz
        if (before?.cut(x,z) !== after?.cut(x,z)) centres.push([x,p[1],z])
      }
    }
    const dirty = keys.filter(key => centres.some(c => chunks.get(key).every((v, i) =>
      v * budget.chunkCells <= c[i] + (meshChunk.dual ? 3 : 2) && (v + 1) * budget.chunkCells >= c[i] - 2)))
    const boundsAt = (sign) =>
      freeze(position(...p.map((v, i) => Math.min(dims[i], Math.max(0, v + sign * 2)))))
    const bounds = freeze({ min: boundsAt(-1), max: boundsAt(1) })
    const matter = freeze({
      revision: target,
      cargo,
      owner: dig ? 'carried' : 'terrain',
      connections: graph.affected(p),
    })
    return freeze({
      from,
      target,
      bounds,
      keys: freeze(dirty),
      changed: 1,
      effort,
      matter,
      mesh: (key) => mesh(key, get, next),
      commit() {
        if (revision !== from) throw Error('Stale cell transaction')
        placed = next
        carried = inventory
        sample = get
        revision = target
        lastChange = matter
        return snapshot()
      },
    })
  }
  // No commit capability escapes through a mounted scene.
  const cells = freeze({
    contract,
    read,
    get lastChange() {
      return lastChange
    },
    links: graph.links,
    component: graph.component,
    carried: () => freeze([...carried.values()]),
    sample: (...p) => sample(...p),
  })
  return freeze({
    recipe,
    dims,
    keys,
    position,
    lattice,
    cells,
    sample: cells.sample,
    snapshot,
    prepare,
    mesh: (key) => mesh(key, sample, placed),
    get revision() {
      return revision
    },
  })
}

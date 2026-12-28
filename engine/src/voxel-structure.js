// Mechanical calibration remains in physical-materials. These optional SI
// measurements are metadata, never inferred from PBR or work per cubic metre.
const strengths = ['hardnessPa', 'cohesionPa', 'compressionPa', 'tensionPa', 'shearPa']
const stable = Object.freeze({ behavior: 'stable', ...Object.fromEntries(strengths.map((k) => [k, null])) })
const rowKeys = ['behavior', ...strengths]
export function dataRow(row, keys) {
  return (
    !!row &&
    Object.getPrototypeOf(row) === Object.prototype &&
    Reflect.ownKeys(row).length === keys.length &&
    keys.every((k) => {
      const desc = Object.getOwnPropertyDescriptor(row, k)
      return desc?.enumerable && Object.hasOwn(desc, 'value')
    })
  )
}

export function structuralProfiles(terrain, profiles = undefined) {
  const ids = terrain.materials
  if (!terrain.mechanics || (profiles !== undefined && !dataRow(profiles, ids)))
    throw RangeError('Cell terrain requires exact mechanical and structural palettes')
  return Object.freeze(
    Object.fromEntries(
      ids.map((id) => {
        const row = profiles === undefined ? stable : profiles[id]
        if (
          !dataRow(row, rowKeys) ||
          row.behavior !== 'stable' ||
          !strengths.every((k) => row[k] === null || (Number.isFinite(row[k]) && row[k] >= 0))
        )
          throw RangeError('Unknown cell behavior or invalid strength in Pa')
        return [id, Object.freeze(Object.fromEntries(rowKeys.map((k) => [k, row[k]])))]
      }),
    ),
  )
}

// Adjacency is a candidate for future load paths. No force, detachment or
// motion is inferred from a component, including a completely isolated one.
export function cellConnections({ read, editable, address, revision }) {
  function around(p) {
    const points = []
    for (let axis = 0; axis < 3; ++axis)
      for (const sign of [-1, 1]) {
        const q = [...p]
        q[axis] += sign
        if (editable(q)) points.push(Object.freeze(q))
      }
    return Object.freeze(points)
  }
  function links(p) {
    const src = read(p)
    const neighbors = src.occupied ? around(p).filter((q) => read(q).occupied) : []
    return Object.freeze({
      revision: revision(),
      neighbors: Object.freeze(neighbors),
      below: neighbors.find((q) => q[1] < p[1]) ?? null,
      basal: src.occupied && p[1] === 1,
    })
  }
  function component(start, limit = 128) {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 1024 || !read(start).occupied)
      throw RangeError('Invalid component or traversal budget')
    const queue = [Object.freeze([...start])],
      seen = new Set([address(start)]),
      basal = []
    let truncated = false
    for (let i = 0; i < queue.length; ++i) {
      const p = queue[i],
        row = links(p)
      if (row.basal) basal.push(p)
      for (const q of row.neighbors) {
        const id = address(q)
        if (seen.has(id)) continue
        if (seen.size === limit) {
          truncated = true
          continue
        }
        seen.add(id)
        queue.push(q)
      }
    }
    return Object.freeze({
      revision: revision(),
      truncated,
      cells: Object.freeze(queue),
      basal: Object.freeze(basal),
    })
  }
  return { links, component, affected: (p) => Object.freeze([Object.freeze([...p]), ...around(p)]) }
}

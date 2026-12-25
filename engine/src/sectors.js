import * as T from 'three'

// Compact visible sectors into one draw call. Vertex attributes and normals
// stay immutable. Only upload indices when the visibility mask changes.
export function sectors(mesh, columns, rows, dx, dz, columnMajor = false, padding = 0) {
  const geo = mesh.geometry,
    src = geo.index.array,
    tiles = [],
    point = new T.Vector3()
  const positions = geo.attributes.position
  for (let z = 0; z < rows; z += dz)
    for (let x = 0; x < columns; x += dx) {
      const bounds = new T.Box3(),
        tri = []
      for (let j = z; j < Math.min(rows, z + dz); j++)
        for (let k = x; k < Math.min(columns, x + dx); k++) {
          const index = (columnMajor ? k * rows + j : j * columns + k) * 6
          for (let t = 0; t < 6; t++) {
            const id = src[index + t]
            bounds.expandByPoint(point.fromBufferAttribute(positions, id))
            tri.push(id)
          }
        }
      bounds.expandByScalar(padding)
      tiles.push({ bounds, ids: new src.constructor(tri), visible: null })
    }
  const frustum = new T.Frustum(),
    vp = new T.Matrix4()
  geo.index.setUsage(T.DynamicDrawUsage)
  return (camera) => {
    frustum.setFromProjectionMatrix(
      vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    )
    let changed = false
    for (const tile of tiles) {
      const visible = frustum.intersectsBox(tile.bounds)
      if (tile.visible !== visible) changed = true
      tile.visible = visible
    }
    if (!changed) return
    let count = 0
    for (const tile of tiles)
      if (tile.visible) {
        src.set(tile.ids, count)
        count += tile.ids.length
      }
    geo.setDrawRange(0, count)
    geo.index.clearUpdateRanges()
    geo.index.addUpdateRange(0, count)
    geo.index.needsUpdate = true
  }
}

import * as T from 'three'
import { unlitByPoints } from './lighting.js'

// Compact visible sectors into one draw call per lighting variant. Vertex attributes and normals
// stay immutable. Only upload indices when the visibility mask changes.
export function sectors(
  mesh,
  columns,
  rows,
  dx,
  dz,
  columnMajor = false,
  padding = 0,
  lights = null,
  visibleBounds = null,
) {
  const geo = mesh.geometry,
    src = geo.index.array,
    tiles = [],
    point = new T.Vector3()
  if (lights) mesh.material = [mesh.material, unlitByPoints(mesh.material)]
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
  const origin = new T.Matrix4(),
    moved = new T.Box3(),
    shift = new T.Vector3()
  return (camera, offsetXZ) => {
    vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    // Evaluate the frustum in the coordinates of the untranslated grid.
    if (offsetXZ) {
      shift.set(offsetXZ.x, 0, offsetXZ.y)
      vp.multiply(origin.makeTranslation(shift.x, 0, shift.z))
    }
    frustum.setFromProjectionMatrix(vp)
    let changed = false
    for (const tile of tiles) {
      const visible = !frustum.intersectsBox(tile.bounds)
        ? 0
        : lights &&
            !lights.intersectsBox(offsetXZ ? moved.copy(tile.bounds).translate(shift) : tile.bounds)
          ? 2
          : 1
      if (tile.visible !== visible) changed = true
      tile.visible = visible
    }
    if (!changed) return
    let count = 0
    visibleBounds?.makeEmpty()
    if (lights) geo.clearGroups()
    for (let pass = 1; pass <= (lights ? 2 : 1); pass++) {
      const first = count
      for (const tile of tiles)
        if (tile.visible === pass) {
          visibleBounds?.union(tile.bounds)
          src.set(tile.ids, count)
          count += tile.ids.length
        }
      if (lights && count > first) geo.addGroup(first, count - first, pass - 1)
    }
    geo.setDrawRange(0, count)
    geo.index.clearUpdateRanges()
    geo.index.addUpdateRange(0, count)
    geo.index.needsUpdate = true
  }
}

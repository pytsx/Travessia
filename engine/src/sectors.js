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
  excludedCells = null,
) {
  const geo = mesh.geometry,
    src = geo.index.array,
    tiles = [],
    point = new T.Vector3()
  // Optional immutable row-major cell exclusions for replacement surfaces.
  // Compile only real surviving triangle indices; do not draw degenerate
  // placeholders or change the bounded per-view compaction contract.
  if (excludedCells !== null && (!(excludedCells instanceof Uint8Array) ||
      excludedCells.length !== columns*rows || excludedCells.some(v=>v>1) ||
      src.length !== columns*rows*6)) throw RangeError('Invalid sector cell mask')
  const masked = excludedCells !== null && excludedCells.some(v=>v!==0)
  if (lights) mesh.material = [mesh.material, unlitByPoints(mesh.material)]
  const positions = geo.attributes.position
  // A tile's bounds are the union of its distinct indexed vertices. Triangle
  // corners frequently reference the same vertex (including noncanonical
  // topology). Track the complete input index identity, never infer topology
  // or skip a vertex based on position. This scratch exists only during build.
  {
    // Cap dense scratch at 1 MiB. Very large or sparsely indexed meshes
    // use one reusable sparse set for small tiles; very large tiles fall
    // back to reading repeated corners rather than growing scratch unbounded.
    const seen = positions.count <= 262144 ? new Uint32Array(positions.count) : null
    const sparse = seen ? null : new Set()
    let epoch = 0
    for (let z = 0; z < rows; z += dz)
      for (let x = 0; x < columns; x += dx) {
        const endZ = Math.min(rows, z + dz), endX = Math.min(columns, x + dx)
        const bounds = new T.Box3(), ids = new src.constructor(Math.ceil(endZ-z)*Math.ceil(endX-x)*6)
        const stamp = ++epoch
        const sparseTile = sparse && ids.length <= 16384
        if (sparseTile) sparse.clear()
        let at = 0
        for (let j = z; j < endZ; j++)
          for (let k = x; k < endX; k++) {
            if (masked && excludedCells[j*columns+k]) continue
            const index = (columnMajor ? k * rows + j : j * columns + k) * 6
            for (let t = 0; t < 6; t++) {
              const id = src[index + t]
              ids[at++] = id
              if (seen) {
                if (seen[id] === stamp) continue
                seen[id] = stamp
              } else if (sparseTile) {
                if (sparse.has(id)) continue
                sparse.add(id)
              }
              bounds.expandByPoint(point.fromBufferAttribute(positions, id))
            }
          }
        bounds.expandByScalar(padding)
        tiles.push({ bounds, ids:at===ids.length?ids:ids.subarray(0,at), visible:masked?(at?1:0):null })
      }
  }
  const frustum = new T.Frustum(),
    vp = new T.Matrix4()
  geo.index.setUsage(T.DynamicDrawUsage)
  const origin = new T.Matrix4(),
    moved = new T.Box3(),
    shift = new T.Vector3()
  function select(camera, offsetXZ, hidden, margin = 0) {
    vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    // Evaluate the frustum in the coordinates of the untranslated grid.
    if (offsetXZ) {
      shift.set(offsetXZ.x, 0, offsetXZ.y)
      vp.multiply(origin.makeTranslation(shift.x, 0, shift.z))
    }
    // Expand both clip intervals by the host's maximum
    // subpixel jitter in NDC, leaving near/far and the camera unchanged.
    if (margin > 0) {
      const scale = 1 / (1 + margin)
      for (let i = 0; i < 16; i += 4) {
        vp.elements[i] *= scale
        vp.elements[i+1] *= scale
      }
    }
    frustum.setFromProjectionMatrix(vp)
    // A world-space horizon cannot classify a translated or reflected grid.
    // A cut replacement may invalidate the old continuous height-grid proof.
    // Preserve frustum and light culling, but never use that horizon on holes.
    choose(frustum, offsetXZ, false, masked || offsetXZ ? null : hidden)
  }
  function choose(view, offsetXZ, temporary, hidden) {
    let changed = false
    for (const tile of tiles) {
      const visible = !tile.ids.length || !view.intersectsBox(tile.bounds) || hidden?.(tile.bounds)
        ? 0
        : lights &&
            !lights.intersectsBox(offsetXZ ? moved.copy(tile.bounds).translate(shift) : tile.bounds)
          ? 2
          : 1
      if (tile.visible !== visible) changed = true
      if (temporary) tile.saved = tile.visible
      tile.visible = visible
    }
    if (changed) compact()
    return changed
  }
  function compact() {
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
    if (count) geo.index.addUpdateRange(0, count)
    geo.index.needsUpdate = true
  }
  // Opt in only for stationary world-space grids. Reconsider every tile,
  // including those absent from the current main index range. The original
  // lighting split and order are restored even if the mirror draw throws.
  function restore() {
    for (const tile of tiles) tile.visible = tile.saved
    compact()
  }
  function unchanged() {}
  // Explicit edit port. Tile IDs are the canonical pre-compaction indices,
  // independent of the currently visible draw range. Update affected bounds
  // without recreating lighting variants or touching the index buffer.
  // Optional canonical terrain-edit acceleration, validated once during
  // scene preparation. No new map or cost for non-editable sector users.
  let gridEdits=false
  select.enableGridPositionEdits=()=>{
    if(masked)throw Error('Masked sector topology requires replacement-aware edits')
    if(positions.count!==(columns+1)*(rows+1))throw Error('Invalid editable sector topology')
    let at=0
    for(let z=0;z<rows;z+=dz)for(let x=0;x<columns;x+=dx){
      const ids=tiles[at++].ids;let pos=0
      for(let j=z;j<Math.min(rows,z+dz);j++)for(let k=x;k<Math.min(columns,x+dx);k++){
        const a=j*(columns+1)+k,b=a+columns+1,c=b+1,d=a+1
        for(const id of [a,b,d,b,c,d])if(ids[pos++]!==id)throw Error('Noncanonical editable sector triangles')
      }
      if(pos!==ids.length)throw Error('Invalid editable sector indices')
    }
    gridEdits=true
  }
  select.refreshPositions = ids => {
    if(mesh.geometry!==geo||geo.attributes.position!==positions||!Array.isArray(ids)||ids.some(id=>!Number.isSafeInteger(id)||id<0||id>=positions.count))throw RangeError('Invalid sector edit')
    const dirty=new Set(ids)
    if(!dirty.size)return
    let affected=tiles
    if(gridEdits){
      const width=Math.ceil(columns/dx),length=Math.ceil(rows/dz),unique=new Set()
      for(const id of dirty){
        const x=id%(columns+1),z=Math.floor(id/(columns+1))
        for(const i of [Math.floor((x-1)/dx),Math.floor(x/dx)])for(const j of [Math.floor((z-1)/dz),Math.floor(z/dz)])
          if(i>=0&&i<width&&j>=0&&j<length)unique.add(tiles[j*width+i])
      }
      affected=unique
    }
    for(const tile of affected){if(!gridEdits&&!tile.ids.some(id=>dirty.has(id)))continue;tile.bounds.makeEmpty();for(const id of tile.ids)tile.bounds.expandByPoint(point.fromBufferAttribute(positions,id));tile.bounds.expandByScalar(padding)}
  }
  select.reflected = view => {
    if (tiles[0]?.visible == null) return unchanged
    return choose(view, null, true) ? restore : unchanged
  }
  // The first draw must not contain the replaced cells, even before the
  // host supplies an eye. Retain all surviving sectors until that selection.
  if(masked)compact()
  return select
}

import { Box3, Matrix4, Raycaster, Vector3 } from './three.js'

const wall = new Set(['wall', 'door', 'window', 'arch', 'facade'])
const ceiling = kind => kind === 'roof' || kind === 'canopy'
const structural = kind => wall.has(kind) || ceiling(kind) || kind === 'floor' ||
  kind === 'column' || kind === 'stairs'

// A freestanding fence, bridge or ramp remains a normal camera obstacle.
export const isBuilding = plan => plan.elements.some(e => structural(e.kind))

function spans(element, point) {
  const { at, size, turn } = element
  return Math.abs(point.x - at[0]) <= size[turn % 2 ? 2 : 0] / 2 &&
    Math.abs(point.z - at[2]) <= size[turn % 2 ? 0 : 2] / 2
}

// Outside occlusion exposes the footprint, not the interior. Floor-plan
// sections explicitly identify the ground slab AND its wall-shaped plinth.
// For catalogue buildings without storey metadata, the lowest deck is the
// only known footprint; never guess that an upper floor is ground.
function exteriorMask(parts, section) {
  if (section?.kind === 'floor' && section.level === 0) return new Set()
  const lowest = section ? Infinity : Math.min(...parts.filter(p => p.element.kind === 'floor')
    .map(({ element: e }) => e.at[1] + e.size[1]))
  return new Set(parts.filter(({ element: e }) => structural(e.kind) &&
    (e.kind !== 'floor' || section || e.at[1] + e.size[1] > lowest + 1e-6)).map(p => p.element))
}

function containsActor(entry) {
  const { parts, actor, section } = entry
  if (section) {
    // A foundation has a wall-shaped plinth. Only the slab owns the room.
    return section.kind === 'floor' && actor.y >= -.08 && actor.y < section.storey - .08 &&
      parts.some(({ element }) => element.kind === 'floor' && spans(element, actor))
  }
  // A catalogue shelter can have a roof and posts without a floor.
  return parts.some(({ element: e }) => {
    if (!spans(e, actor)) return false
    const top = e.at[1] + e.size[1]
    if (ceiling(e.kind)) return actor.y >= entry.base - .08 && actor.y < e.at[1]
    return e.kind === 'floor' && actor.y >= top - .08 && actor.y < entry.top
  })
}

function facesCamera({ actor, camera, section }, element, level) {
  if (section && section.level !== level) return section.level > level
  const kind = section?.kind ?? element.kind
  const [x, y, z] = element.at
  if (section?.kind === 'door' && element.kind === 'floor') return false
  if (ceiling(kind)) return y > actor.y
  if (!section && y > actor.y + .1 && kind === 'floor') return true
  if (wall.has(kind)) {
    // The camera and the actor must be on opposite sides of this plane.
    // Working in the catalogue frame accounts for rotated parent groups.
    const alongX = (element.size[0] >= element.size[2]) !== !!(element.turn % 2)
    return alongX ? (actor.z - z) * (camera.z - z) < 0 : (actor.x - x) * (camera.x - x) < 0
  }
  if (kind === 'column')
    return (x - actor.x) * (camera.x - actor.x) + (z - actor.z) * (camera.z - actor.z) > 0
  return false
}

// One controller per rendered view. Only instances explicitly registered by
// buildArchitecture participate. Never search the scene, modify a material,
// remove a collider or feed a visibility decision into the persistent plan.
export function architectureCutaway() {
  const buildings = new Map(), hidden = new Set()
  const inverse = new Matrix4(), eye = new Vector3(), bounds = new Box3()
  const rays = [.92, .58, .22].map(f => ({ f, cast: new Raycaster() }))
  const hits = []
  function register(root, parts, section) {
    if (!section && !parts.some(p => structural(p.element.kind))) return
    const key = section?.group ?? root
    if (!buildings.has(key)) buildings.set(key, new Set())
    const building = buildings.get(key)
    const local = new Box3()
    for (const { meshes } of parts) for (const mesh of meshes) {
      mesh.geometry.computeBoundingBox()
      local.union(mesh.geometry.boundingBox)
    }
    const entry = { root, section, parts, exterior: exteriorMask(parts, section), local, actor: new Vector3(), camera: new Vector3(),
      base: Math.min(0, local.min.y), top: local.max.y }
    building.add(entry)
    return () => {
      for (const { meshes } of parts) for (const mesh of meshes) restore(mesh)
      building.delete(entry)
      if (!building.size) buildings.delete(key)
    }
  }
  function restore(mesh) {
    if (hidden.delete(mesh)) mesh.visible = true
  }
  function clear() {
    for (const mesh of hidden) restore(mesh)
  }
  function blocks(entry) {
    bounds.copy(entry.local).applyMatrix4(entry.root.matrixWorld)
    for (const { cast } of rays) {
      if (!cast.far || !cast.ray.intersectsBox(bounds)) continue
      // Test the authored triangles, including door/window holes, even if
      // the previous frame masked this building. Never raycast past the eye.
      for (const { element, meshes } of entry.parts) {
        // Retained footprint and unrelated fence/ramp/walkway cannot
        // trigger the occlusion mode for this building.
        if (!entry.exterior.has(element)) continue
        for (const mesh of meshes) {
          mesh.raycast(cast, hits)
          if (hits.length) {
            hits.length = 0
            return true
          }
        }
      }
    }
    return false
  }
  function update(camera, body, height) {
    camera.getWorldPosition(eye)
    for (const { f, cast } of rays) {
      const origin = cast.ray.origin.copy(body)
      origin.y += height * f
      cast.far = cast.ray.direction.subVectors(eye, origin).length()
      cast.ray.direction.normalize()
    }
    for (const building of buildings.values()) {
      let level = -1
      for (const entry of building) {
        entry.root.updateWorldMatrix(true, true)
        inverse.copy(entry.root.matrixWorld).invert()
        entry.actor.copy(body).applyMatrix4(inverse)
        entry.camera.copy(eye).applyMatrix4(inverse)
        if (containsActor(entry)) level = Math.max(level, entry.section?.level ?? 0)
      }
      let obstructs = false
      if (level < 0) for (const entry of building) {
        if (blocks(entry)) { obstructs = true; break }
      }
      for (const entry of building) for (const { element, meshes } of entry.parts) {
        const mask = obstructs ? entry.exterior.has(element) : level >= 0 && facesCamera(entry, element, level)
        for (const mesh of meshes) {
          if (!mask) restore(mesh)
          else if (mesh.visible) {
            mesh.visible = false
            hidden.add(mesh)
          }
        }
      }
    }
  }
  return { register, update, clear }
}

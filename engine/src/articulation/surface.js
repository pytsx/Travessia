import R from '@dimforge/rapier3d-compat'

const down = { x: 0, y: -1, z: 0 }
const flags = R.QueryFilterFlags.EXCLUDE_SENSORS
const valid = p => [p?.x,p?.y,p?.z].every(Number.isFinite)

// Read-only port: never steps a dirty KCC broadphase. Handles are opaque
// (including handle 0). A moving anchor lives in the hit collider frame.
export function surfaceQueries(world, ready, exclude = () => false) {
  const ray = new R.Ray({x:0,y:0,z:0}, down)
  const eligible = c => !exclude(c.handle)
  return {
    sample(point, reach, rise = reach) {
      if (!valid(point) || ![reach,rise].every(x => x > 0 && x <= 10))
        throw RangeError('Invalid support probe')
      if (!ready()) return null
      ray.origin.x = point.x
      ray.origin.y = point.y + rise
      ray.origin.z = point.z
      const hit = world.castRayAndGetNormal(ray, rise + reach, false, flags,
        undefined, undefined, undefined, eligible)
      if (!hit || hit.normal.y < .01) return null
      const { collider, normal, timeOfImpact } = hit
      return { handle: collider.handle, point: ray.pointAt(timeOfImpact), normal,
        gap: timeOfImpact - rise, position: collider.translation(), rotation: collider.rotation() }
    },
    frame(handle) {
      if (!ready()) return null
      const c = world.getCollider(handle)
      return c?.isValid() && !c.isSensor() && eligible(c)
        ? { position: c.translation(), rotation: c.rotation() } : null
    },
    // Signed Rapier distance (negative means penetration), including sides.
    clearance(handle, center, radius, prediction = .5, normal) {
      if (!valid(center) || !(radius > 0 && radius <= 3 && prediction >= 0 && prediction <= 10))
        throw RangeError('Invalid support volume')
      if (!ready()) return null
      const c = world.getCollider(handle)
      if (!c?.isValid() || !eligible(c)) return null
      // 0.19.3 can return null for contactShape(ball) on a heightfield.
      // Casting back along the sampled normal measures signed travel on
      // the local patch without projecting over the entire terrain grid.
      if (c.shapeType() === R.ShapeType.HeightField || c.shapeType() === R.ShapeType.TriMesh) {
        if(normal && valid(normal)) {
          const back=Math.min(.1,radius*2)
          const start={x:center.x+normal.x*back,y:center.y+normal.y*back,z:center.z+normal.z*back}
          const hit=c.castShape({x:0,y:0,z:0},new R.Ball(radius),start,{x:0,y:0,z:0,w:1},
            {x:-normal.x,y:-normal.y,z:-normal.z},0,back+prediction,true)
          if(!hit)return null
          if(hit.time_of_impact>0)return hit.time_of_impact-back
        }
        // Deep initial overlap or no known support direction.
        const p = c.projectPoint(center, false)?.point
        if (!p) return null
        const d = Math.hypot(center.x-p.x,center.y-p.y,center.z-p.z)
        const gap = (center.y < p.y ? -d : d) - radius
        return gap <= prediction ? gap : null
      }
      return c.contactShape(new R.Ball(radius), center, {x:0,y:0,z:0,w:1}, prediction)?.distance ?? null
    },
  }
}

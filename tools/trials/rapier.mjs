import R from '@dimforge/rapier3d-compat'
import { clamp, bindQueries } from '../../engine/src/physics.js'

let ready
export async function createQueries(obstacles) {
  const start = performance.now()
  await (ready ??= R.init())
  const init = performance.now() - start
  // Match the existing XZ footprint. The games own gravity, buoyancy and rescue.
  const world = new R.World({ x: 0, y: 0, z: 0 })
  const shapes = new Map()
  for (const o of obstacles) {
    const c = world.createCollider(R.ColliderDesc.cylinder(2, o.r).setTranslation(o.x, 0, o.z))
    shapes.set(c.handle, o)
  }
  const controller = world.createCharacterController(0.001)
  const probe = world.createCollider(R.ColliderDesc.ball(0.38).setSensor(true))
  const ball = new R.Ball(0.23),
    rotation = { x: 0, y: 0, z: 0, w: 1 }
  const vector = (x, z) => ({ x, y: 0, z })
  world.step()
  let moves = 0,
    casts = 0
  const api = {
    init,
    setup: performance.now() - start - init,
    get stats() {
      return { moves, casts }
    },
    move(b, dx, dz, bounds) {
      moves++
      probe.setRadius(b.r)
      probe.setTranslation(vector(b.x, b.z))
      controller.computeColliderMovement(
        probe,
        vector(dx, dz),
        R.QueryFilterFlags.EXCLUDE_SENSORS,
        undefined,
        (c) => {
          const h = shapes.get(c.handle)?.stepHeight
          return !(h > 0 && h <= (b.stepHeight || 0))
        },
      )
      const delta = controller.computedMovement()
      b.x = clamp(b.x + delta.x, -bounds.x + b.r, bounds.x - b.r)
      b.z = clamp(b.z + delta.z, -bounds.z + b.r, bounds.z - b.r)
    },
    sweep(p, eye, dx, dy, dz) {
      casts++
      const hit = world.castShape(
        vector(p.x, p.z),
        rotation,
        vector(dx, dz),
        ball,
        0,
        1,
        true,
        R.QueryFilterFlags.EXCLUDE_SENSORS,
        undefined,
        undefined,
        undefined,
        (c) => {
          const o = shapes.get(c.handle)
          return (
            o &&
            (p.x - o.x) * dx + (p.z - o.z) * dz < 0 &&
            !(o.stepHeight && eye + Math.min(0, dy) > o.y + o.stepHeight + 0.26)
          )
        },
      )
      return hit?.time_of_impact ?? 1
    },
    dispose() {
      world.free()
    },
  }
  bindQueries(obstacles, api)
  return api
}

// Bounded reusable rigid-body world for authored playgrounds. Rapier alone
// advances body poses; callers may read them and submit finite impulses.
// prepareCharacters() initializes the shared Rapier/WASM module before use.
import R from '@dimforge/rapier3d-compat'
export { planarWorld } from './planar.js'
import { rapierTerrain } from './character-controller.js'

export const rigidStep = 1 / 60
const GROUND = 1, SOLID = 2, GHOST = 4
const groups = (member, filter) => (member << 16) | filter
const rotation = yaw => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) })
const finite = (...values) => values.every(Number.isFinite)

export function rigidWorld(field, { extent = field.step * field.resolution / 2, limit = 120 } = {}) {
  if (!Number.isFinite(extent) || extent <= 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > 120)
    throw new RangeError('Invalid rigid world bounds')
  const world = new R.World({ x: 0, y: -9.81, z: 0 })
  const events = new R.EventQueue(true)
  const objects = new Map(), ids = new Map()
  let disposed = false, steps = 0
  const live = () => { if (disposed) throw new Error('Rigid world disposed') }
  const material = (desc, friction, restitution, collisionGroups) => desc
    .setFriction(friction).setRestitution(restitution)
    // No artificial bounce from the terrain. Body/body and boundary contacts
    // may rebound according to the less bouncy surface, preserving ball feel.
    .setRestitutionCombineRule(R.CoefficientCombineRule.Min)
    .setCollisionGroups(collisionGroups)
  try {
    world.timestep = rigidStep
    world.integrationParameters.numSolverIterations = 8
    world.integrationParameters.maxCcdSubsteps = 2
    const boundary = groups(GROUND, SOLID | GHOST)
    world.createCollider(material(rapierTerrain(field, extent, field.resolution), 0.65, 0, boundary))
    // The inner faces lie at the authored map edge. No per-body clamp or
    // second integration; CCD and the same Rapier world own containment.
    const wallHeight = extent * 2
    for (const axis of ['x', 'z']) for (const sign of [-1, 1]) {
      const alongX = axis === 'x'
      world.createCollider(material(R.ColliderDesc.cuboid(alongX ? 0.5 : extent + 1, wallHeight, alongX ? extent + 1 : 0.5)
        .setTranslation(alongX ? sign * (extent + 0.5) : 0, 0, alongX ? 0 : sign * (extent + 0.5)), 0.35, 0.55, boundary))
    }
  } catch (error) {
    events.free()
    world.free()
    throw error
  }
  function add({ id, shape, x, y, z, r, height, halfX, halfZ, yaw = 0, dynamic = false, solid = true, mass = 1,
    sensor = false, friction = shape === 'ball' ? 0.25 : 0.6,
    restitution = shape === 'box' && dynamic ? 0.05 : 0.55 }) {
    live()
    if (objects.size >= limit || !Number.isSafeInteger(id) || id < 1 || objects.has(id) ||
        !finite(friction, restitution) || friction < 0 || restitution < 0 || restitution > 1 ||
        typeof sensor !== 'boolean' || (sensor && (dynamic || !solid)) ||
        !finite(x, y, z, height, yaw, mass) || height <= 0 || mass <= 0 ||
        Math.abs(x) > extent || Math.abs(z) > extent ||
        !['ball', 'box', 'cylinder'].includes(shape) || (shape !== 'box' && (!finite(r) || r <= 0)) ||
        (shape === 'box' && (!finite(halfX, halfZ) || halfX <= 0 || halfZ <= 0)) ||
        (shape === 'ball' && Math.abs(height - 2 * r) > 1e-8) ||
        typeof dynamic !== 'boolean' || typeof solid !== 'boolean') throw new RangeError('Invalid rigid body')
    const half = height / 2
    const pose = { x, y, z }
    if (!solid && !dynamic) {
      objects.set(id, { pose, height, dynamic, solid })
      return
    }
    const q = rotation(yaw)
    const desc = shape === 'box' ? R.ColliderDesc.cuboid(halfX, half, halfZ) :
      shape === 'ball' ? R.ColliderDesc.ball(r) : R.ColliderDesc.cylinder(half, r)
    const group = solid ? groups(SOLID, GROUND | SOLID) : groups(GHOST, GROUND)
    const colliderDesc = material(desc, friction, restitution, group)
    if (sensor) colliderDesc.setSensor(true).setActiveEvents(R.ActiveEvents.COLLISION_EVENTS)
    let body, collider
    if (dynamic) {
      const bodyDesc = R.RigidBodyDesc.dynamic().setTranslation(x, y + half, z).setRotation(q)
        .setLinearDamping(0.45).setAngularDamping(0.15).setCcdEnabled(true).setSoftCcdPrediction(0.6)
      // The box pilot is translation-only. Yaw remains the authored angle;
      // the existing renderer and character query proxies do not tumble.
      if (shape !== 'ball') bodyDesc.lockRotations()
      body = world.createRigidBody(bodyDesc)
      try {
        collider = world.createCollider(colliderDesc.setMass(mass).setActiveEvents(R.ActiveEvents.COLLISION_EVENTS), body)
      } catch (error) {
        world.removeRigidBody(body)
        throw error
      }
    } else collider = world.createCollider(colliderDesc.setTranslation(x, y + half, z).setRotation(q))
    ids.set(collider.handle, id)
    objects.set(id, { pose, height, dynamic, solid, body, collider, sensor })
  }
  function pose(id) {
    live()
    const item = objects.get(id)
    if (!item) return null
    if (!item.body || !steps) return { ...item.pose }
    const { x, y, z } = item.body.translation()
    return { x, y: y - item.height / 2, z }
  }
  function supported(id) {
    live()
    const item = objects.get(id)
    if (!item?.dynamic || !item.solid) return false
    // Creation has not advanced the world yet; an authored ground body may
    // receive its first manual impulse without spending a hidden frame.
    if (!steps) return Math.abs(item.pose.y - field.height(item.pose.x, item.pose.z)) < 0.015
    let grounded = false
    world.contactPairsWith(item.collider, other => {
      world.contactPair(item.collider, other, (manifold, flipped) => {
        // The manifold normal is oriented from its first collider to its
        // second; flipped indicates Rapier stored the opposite of our query
        // order. Only an upward normal toward this body can support it.
        const upward = (flipped ? 1 : -1) * manifold.normal().y
        if (manifold.numSolverContacts() > 0 && upward > 0.4) grounded = true
      })
    })
    return grounded
  }
  function impulse(id, x, z) {
    live()
    if (!finite(x, z)) throw new TypeError('Invalid rigid impulse')
    const item = objects.get(id)
    if (!item?.body || !item.solid) return false
    // Bound externally submitted movement, including tiny scaled blocks.
    // This caps the resulting requested horizontal speed, not the simulated
    // position or contacts: Rapier remains the only integrator.
    const mass = item.body.mass(), velocity = item.body.linvel()
    const vx = velocity.x + x / mass, vz = velocity.z + z / mass
    const speed = Math.hypot(vx, vz)
    if (!Number.isFinite(speed)) throw new RangeError('Rigid impulse outside bounds')
    const scale = Math.min(1, 140 / (speed || 1))
    item.body.applyImpulse({ x: (vx * scale - velocity.x) * mass, y: 0, z: (vz * scale - velocity.z) * mass }, true)
    return true
  }
  // Apply a continuous force for exactly one fixed tick.
  function force(id, x, y, z) {
    live()
    if (!finite(x, y, z)) throw new TypeError('Invalid force')
    const item = objects.get(id)
    if (!item?.body) return false
    item.body.applyImpulse({ x: x * rigidStep, y: y * rigidStep, z: z * rigidStep }, true)
    return true
  }
  function step(onTrigger) {
    live()
    world.step(events)
    steps++
    let contacts = 0
    const triggers = []
    events.drainCollisionEvents((a, b, started) => {
      const first = ids.get(a), second = ids.get(b)
      const sensor = objects.get(first)?.sensor ? first : objects.get(second)?.sensor ? second : null
      if (sensor != null) {
        if (onTrigger) triggers.push({ sensor, body: first === sensor ? second : first, entered: started })
      } else if (started) contacts++
    })
    for (const trigger of triggers) onTrigger(trigger)
    return contacts
  }
  // Query existing live colliders only. Rapier's broadphase is built by a
  // real simulation step, never secretly advanced for a diagnostic.
  function toolQuery(targets){
    live()
    if(!steps)throw new Error('Execute um passo real da simulação antes da consulta.')
    if(!Array.isArray(targets)||targets.length>limit||
      targets.some(id=>!Number.isSafeInteger(id)||!objects.get(id)?.solid||objects.get(id)?.sensor))
      throw new TypeError('Invalid tool target IDs')
    const eligible=new Set(targets)
    const solid=c=>{const id=ids.get(c.handle);return id==null||objects.get(id)?.solid===true}
    return (from,to,radius)=>{
      live()
      if(![from?.x,from?.y,from?.z,to?.x,to?.y,to?.z,radius].every(Number.isFinite)||radius<.01||radius>.5)
        throw new TypeError('Invalid native tool sample')
      const velocity={x:to.x-from.x,y:to.y-from.y,z:to.z-from.z},sphere=new R.Ball(radius)
      const cast=predicate=>world.castShape(from,rotation(0),velocity,sphere,0,1,true,
        R.QueryFilterFlags.EXCLUDE_SENSORS,undefined,undefined,undefined,predicate)
      const target=cast(c=>solid(c)&&eligible.has(ids.get(c.handle)))
      const wall=cast(c=>solid(c)&&!eligible.has(ids.get(c.handle)))
      const blocking=!!wall&&(!target||wall.time_of_impact<=target.time_of_impact+1e-7)
      const hit=blocking?wall:target
      return hit?{id:ids.get(hit.collider.handle)??null,fraction:hit.time_of_impact,blocking}:null
    }
  }
  return {
    add, pose, supported, impulse, force, step, toolQuery,
    get size() { return objects.size },
    dispose() {
      if (disposed) return
      disposed = true
      objects.clear()
      ids.clear()
      events.free()
      world.free()
    },
  }
}

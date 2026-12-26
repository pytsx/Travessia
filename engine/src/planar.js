import R from '@dimforge/rapier3d-compat'

// Horizontal motion for bodies supported by a sampled surface. Y, roll and
// pitch come from the surface. Kinematic inputs describe one complete tick.
export function planarWorld(obstacles, bounds) {
  const bodies = [], handles = new Map()
  let world, events, disposed = false
  function addBody({ x, z, r, mass, bounce = 0.1, friction = 0.35 }) {
    if (world || disposed || ![x,z,r,mass,bounce,friction].every(Number.isFinite) ||
        r <= 0 || mass < 0 || bounce < 0 || bounce > 1 || friction < 0) throw new RangeError('Invalid body')
    const state = { x, z, r, vx: 0, vz: 0, invMass: mass ? 1 / mass : 0 }
    bodies.push({ state, mass, bounce, friction })
    return state
  }
  function initialize() {
    world = new R.World({ x: 0, y: 0, z: 0 })
    events = new R.EventQueue(true)
    for (const o of obstacles) world.createCollider(R.ColliderDesc.ball(o.r).setTranslation(o.x, 0, o.z))
    for (const sign of [-1,1]) {
      world.createCollider(R.ColliderDesc.cuboid(1, 1, bounds.z).setTranslation(sign * (bounds.x + 1), 0, 0))
      world.createCollider(R.ColliderDesc.cuboid(bounds.x, 1, 1).setTranslation(0, 0, sign * (bounds.z + 1)))
    }
    for (const item of bodies) {
      const { state, mass, bounce, friction } = item
      const desc = mass ? R.RigidBodyDesc.dynamic().enabledTranslations(true, false, true)
        .lockRotations().setCcdEnabled(true) : R.RigidBodyDesc.kinematicPositionBased()
      item.body = world.createRigidBody(desc.setTranslation(state.x, 0, state.z))
      const collider = world.createCollider(R.ColliderDesc.ball(state.r).setMass(mass)
        .setRestitution(bounce).setFriction(friction).setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS), item.body)
      handles.set(collider.handle, state)
    }
  }
  function step(dt) {
    if (disposed || !Number.isFinite(dt) || dt <= 0) throw new RangeError('Invalid planar step')
    if (!world) initialize()
    const contacts = []
    // Sample moving colliders twice so a contact reached during this tick
    // also delivers the impulse to gameplay before the next input sample.
    const substeps = Math.max(2, Math.ceil(dt * 120))
    const delta = dt / substeps
    world.timestep = delta
    for (const { state, body, mass } of bodies) {
      body.setTranslation({ x: state.x, y: 0, z: state.z }, true)
      if (mass) body.setLinvel({ x: state.vx, y: 0, z: state.vz }, true)
    }
    for (let i = 1; i <= substeps; i++) {
      for (const { state, body, mass } of bodies) if (!mass) {
        body.setNextKinematicTranslation({ x: state.x + i * delta * state.vx, y: 0, z: state.z + i * delta * state.vz })
      }
      world.step(events)
      events.drainContactForceEvents(event => {
        const a = handles.get(event.collider1()), b = handles.get(event.collider2())
        if (!a || !b) return
        const impulse = event.totalForceMagnitude() * delta
        contacts.push(b.invMass ? { a, b, impulse } : { a: b, b: a, impulse })
      })
    }
    for (const { state, body } of bodies) {
      const position = body.translation(), velocity = body.linvel()
      state.x = position.x
      state.z = position.z
      state.vx = velocity.x
      state.vz = velocity.z
    }
    return contacts
  }
  return { addBody, step, dispose() {
    if (disposed) return
    disposed = true
    events?.free()
    world?.free()
    handles.clear()
    bodies.length = 0
  } }
}

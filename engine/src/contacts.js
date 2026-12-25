// Fractions of one displacement. Both actors can move during the sweep.
function entry(x, z, dx, dz, r) {
  const c = x * x + z * z - r * r
  if (c <= 0) return 0
  const b = x * dx + z * dz
  if (b >= 0) return Infinity
  const a = dx * dx + dz * dz
  const disc = b * b - a * c
  if (disc < 0) return Infinity
  // Rationalized root avoids cancellation just before contact.
  return c / (-b + Math.sqrt(disc))
}

// Sweep an XZ disc against vertical cylinders. Optional Y slabs allow
// entering from above or below while the horizontal projections overlap.
export function castDisc(start, end, targets, radius = 0, slab = null) {
  const dx = end.x - start.x,
    dz = end.z - start.z,
    dy = (end.y ?? 0) - (start.y ?? 0)
  let hit = null,
    first = Infinity
  for (const body of targets) {
    const x = start.x - body.x,
      z = start.z - body.z,
      r = radius + body.r
    let t = entry(x, z, dx, dz, r)
    if (t > 1 || t >= first) continue
    if (slab) {
      const bounds = slab(body)
      if (!bounds) continue
      const y = start.y + dy * t
      if (y < bounds.min || y > bounds.max) {
        if ((y < bounds.min && dy <= 0) || (y > bounds.max && dy >= 0)) continue
        t = ((dy > 0 ? bounds.min : bounds.max) - start.y) / dy
        if (t > 1 || t >= first || (x + dx * t) ** 2 + (z + dz * t) ** 2 > r * r) continue
      }
    }
    hit = body
    first = t
  }
  return (
    hit && {
      body: hit,
      fraction: first,
      x: start.x + first * dx,
      z: start.z + first * dz,
      y: (start.y ?? 0) + first * dy,
    }
  )
}

// Translation-only discs. Mass zero is externally driven (stationary by
// default). A tether is a maximum distance to a fixed point.
export function createPhysics() {
  const bodies = new Set(),
    contacts = []
  function addBody({
    x,
    z,
    r,
    mass = 1,
    vx = 0,
    vz = 0,
    friction = 0.35,
    bounce = 0.1,
    sensor = false,
    tether = null,
  }) {
    if (
      ![x, z, r, mass, vx, vz, friction, bounce].every(Number.isFinite) ||
      r <= 0 ||
      mass < 0 ||
      friction < 0 ||
      bounce < 0 ||
      bounce > 1
    )
      throw new RangeError('Invalid disc')
    if (
      tether &&
      (![tether.x, tether.z, tether.length].every(Number.isFinite) || tether.length <= 0)
    )
      throw new RangeError('Invalid tether')
    const body = { x, z, r, vx, vz, invMass: mass ? 1 / mass : 0, friction, bounce, sensor, tether }
    bodies.add(body)
    return body
  }
  function advance(dt) {
    for (const b of bodies) {
      b.x += b.vx * dt
      b.z += b.vz * dt
    }
  }
  function resolve(a, b) {
    const dx = b.x - a.x,
      dz = b.z - a.z
    const d = Math.hypot(dx, dz)
    const nx = d ? dx / d : 1,
      nz = d ? dz / d : 0
    const w = a.invMass + b.invMass
    const offset = (Math.max(0, a.r + b.r - d) + 1e-7) / w
    a.x -= nx * offset * a.invMass
    a.z -= nz * offset * a.invMass
    b.x += nx * offset * b.invMass
    b.z += nz * offset * b.invMass
    const vx = b.vx - a.vx,
      vz = b.vz - a.vz
    const impulse = (Math.max(0, -(vx * nx + vz * nz)) * (1 + Math.min(a.bounce, b.bounce))) / w
    const limit = impulse * Math.sqrt(a.friction * b.friction)
    const tangent = Math.max(-limit, Math.min(limit, (vx * nz - vz * nx) / w))
    const ix = nx * impulse - nz * tangent,
      iz = nz * impulse + nx * tangent
    a.vx -= ix * a.invMass
    a.vz -= iz * a.invMass
    b.vx += ix * b.invMass
    b.vz += iz * b.invMass
    return { a, b, nx, nz, impulse, sensor: false }
  }
  function step(dt) {
    if (!Number.isFinite(dt) || dt < 0) throw new RangeError('Invalid step')
    contacts.length = 0
    let left = dt
    // Stop at the earliest contact and recompute after the impulse. A finite
    // contact budget prevents a pathological pile-up from stalling a frame.
    for (let pass = 0; left > 0 && pass < 24; pass++) {
      let first = Infinity,
        one,
        two
      for (const a of bodies) {
        let past = false
        for (const b of bodies) {
          if (b === a) {
            past = true
            continue
          }
          if (!past || !(a.invMass + b.invMass)) continue
          const dx = (a.vx - b.vx) * left,
            dz = (a.vz - b.vz) * left,
            r = a.r + b.r
          const x = a.x - b.x,
            z = a.z - b.z
          if (Math.abs(x) > r + Math.abs(dx) || Math.abs(z) > r + Math.abs(dz)) continue
          const t = entry(x, z, dx, dz, r)
          if (t >= first || t > 1) continue
          if ((a.sensor || b.sensor) && contacts.some((c) => c.a === a && c.b === b)) continue
          first = t
          one = a
          two = b
        }
      }
      if (!one) {
        advance(left)
        left = 0
        break
      }
      advance(left * first)
      left *= 1 - first
      const contact =
        one.sensor || two.sensor ? { a: one, b: two, sensor: true, impulse: 0 } : resolve(one, two)
      contact.time = dt - left
      contacts.push(contact)
    }
    for (const b of bodies) {
      const pin = b.tether
      if (!pin || !b.invMass) continue
      const x = b.x - pin.x,
        z = b.z - pin.z,
        length = Math.hypot(x, z)
      if (length <= pin.length) continue
      b.x = pin.x + (x * pin.length) / length
      b.z = pin.z + (z * pin.length) / length
      const speed = Math.max(0, x * b.vx + z * b.vz) / (length * length)
      b.vx -= x * speed
      b.vz -= z * speed
    }
    return contacts
  }
  return {
    addBody,
    removeBody(body) {
      return bodies.delete(body)
    },
    applyImpulse(body, x, z) {
      if (!bodies.has(body) || !Number.isFinite(x) || !Number.isFinite(z))
        throw new TypeError('Invalid impulse')
      body.vx += x * body.invMass
      body.vz += z * body.invMass
    },
    raycast(start, end, radius = 0) {
      return castDisc(start, end, bodies, radius)
    },
    step,
    dispose() {
      bodies.clear()
      contacts.length = 0
    },
  }
}

// Isolate mission contracts from pathfinding. Enter each objective with the
// corresponding input, leaving the uninterrupted traversal to travessia.test.
export function perform(g) {
  const o = g.trial.point
  if (g.i === 1) {
    if (!g.mount.rider) {
      const b = g.mount.vehicle
      Object.assign(g.p, { x: b.x, z: b.z + 2.35 })
      g.action('use')
    }
    g.sail((g.mount.vehicle.x - o.x) / 4.8, -1)
    g.trial.tick(1 / 60)
    if (g.mission.itemsDone) g.action('use')
    return
  }
  g.time += 12
  Object.assign(g.p, {
    x: o.x,
    z: o.z,
    energy: 100,
    mana: 100,
    wait: 0,
    shield: false,
    aim: false,
    moving: 0,
  })
  if (g.i === 0) strike(g, o.id ? g.data.origin : 'use')
  if (g.i === 2) strike(g, 'pull')
  if (g.i === 3) {
    strike(g, 'ice')
    strike(g, 'sword')
    finishSword(g)
  }
  if (g.i === 4) {
    if ([1, 4].includes(o.id)) g.action('use')
    else {
      g.p.shield = [0, 6].includes(o.id)
      g.p.aim = o.id === 2
      if (o.id === 3) g.action('dash')
      if (o.id === 5) g.p.y = 1
      g.p.swing = 0
      g.trial.tick(2.1)
      g.p.y = 0
    }
  }
  if (g.i === 5) {
    if (!o.id) g.action('use')
    else {
      Object.assign(g.trial.memory, { x: o.x, z: o.z })
      strike(g, 'heal')
    }
  }
  if (g.i === 6) strike(g, ['fire', 'ice', 'pull', 'ward'][o.id])
  if (g.i === 7) {
    Object.assign(g.p, { aim: true, z: o.z + 2, yaw: 0 })
    // Ritual target is 1.5m above its own terrain, not necessarily at
    // eye height on the generated slope. Aim exactly as ordinary input
    // would; fixed pitch=0 can miss a valid layout's narrow cone.
    g.p.pitch = Math.atan2(g.field.height(o.x, o.z) + 1.5 - g.eye(g.p),
      Math.hypot(o.x - g.p.x, o.z - g.p.z))
    g.trial.tick(1.7)
  }
}

export function strike(g, id) {
  if (id === 'use') return g.action(id)
  if (g.equip(id)) g.action('primary')
}

// Unit fixtures that assert the completed effect advance normal fixed ticks.
// The independent full travel replay never calls this: it still uses one
// ordinary input/physics tick at a time.
export function finishSword(g) {
  for(let i=0;i<24&&g.pendingStrike;i++)g.tick(1/60)
}

import { castDisc, createPhysics, gravity, noise, terrainGrid } from '@travessia/engine'

export const extent = 32
export const kinds = {
  block: 'Bloco',
  ball: 'Esfera física',
  target: 'Alvo',
  platform: 'Plataforma com fundação',
  actor: 'Humano articulado',
  glb: 'Modelo GLB',
}
export const blank = () => ({
  version: 1,
  world: 'travessia-studio',
  relief: 'flat',
  seed: 42,
  amplitude: 3,
  entities: [],
})
const number = (n, min, max) => typeof n === 'number' && n >= min && n <= max
export function validate(doc) {
  if (
    doc?.version !== 1 ||
    doc.world !== 'travessia-studio' ||
    !['flat', 'hills'].includes(doc.relief) ||
    !Number.isInteger(doc.seed) ||
    !number(doc.seed, 0, 2147483647) ||
    !number(doc.amplitude, 0, 8) ||
    !Array.isArray(doc.entities) ||
    doc.entities.length > 120
  )
    throw Error('Mundo inválido. Confira o relevo, a semente e o limite de 120 objetos.')
  const ids = new Set()
  for (const e of doc.entities) {
    if (
      !Number.isSafeInteger(e?.id) ||
      !number(e.id, 1, 2147483647) ||
      ids.has(e.id) ||
      !Object.hasOwn(kinds, e.kind) ||
      !number(e.x, -28, 28) ||
      !number(e.z, -28, 28) ||
      !number(e.y, 0, 16) ||
      !number(e.scale, 0.25, 3) ||
      !number(e.yaw, -360, 360) ||
      typeof e.solid !== 'boolean' ||
      (e.kind === 'glb' && (typeof e.asset !== 'string' || !/^glb-\d+$/.test(e.asset)))
    )
      throw Error('Objeto inválido. Confira posição, escala, rotação e colisão.')
    ids.add(e.id)
  }
  return doc
}

export function makeWorld(doc) {
  const sample = noise(doc.seed)
  const field = terrainGrid(extent, 128, (x, z) =>
    doc.relief === 'flat'
      ? 0
      : doc.amplitude * (sample(x * 0.085, z * 0.085) * 0.8 + sample(x * 0.19, z * 0.19) * 0.2),
  )
  const foundations = new Map()
  const levels = doc.entities
    .filter((e) => e.kind === 'platform')
    .map((e) => [e, field.height(e.x, e.z) + e.y])
  for (const [e, level] of levels) {
    const width = 2 * e.scale
    foundations.set(e.id, field.foundation(e.x, e.z, width, width, level))
  }
  return { field, foundations }
}

function terrainImpact(field, start, end, limit) {
  const dx = end.x - start.x,
    dy = end.y - start.y,
    dz = end.z - start.z
  const point = (t) => ({ x: start.x + dx * t, y: start.y + dy * t, z: start.z + dz * t })
  const solid = ({ x, y, z }) => y <= field.height(x, z) + 0.09
  if (solid(start)) return point(0)
  const parts = Math.max(1, Math.ceil((2 * limit * Math.hypot(dx, dz)) / field.step))
  for (let i = 1; i <= parts; i++) {
    let far = (i * limit) / parts
    if (!solid(point(far))) continue
    let near = ((i - 1) * limit) / parts
    for (let pass = 0; pass < 7; pass++) {
      const middle = (near + far) * 0.5
      if (solid(point(middle))) far = middle
      else near = middle
    }
    return point(far)
  }
  return null
}

export function simulate(doc, { field, foundations }) {
  const physics = createPhysics()
  const bodies = doc.entities.map((entity) => {
    const { id, kind, x, z, y, scale, solid } = entity
    const dynamic = kind === 'ball'
    const r = scale * (kind === 'actor' ? 0.32 : kind === 'platform' ? 1 : 0.5)
    const bottom = foundations.get(id)?.level ?? field.height(x, z)
    const body = { x, z, r, vx: 0, vz: 0 }
    const item = {
      body,
      entity,
      dynamic,
      y: kind === 'platform' ? 0 : y,
      vy: 0,
      bottom,
      height: (kind === 'actor' ? 1.7 : kind === 'platform' ? 0.18 : 1) * scale,
      active: false,
    }
    // The native disc solver works in XZ. Elevated objects are projectile
    // targets, and join the disc simulation when they reach the ground.
    if (solid && item.y === 0) register(item)
    return item
  })
  function register(item) {
    if (!item.active) {
      const { body, dynamic } = item
      item.body = physics.addBody({ ...body, mass: dynamic ? 1 : 0, bounce: 0.55 })
      item.active = true
    }
  }
  const shots = [],
    impacts = []
  let hits = 0,
    contacts = 0,
    lastHit = ''
  const positions = () =>
    bodies.map(({ body, entity, bottom, y }) => ({
      id: entity.id,
      x: body.x,
      z: body.z,
      y: bottom + y,
    }))
  return {
    shots,
    impacts,
    positions,
    colliders() {
      return bodies
        .filter(({ entity }) => entity.solid)
        .map(({ body, bottom, y, height, entity }) => ({
          id: entity.id,
          shape: entity.kind === 'ball' ? 'ball' : undefined,
          ...(entity.kind === 'block' || entity.kind === 'platform'
            ? { halfX: body.r, halfZ: body.r, yaw: entity.kind === 'platform' ? 0 : entity.yaw * Math.PI / 180 }
            : {}),
          walkable: entity.kind === 'block' || entity.kind === 'platform',
          x: body.x,
          z: body.z,
          r: body.r,
          bottom: foundations.has(entity.id) ? bottom - foundations.get(entity.id).height : bottom + y,
          top: bottom + y + height,
        }))
    },
    push(id, x, z) {
      const item = bodies.find(b => b.entity.id === id)
      if (item?.dynamic && item.active) physics.applyImpulse(item.body, x * 0.45, z * 0.45)
    },
    get stats() {
      return { hits, contacts, lastHit }
    },
    impulse(id, x = 6, z = 0) {
      const item = bodies.find((b) => b.entity.id === id)
      if (!item?.dynamic || !item.active)
        throw Error('Selecione uma esfera com colisão apoiada no terreno.')
      physics.applyImpulse(item.body, x, z)
    },
    fire(start, direction, speed, acceleration) {
      if (shots.length >= 100) throw Error('Limite de 100 projéteis em voo.')
      shots.push({
        ...start,
        vx: direction.x * speed,
        vy: direction.y * speed,
        vz: direction.z * speed,
        acceleration,
        age: 0,
      })
    },
    step(dt) {
      for (let i = impacts.length - 1; i >= 0; i--)
        if ((impacts[i].life -= dt) <= 0) impacts.splice(i, 1)
      for (const item of bodies) {
        if (!item.dynamic) continue
        gravity(item, dt)
        if (item.entity.solid && !item.y) register(item)
      }
      contacts += physics.step(dt).length
      for (const b of bodies) {
        if (!b.dynamic) continue
        const { body } = b
        if (Math.abs(body.x) > extent - body.r) {
          body.x = Math.sign(body.x) * (extent - body.r)
          body.vx *= -0.55
        }
        if (Math.abs(body.z) > extent - body.r) {
          body.z = Math.sign(body.z) * (extent - body.r)
          body.vz *= -0.55
        }
        b.bottom = field.height(body.x, body.z)
        body.vx *= Math.exp(-dt * 0.45)
        body.vz *= Math.exp(-dt * 0.45)
      }
      if (!shots.length) return
      const targets = bodies
        .filter((b) => b.entity.solid)
        .map((item) => ({
          x: item.body.x,
          z: item.body.z,
          r: item.body.r,
          item,
        }))
      for (let i = shots.length - 1; i >= 0; i--) {
        const shot = shots[i]
        shot.vy -= shot.acceleration * dt
        const end = { x: shot.x + shot.vx * dt, y: shot.y + shot.vy * dt, z: shot.z + shot.vz * dt }
        const hit = castDisc(shot, end, targets, 0.09, ({ item }) => ({
          min: item.bottom + item.y - 0.09,
          max: item.bottom + item.y + item.height + 0.09,
        }))
        const groundHit = terrainImpact(field, shot, end, hit?.fraction ?? 1)
        if (hit || groundHit) {
          hits++
          if (impacts.length < 100) impacts.push({ ...(groundHit ?? hit), life: 0.24 })
          const item = groundHit ? null : hit.body.item
          lastHit = item ? kinds[item.entity.kind] + ' #' + item.entity.id : 'Terreno'
          if (item?.dynamic && item.active)
            physics.applyImpulse(item.body, shot.vx * 0.12, shot.vz * 0.12)
        }
        if (
          hit ||
          groundHit ||
          (shot.age += dt) > 5 ||
          Math.abs(end.x) > extent ||
          Math.abs(end.z) > extent
        )
          shots.splice(i, 1)
        else Object.assign(shot, end)
      }
    },
  }
}

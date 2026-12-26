import { castDisc, noise, terrainGrid } from '@travessia/engine'
import { rigidStep, rigidWorld } from '@travessia/engine/rigid-bodies'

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
      (e.dynamic !== undefined && (e.kind !== 'block' || typeof e.dynamic !== 'boolean')) ||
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

// A new Play/reset simulation copies authored transforms into one Rapier
// world. No simulation writes back to the document, including impulses.
export function simulate(doc, { field, foundations }) {
  const physics = rigidWorld(field, { extent })
  const bodies = new Map()
  let disposed = false, accumulator = 0
  const live = () => { if (disposed) throw new Error('Simulação encerrada.') }
  try {
    for (const entity of doc.entities) {
      const { id, kind, x, z, y, scale, solid } = entity
      const dynamic = kind === 'ball' || (kind === 'block' && entity.dynamic === true)
      const r = scale * (kind === 'actor' ? 0.32 : kind === 'platform' ? 1 : 0.5)
      const foundation = foundations.get(id)
      const bottom = foundation?.level ?? field.height(x, z) + y
      const height = (kind === 'actor' ? 1.7 : kind === 'platform' ? 0.18 : 1) * scale
      const yaw = (kind === 'platform' ? 0 : entity.yaw) * Math.PI / 180
      const shape = kind === 'ball' ? 'ball' : kind === 'block' || kind === 'platform' ? 'box' : 'cylinder'
      const collisionBottom = foundation ? bottom - foundation.height : bottom
      physics.add({ id, shape, x, y: collisionBottom, z, r, halfX: r, halfZ: r,
        height: bottom + height - collisionBottom, yaw, dynamic, solid, mass: kind === 'block' ? scale ** 3 : 1 })
      bodies.set(id, { entity, dynamic, r, height, bottom, yaw, foundation })
    }
  } catch (error) {
    physics.dispose()
    throw error
  }
  const shots = [], impacts = []
  let hits = 0, contacts = 0, lastHit = ''
  const position = item => item.dynamic ? physics.pose(item.entity.id) :
    { x: item.entity.x, y: item.bottom, z: item.entity.z }
  const positions = () => {
    live()
    return [...bodies.values()].map(item => ({ id: item.entity.id, ...position(item) }))
  }
  function advance() {
    const dt = rigidStep
    for (let i = impacts.length - 1; i >= 0; i--)
      if ((impacts[i].life -= dt) <= 0) impacts.splice(i, 1)
    contacts += physics.step()
    if (!shots.length) return
    // Projectile traversal retains the existing continuous gameplay query,
    // but the target's current pose and resulting impulse use only Rapier.
    const targets = [...bodies.values()].filter(item => item.entity.solid).map(item => ({
      ...position(item), r: item.r, item,
    }))
    for (let i = shots.length - 1; i >= 0; i--) {
      const shot = shots[i]
      shot.vy -= shot.acceleration * dt
      const end = { x: shot.x + shot.vx * dt, y: shot.y + shot.vy * dt, z: shot.z + shot.vz * dt }
      const hit = castDisc(shot, end, targets, 0.09, target => ({
        min: target.y - 0.09, max: target.y + target.item.height + 0.09,
      }))
      const groundHit = terrainImpact(field, shot, end, hit?.fraction ?? 1)
      if (hit || groundHit) {
        hits++
        if (impacts.length < 100) impacts.push({ ...(groundHit ?? hit), life: 0.24 })
        const item = groundHit ? null : hit.body.item
        lastHit = item ? kinds[item.entity.kind] + ' #' + item.entity.id : 'Terreno'
        if (item?.dynamic) physics.impulse(item.entity.id, shot.vx * 0.12, shot.vz * 0.12)
      }
      if (hit || groundHit || (shot.age += dt) > 5 || Math.abs(end.x) > extent || Math.abs(end.z) > extent)
        shots.splice(i, 1)
      else Object.assign(shot, end)
    }
  }
  return {
    shots, impacts, positions,
    colliders() {
      live()
      return [...bodies.values()].filter(({ entity }) => entity.solid).map(item => {
        const { entity, r, height, yaw, foundation } = item
        const { x, y, z } = position(item)
        return {
          id: entity.id, shape: entity.kind === 'ball' ? 'ball' : undefined,
          ...(entity.kind === 'block' || entity.kind === 'platform' ? { halfX: r, halfZ: r, yaw } : {}),
          walkable: entity.kind === 'block' || entity.kind === 'platform', x, z, r,
          bottom: foundation ? y - foundation.height : y, top: y + height,
        }
      })
    },
    push(id, x, z) {
      live()
      if (bodies.get(id)?.dynamic) physics.impulse(id, x * 0.45, z * 0.45)
    },
    get stats() { return { hits, contacts, lastHit } },
    impulse(id, x = 6, z = 0) {
      live()
      if (!physics.supported(id)) throw Error('Selecione um corpo dinâmico com colisão apoiado.')
      physics.impulse(id, x, z)
    },
    fire(start, direction, speed, acceleration) {
      live()
      if (shots.length >= 100) throw Error('Limite de 100 projéteis em voo.')
      shots.push({ ...start, vx: direction.x * speed, vy: direction.y * speed,
        vz: direction.z * speed, acceleration, age: 0 })
    },
    step(dt) {
      live()
      if (!Number.isFinite(dt) || dt < 0) throw new RangeError('Passo de simulação inválido.')
      // Fixed 60 Hz for body, contact and projectile state. At most eight
      // catch-up steps; longer wall-clock stalls discard excess deliberately.
      accumulator = Math.min(accumulator + dt, rigidStep * 8)
      const count = Math.floor((accumulator + 1e-10) / rigidStep)
      accumulator = Math.max(0, accumulator - count * rigidStep)
      for (let i = 0; i < count; i++) advance()
    },
    dispose() {
      if (disposed) return
      disposed = true
      physics.dispose()
      bodies.clear()
      shots.length = impacts.length = 0
    },
  }
}

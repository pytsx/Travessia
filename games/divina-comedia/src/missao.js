import { objectives } from '@travessia/engine'
import { signalNpc } from './npc-memory.js'
import { gameSpec } from '../game.js'
import { names, exit, dist, angle, random, blocked } from './mundo.js'
import { limit } from './relevo.js'
export const waveCapacity = 7
const advance = objectives(gameSpec, {
  collect: state => state.itemsDone,
  decision: state => !state.remaining.some(step => step.type === 'choice'),
  guardian: state => !state.remaining.some(step => step.type === 'boss'),
  exit: () => false,
})

// One stage per landmark, followed by the chapter's decision or boss when applicable.
// Only persisted interactions participate in progression.
export class Mission {
  constructor(game) {
    const { region, items, questNPC, level } = game
    this.game = game
    this.steps = items.map((point) => ({ type: 'item', point, done: () => point.taken }))
    if (questNPC) this.steps.push({ type: 'choice', point: questNPC, done: () => level.heard })
    if (region.boss) {
      this.bossId = game.spawns.findIndex(([kind]) => kind === region.boss)
      if (this.bossId < 0) throw Error('Chefe ausente em ' + region.name)
      this.steps.push({ type: 'boss', done: () => level.dead.includes(this.bossId) })
    }
    if (
      !region.action ||
      items.length < 2 ||
      !region.threats?.length ||
      (region.talk != null && !questNPC)
    )
      throw Error('Missão incompleta: ' + region.name)
    this.refresh()
  }
  refresh() {
    this.remaining = this.steps.filter((step) => !step.done())
    this.completed = this.steps.length - this.remaining.length
    this.itemsDone = !this.remaining.some((step) => step.type === 'item')
    this.stage = gameSpec.quests[0].id
    for (let i = 0; i < gameSpec.quests.length; i++) {
      const next = advance(this.stage, this)
      if (next === this.stage || next == null) break
      this.stage = next
    }
    this.duel = this.stage === 'guardian'
    this.finished = this.stage === 'exit'
    const progress = this.completed / (this.steps.length - 1)
    this.pressure = this.finished
      ? null
      : {
          cap: Math.min(waveCapacity, 2 + this.completed),
          wave: 1 + Math.floor(2 * progress),
          interval: 12 - 8 * progress,
        }
  }
  get target() {
    const g = this.game
    if (this.finished) return exit
    if (this.duel) return g.boss
    if (g.trial && !this.itemsDone) {
      if (g.i === 1 && !g.mount.rider) return g.mount.vehicle
      if (g.trial.memory && dist(g.p, g.trial.memory) > 6) return g.trial.memory
      return this.remaining[0].point
    }
    if (this.itemsDone || g.region.ordered) return this.remaining[0].point
    let best = null,
      d = Infinity
    for (const step of this.remaining)
      if (step.type === 'item') {
        const distance = dist(g.p, step.point)
        if (distance < d) {
          best = step.point
          d = distance
        }
      }
    return best
  }
  get label() {
    const g = this.game
    if (this.finished) return g.region.exit
    const text = this.duel
      ? 'Supere ' + g.region.boss
      : this.itemsDone
        ? (g.mount?.rider ? 'Desembarque · E e fale com ' : 'Fale com ') + names[g.questNPC.face]
        : g.trial?.objective || g.region.prompts?.[this.completed] || g.region.objective
    return 'Etapa ' + (this.completed + 1) + '/' + this.steps.length + ' · ' + text
  }
}

export class Waves {
  constructor(g) {
    this.rng = random(g.seed ^ 0x413d72)
    this.delay = 3
    this.serial = 0
    this.ensureBoss(g)
  }
  ensureBoss(g) {
    if (!g.mission.duel || g.boss) return
    const id = g.mission.bossId
    const [type, x, z] = g.spawns[id]
    const spot = this.location(g, true) ?? { x, z }
    const boss = g.enemy(type, spot.x, spot.z, id)
    boss.yaw = angle(boss, g.p)
    g.mobs.push(boss)
  }
  progress(g) {
    this.ensureBoss(g)
    if (g.mission.finished) {
      for (const m of g.mobs) {if (m.hp > 0) g.sparks(m, 'holy', 9);g.send('audio-stop-emitter',`actor:${m.id}`)}
      g.mobs.length = 0
      g.shots.length = 0
      g.warnings.length = 0
      g.send('toast', 'Passagem aberta · ' + g.region.exit)
    } else this.delay = Math.min(this.delay, 1.25)
  }
  tick(g, dt) {
    const pressure = g.mission.pressure
    if (!pressure) return
    for (let i = g.mobs.length - 1; i >= 0; i--) {
      const m = g.mobs[i]
      if ((m.hp <= 0 && m.fall <= 0) || (!m.boss && dist(g.p, m) > 39)) {
        g.send('audio-stop-emitter',`actor:${m.id}`);g.mobs.splice(i, 1)
      }
    }
    this.delay -= dt
    if (this.delay > 0) return
    const count = Math.min(pressure.wave, pressure.cap - g.mobs.length)
    if (count <= 0) {
      this.delay = 0.75
      return
    }
    let spawned = 0
    for (let j = 0; j < count; j++) {
      const types = g.region.threats
      const type = types[this.serial % types.length]
      const spot = this.location(g, false)
      if (!spot) break
      const m = g.enemy(type, spot.x, spot.z, 100 + this.serial++)
      signalNpc(m,g.time,g.p)
      m.wait = 1.35
      m.yaw = angle(m, g.p)
      g.mobs.push(m)
      g.sparks(m, 'fire', 16)
      spawned++
    }
    this.delay = spawned ? pressure.interval : 1
  }
  location(g, boss) {
    const { field, p, obstacles } = g
    const toward = boss ? p.yaw : angle(p, g.target)
    for (let k = 0; k < 36; k++) {
      const a = toward + (this.rng() - 0.5) * (k < 12 ? 2.1 : 2 * Math.PI)
      const distance = (boss ? 11 : 9) + this.rng() * 5
      const x = p.x + Math.sin(a) * distance,
        z = p.z - Math.cos(a) * distance
      if (
        Math.max(Math.abs(x), Math.abs(z)) > limit - 2 ||
        field.depth(x, z) > 0.08 ||
        field.bridge(x, z)
      )
        continue
      const point = { x, z }
      if (boss && blocked(obstacles, p, point, 0.6)) continue
      if (
        blocked(obstacles, point, point, 1.2) ||
        g.friends.some((m) => dist(point, m) < 3) ||
        g.mobs.some((m) => dist(point, m) < 2.6) ||
        g.items.some((m) => dist(point, m) < 2.5) ||
        dist(point, exit) < 4
      )
        continue
      if (
        Math.abs(field.height(x - 1, z) - field.height(x + 1, z)) > 1.4 ||
        Math.abs(field.height(x, z - 1) - field.height(x, z + 1)) > 1.4
      )
        continue
      return point
    }
  }
}

import { createObjectiveRun, createEncounterScheduler, sampleEncounterPosition } from '@travessia/engine'
import { signalNpc } from './npc-memory.js'
import {bindCampaignPatrol} from './campaign-patrol.js'
import { gameSpec } from '../game.js'
import { names, exit, dist, angle, random, blocked } from './mundo.js'
import { limit } from './relevo.js'
import {arena,nearbyCopy} from './open-field.js'
export const waveCapacity = 7
const conditions = Object.freeze({
  collect: state => state.itemsDone,
  decision: state => !state.remaining.some(step => step.type === 'choice'),
  guardian: state => !state.remaining.some(step => step.type === 'boss'),
  exit: () => false,
})

// One stage per landmark, followed by the chapter's decision or boss when applicable.
// Only persisted interactions participate in progression.
export class Mission {
  #objectiveRun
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
    // The save facts are authoritative, not an additional irreversible run.
    // Rebuild the accepted prefix on every refresh, including a rollback or
    // restored/custom chapter. No transitions/rewards are replayed to the game.
    this.#objectiveRun = createObjectiveRun(gameSpec, conditions, {
      visit: 'chapter-' + this.game.i + '-' + this.game.seed,
    })
    while (this.#objectiveRun.step(this)) {}
    this.stage = this.#objectiveRun.current ?? this.#objectiveRun.lastCompleted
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
  get objectiveState() { return this.#objectiveRun.snapshot() }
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
  #scheduler
  constructor(g) {
    this.rng = random(g.seed ^ 0x413d72)
    this.#scheduler = createEncounterScheduler({ initialDelay: g.open?18:3, saturatedDelay: 0.75, retryDelay: 1 })
    this.ensureBoss(g)
  }
  get delay() { return this.#scheduler.delay }
  get serial() { return this.#scheduler.serial }
  ensureBoss(g) {
    if(g.open){
      const site=nearbyCopy(g.p,arena)
      if(g.open.completed||g.open.invocation||g.boss||dist(g.p,site)>31)return
      const boss=g.enemy(g.region.boss,site.x,site.z,g.mission.bossId)
      boss.yaw=angle(boss,g.p)
      g.mobs.push(boss)
      return
    }
    if (!g.mission.duel || g.boss) return
    const id = g.mission.bossId
    const [type, x, z] = g.spawns[id]
    const spot = this.location(g, true,g.region.anchored?.[id]?{x,z}:null) ?? { x, z }
    const boss = g.enemy(type, spot.x, spot.z, id)
    boss.yaw = angle(boss, g.p)
    g.mobs.push(boss)
  }
  progress(g) {
    if(g.open){
      if(g.open.completed&&!g.level.victory){
        g.level.victory=true
        g.send('toast',g.i===7?'O véu se abriu · A jornada continua':'Guardião vencido · '+(g.open.sealed?'Ponte aberta':'Forje o selo da região'))
      }
      return
    }
    this.ensureBoss(g)
    if (g.mission.finished) {
      for (const m of g.mobs) {if (m.hp > 0) g.sparks(m, 'holy', 9);g.send('audio-stop-emitter',`actor:${m.id}`)}
      g.mobs.length = 0
      g.shots.length = 0
      g.warnings.length = 0
      g.send('toast', 'Passagem aberta · ' + g.region.exit)
    } else this.#scheduler.advanceSoon(1.25)
  }
  tick(g, dt) {
    if(g.open)this.ensureBoss(g)
    this.#scheduler.tick(dt, g.open?.pressure??g.mission.pressure, {
      actors: g.mobs,
      expired: m => (m.hp <= 0 && m.fall <= 0) || (!m.boss && dist(g.p, m) > 39) ||
        (g.open && m.boss && dist(g.p,nearbyCopy(g.p,arena))>45),
      remove: (i, m) => {
        if(g.open&&m.boss&&m.hp>0)m.duel.cancel(g,m)
        g.send('audio-stop-emitter',`actor:${m.id}`); g.mobs.splice(i, 1)
      },
      create: serial => {
        const types = g.region.threats
        // Fixed encounters lead the wave, in author order. The scheduler,
        // perception and clearance checks are still owned by the campaign.
        const anchors=g.spawns.filter((v,i)=>g.region.anchored?.[i]&&v[0]!==g.region.boss)
        const slot=anchors[serial]
        const type = slot?.[0]??types[(serial-anchors.length) % types.length]
        const spot = this.location(g, false,slot?{x:slot[1],z:slot[2]}:null)
        if (!spot) return false
        const m = g.enemy(type, spot.x, spot.z, 100 + serial)
        // Retain the encounter dispatch for an active/noisy arrival. An
        // observing or sneaking player can see the first Aqueronte sentry
        // patrol before perception, and it resumes its route after contact.
        // Other reinforcement quotas, alerts and combat remain unchanged.
        const stationed=!g.open&&serial===0&&bindCampaignPatrol(g,m)
        const activeArrival=g.p.moving>2||g.p.cast>0||g.p.swing>0||g.p.dash>0
        if(!stationed||activeArrival){signalNpc(m,g.time,g.p);m.yaw=angle(m,g.p)}
        m.wait = 1.35
        g.mobs.push(m)
        g.sparks(m, 'fire', 16)
        return true
      },
    })
  }
  location(g, boss, preferred=null) {
    const { field, p, obstacles } = g
    const toward = boss||g.open ? p.yaw : angle(p, g.target)
    return sampleEncounterPosition(preferred?37:36, k => {
      if(preferred&&k===0&&dist(preferred,p)>3&&dist(preferred,p)<34)return preferred
      const a = toward + (this.rng() - 0.5) * (k < 12 ? 2.1 : 2 * Math.PI)
      const distance = (boss ? 11 : 9) + this.rng() * 5
      return { x: p.x + Math.sin(a) * distance, z: p.z - Math.cos(a) * distance }
    }, point => {
      const { x, z } = point
      if (
        (!g.open&&Math.max(Math.abs(x), Math.abs(z)) > limit - 2) ||
        (g.open&&g.open.sites.some(site=>dist(site,point)<5)) ||
        field.depth(x, z) > 0.08 ||
        field.bridge(x, z)
      )
        return false
      if (boss && blocked(obstacles, p, point, 0.6)) return false
      if (
        blocked(obstacles, point, point, 1.2) ||
        g.friends.some((m) => dist(point, m) < 3) ||
        g.mobs.some((m) => dist(point, m) < 2.6) ||
        g.items.some((m) => dist(point, m) < 2.5) ||
        dist(point, exit) < 4
      )
        return false
      if (
        Math.abs(field.height(x - 1, z) - field.height(x + 1, z)) > 1.4 ||
        Math.abs(field.height(x, z - 1) - field.height(x, z + 1)) > 1.4
      )
        return false
      return true
    })
  }
}

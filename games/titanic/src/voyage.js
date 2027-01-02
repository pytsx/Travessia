import { planarWorld } from '@travessia/engine/rigid-bodies'
import { bindSwimmer, contextualBoat, swimIntent } from './boat-response.js'
import { gameSpec } from '../game.js'
import { embedded } from '@travessia/engine/scene'
import { schema, stations } from '../schema.js'
const custom = embedded(schema)
import { monitor } from '@travessia/engine'
import {
  createObjectiveRun,
  createAgentBrain,
  createPerceptionScheduler,
  agentIntent,
  environment,
  turn,
  separateCapsule,
  buoyancy,
  generateWorld,
  worldClimate,
  clamp,
  dist,
  angle,
  moveBody,
  blocked,
  spawnCharacter,
  indexObstacles,
} from '@travessia/engine'

const objectives = Object.freeze({
  rescue: game => game.pending.length === 0,
  dock: game => game.transfer === 1,
})
const world = generateWorld({ ...gameSpec.world, ...custom?.terrain })
export const ocean = world.water
export const limit = custom?.mission.duration ?? gameSpec.rules.duration
const { bounds } = world
export const liner = world.structures.find(o => o.asset === 'liner')
export const ice = (custom ?? schema.initial()).entities
  .filter((e) => e.kind === 'ice')
  .map(({ x, z, size: r }) => ({ x, z, r }))
export const refuge = { ...world.structures.find(o => o.asset === 'refuge'), name: 'Navio de apoio' }
export const support = { x: refuge.x + refuge.offsetX, z: refuge.z }
// Immutable rescue locations. Each run owns the nine independent swimmers.
export const pickupRadius = gameSpec.rules.pickupRadius
function swimmers(contextual) {
  return stations.map(([x, z, name], id) => {
    const pos = custom?.entities.find((e) => e.id === 's' + id)
    if (pos) {
      x = pos.x
      z = pos.z
    }
    const survivor={
      ...spawnCharacter(gameSpec, { x, z }),
      id,
      homeX: x,
      homeZ: z,
      name,
      senses:{mode:'idle',point:{x:0,z:0}},
      seat: -1,
      signal: name + ' está na água. Siga o sinal vermelho.',
    }
    // Ephemeral controller functions are not entity data or save fields.
    Object.defineProperty(survivor,'brain',{value:createAgentBrain({range:24,halfAngle:Math.PI,memory:1.2}),writable:true})
    if(contextual)bindSwimmer(survivor)
    return survivor
  })
}
// A swimmer uses the same permanent planar obstacle authority as the boat.
// Keep the exact unconstrained trajectory; only a blocked displacement
// enters the existing swept/substep resolver. No new water or terrain owner.
function moveSwimmer(p,x,z) {
  const target={x,z}
  if(Math.abs(x)+p.r<=bounds.x&&Math.abs(z)+p.r<=bounds.z&&!blocked(obstacles,p,target,p.r)){
    p.x=x;p.z=z;return true
  }else{
    const next={x:p.x,z:p.z,r:p.r}
    moveBody(obstacles,next,x-p.x,z-p.z,bounds)
    // A crowded contact can have no admissible solution from this step.
    // Retain the last valid position rather than move into another solid.
    if(!blocked(obstacles,next,next,Math.max(0,p.r-1e-9))){
      p.x=next.x;p.z=next.z
    }
  }
  return false
}
// Keep the existing hull capsule rule, but never let its correction cross
// a permanent ice/hull obstacle. A bounded recheck uses only both existing
// authorities; no geometric relocation or unbounded push.
function separateSwimmer(p,b) {
  for(let i=0;i<64;i++){
    const target={x:p.x,z:p.z}
    if(!separateCapsule(target,b,1.88,1.49))return
    const x=p.x,z=p.z
    if(moveSwimmer(p,target.x,target.z)||p.x===x&&p.z===z)return
  }
}
// Keep a swimmer clear of the moving hull, including its long bow.
function drift(p, b, t, dt, haul, sample) {
  const dx =
    (p.homeX - p.x) * 0.34 + 0.14 * Math.sin(t * 0.58 + p.id * 3) + 0.06 * Math.cos(t * 1.12)
  const dz = (p.homeZ - p.z) * 0.34 + 0.15 * Math.cos(t * 0.7 + p.id)
  moveSwimmer(p,p.x+dx*dt,p.z+dz*dt)
  // Maritime visibility keeps its existing all-around, unobstructed
  // observation policy; boat noise is a semantic event, never audio volume.
  const observation=sample?p.brain.observe(t,p,b,{sourceId:'rescue-boat',clear:()=>true,noise:Math.abs(b.speed)>3?33:0}):p.brain.read(t)
  p.senses.mode=observation.mode
  if(observation.point)Object.assign(p.senses.point,observation.point)
  const distance=observation.mode==='idle'?Infinity:dist(p,b)
  const active=!haul&&observation.mode==='track'&&distance<11
  const response=p.response?swimIntent(p,b,observation,active):null
  if (observation.mode !== 'idle') {
    const bearing = angle(p, observation.point)
    p.yaw += turn(p.yaw, bearing) * (1 - Math.exp(-dt * 4))
    // Swim toward a slow boat, away from a fast hull. The line takes over
    // at pickup, so perception cannot pull a swimmer through the gunwale.
    const intent=response??agentIntent(observation,{follow:active,withdraw:active&&Math.abs(b.speed)>3.5})
    if(intent.action==='follow'||intent.action==='retreat'){
      const speed=intent.action==='retreat'?-.55:distance>4.5?.3:0
      moveSwimmer(p,p.x+Math.sin(bearing)*speed*dt,p.z-Math.cos(bearing)*speed*dt)
    }
  } else p.yaw += turn(p.yaw, Math.sin(0.5 * t + p.id) * 0.8) * (1 - Math.exp(-dt))
  // When the line is taut the swimmer rounds the bow and reaches the gunwale.
  if (haul) {
    const s = Math.sin(b.yaw),
      c = Math.cos(b.yaw)
    const side = (p.x - b.x) * c + (p.z - b.z) * s >= 0 ? 1 : -1
    const k = 1 - Math.exp(-dt * 2.1)
    moveSwimmer(p,p.x+(b.x+side*1.52*c-.55*s-p.x)*k,p.z+(b.z+side*1.52*s+.55*c-p.z)*k)
  }
  separateSwimmer(p,b)
}
export const obstacles = ice.slice()
for (let i = -66; i <= 66; i += 3)
  obstacles.push({ x: liner.x + i, z: liner.z, r: Math.min(9, 2 + (66 - Math.abs(i)) * 0.27) })
for (let j = -10; j <= 10; j += 4) obstacles.push({ x: support.x, z: support.z + j, r: 3 })
indexObstacles(obstacles, Math.max(bounds.x, bounds.z))
export class Voyage {
  #objectiveRun
  constructor(training = false, {contextual = contextualBoat} = {}) {
    this.training = training
    this.boat = { ...gameSpec.rules.start, yaw: 0, r: 1.7, speed: 0, rudder: 0 }
    this.time = 0
    this.environment = environment({ surface: () => 'water', capacity: gameSpec.budgets.particles })
    this.lastSplash = this.lastImpact = -Infinity
    this.climate = worldClimate(world.spec)
    this.physics = planarWorld(obstacles, bounds)
    this.hull = [-1.8, 0, 1.8].map(() => this.physics.addBody({ ...gameSpec.rules.start, r: 1.16, mass: 0 }))
    this.debris = [
      [-5, 55],
      [2, 58],
      [6, 49],
      [-15, 40],
      [-11, 28],
      [31, 3],
      [-53, 8],
      [-62, -13],
    ].map(([x, z]) =>
      this.physics.addBody({ x, z, r: 0.49, mass: gameSpec.rules.cargoMass, bounce: 0.16, friction: 0.45 }),
    )
    this.integrity = 100
    this.cooldown = 0
    this.survivors = swimmers(contextual)
    this.sensoryScheduler=createPerceptionScheduler({budget:64})
    this.#objectiveRun = createObjectiveRun(gameSpec, objectives, { visit: 'voyage' })
    this.pending = this.survivors.slice()
    this.target = this.pending[custom ? Number(custom.mission.first.slice(1)) : 0]
    this.pose = ocean.float(this.boat, 0, 6, 2.3)
    this.people = 0
    this.transfer = 0
    this.state = 'play'
    this.log(this.target.signal, 6)
  }
  log(message, seconds = 4) {
    this.message = message
    this.until = this.time + seconds
  }
  // Keep the historic quest label on a completed voyage ('dock').
  get quest() { return this.#objectiveRun.current ?? this.#objectiveRun.lastCompleted }
  get objectiveState() { return this.#objectiveRun.snapshot() }
  get range() {
    return dist(this.boat, this.target)
  }
  get bearing() {
    return angle(this.boat, this.target)
  }
  get docking() {
    // The existing permanent navigation solids also constrain the rescue
    // line. Never start/pay a haul through ice or a hull. The refuge has
    // its own existing docking zone, not a swimmer on the far side.
    return this.range < (this.pending.length ? pickupRadius : gameSpec.rules.dockRadius) && Math.abs(this.boat.speed) <= gameSpec.rules.speedLimit &&
      (!this.pending.length || !blocked(obstacles,this.boat,this.target,this.target.r))
  }
  get sinking() {
    return this.training ? 0.08 : Math.min(1, this.time / limit)
  }
  select() {
    if (this.pending.length < 2 || this.state !== 'play') return
    this.target = this.pending[(this.pending.indexOf(this.target) + 1) % this.pending.length]
    this.transfer = 0
    this.log(this.target.signal)
  }
  driftCargo(x, z, yaw, dt) {
    if (dt <= 0) return
    const b = this.boat
    // Three swept sections follow the actual, obstacle-corrected hull.
    for (let i = 0; i < this.hull.length; i++) {
      const part = this.hull[i],
        offset = (i - 1) * 1.8
      part.x = x + offset * Math.sin(yaw)
      part.z = z - offset * Math.cos(yaw)
      part.vx = (b.x + offset * Math.sin(b.yaw) - part.x) / dt
      part.vz = (b.z - offset * Math.cos(b.yaw) - part.z) / dt
    }
    const drag = Math.exp(-1.7 * dt)
    for (const item of this.debris) {
      item.vx = item.vx * drag + 0.09 * Math.sin(this.time + item.z) * dt
      item.vz = item.vz * drag + 0.08 * Math.cos(this.time + item.x) * dt
    }
    for (const contact of this.physics.step(dt)) {
      if (!contact.a.invMass) {
        if (contact.impulse > 2 && this.time - this.lastImpact > 0.18) {
          this.splash(contact.b.x, contact.b.z, 1.6)
          this.lastImpact = this.time
        }
        const recoil = contact.impulse / (910 + this.people * 65)
        b.speed -= Math.sign(b.speed) * Math.min(Math.abs(b.speed), recoil)
      }
    }
  }
  splash(x, z, amount) {
    this.lastSplash = this.time
    this.spray = { x, z, y: ocean.at(x, z, this.time, this.climate.state.swell) }
    this.environment.react({ type: 'splash', at: this.spray, amount })
  }
  tick(dt, { power = 0, helm = 0, brake = false, assist = false } = {}) {
    if (this.state !== 'play') return false
    this.time += dt
    this.climate.update(this.time)
    this.environment.update(dt, this.climate.state.rain)
    monitor.mark('clima e ambiente')
    if (!this.training && this.time >= limit) {
      this.state = 'timeout'
      return false
    }
    const b = this.boat
    this.cooldown = Math.max(0, this.cooldown - dt)
    const fromX = b.x,
      fromZ = b.z,
      fromYaw = b.yaw
    const throttle = brake ? 0 : power > 0 ? 10.5 * power : 4 * power
    b.speed += (throttle - b.speed) * (1 - Math.exp(-dt * (brake ? 3.1 : power ? 0.79 : 0.39)))
    b.rudder += (helm - b.rudder) * (1 - Math.exp(-dt * 5.7))
    b.yaw += b.rudder * dt * (0.94 - 0.033 * Math.abs(b.speed))
    const dx = Math.sin(b.yaw) * b.speed * dt,
      dz = -Math.cos(b.yaw) * b.speed * dt
    const x = b.x + dx,
      z = b.z + dz
    moveBody(obstacles, b, dx, dz, bounds)
    if (Math.abs(b.speed) > 2.5 && this.time - this.lastSplash > 0.26) {
      const offset = Math.sign(b.speed) * 2.9
      this.splash(
        b.x + offset * Math.sin(b.yaw),
        b.z - offset * Math.cos(b.yaw),
        Math.min(1.4, Math.abs(b.speed) / 5),
      )
    }
    const impact = Math.hypot(x - b.x, z - b.z) / dt
    if (impact > 0.05) {
      if (impact > 3.5 && !this.cooldown && !this.training) {
        this.integrity = Math.max(0, this.integrity - Math.round(impact * 3.5))
        this.cooldown = 1.6
        this.log('Impacto no casco. Use a ré para se afastar.')
        if (this.integrity === 0) {
          this.state = 'wreck'
          return false
        }
      }
      b.speed *= Math.max(0.12, 1 - impact / (Math.abs(b.speed) + 0.01))
    }
    this.driftCargo(fromX, fromZ, fromYaw, dt)
    monitor.mark('física e carga')
    buoyancy(
      this.pose,
      ocean,
      b,
      this.time,
      dt,
      6,
      2.3,
      9 - this.people * 0.25,
      this.people * 0.012,
      this.climate.state.swell,
    )
    const hauling = assist && this.docking
    const samples=this.sensoryScheduler.select(this.time,this.pending.map(p=>({id:String(p.id),dueAt:p.brain.next})))
    for (const p of this.pending) drift(p,b,this.time,dt,hauling&&this.target===p,samples.has(String(p.id)))
    this.transfer = this.docking && assist ? Math.min(1, this.transfer + dt / gameSpec.rules.transferSeconds + 1e-12) : 0
    if (this.transfer === 1) {
      if (this.#objectiveRun.step(this)?.to === null) {
        this.state = 'won'
        return false
      }
      const saved = this.target.name
      if(this.target.response){this.target.response.dispose();delete this.target.response}
      this.target.seat = this.people++
      this.target.boarded = this.time
      this.pending = this.pending.filter((g) => g !== this.target)
      this.#objectiveRun.step(this)
      this.target = this.pending.slice().sort((a, c) => dist(b, a) - dist(b, c))[0] ?? refuge
      this.transfer = 0
      this.log(
        this.pending.length
          ? saved + ' a bordo. ' + this.target.signal
          : 'Todos a bordo! Siga a luz verde do navio de apoio.',
        6,
      )
    }
    return true
  }
}

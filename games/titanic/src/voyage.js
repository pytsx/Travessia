import { clamp, dist, angle, moveBody, waves, indexObstacles } from '@travessia/engine'

export const ocean = waves([
  [0.198, 0.124, 1.36, 0.32],
  [-0.31, 0.24, 1.73, 0.19],
  [0.68, -0.27, 2.65, 0.083],
  [0.41, 1.11, 3.23, 0.041],
])
export const limit = 240
const bounds = { x: 132, z: 114 }
export const liner = { x: -17, z: -29 }
export const ice = [
  [-41, 9, 5],
  [7, 10, 4.3],
  [18, 40, 4.8],
  [-52, 55, 6],
  [-76, 28, 3.5],
  [-12, -1, 2.7],
  [79, -24, 18],
  [-107, -42, 13],
  [90, 50, 11],
  [-18, 88, 3],
  [19, -89, 12],
  [-91, 90, 8],
  [59, 22, 4],
  [-111, 14, 7],
].map(([x, z, r]) => ({ x, z, r }))
const refuge = { x: -96, z: 57, name: 'Navio de apoio' }
const groups = [
  {
    x: -18,
    z: 34,
    name: 'Bote 04',
    people: 3,
    signal: 'Há três pessoas aqui. Procure a luz vermelha.',
  },
  { x: 39, z: -3, name: 'Bote 11', people: 2, signal: 'Estamos perto da proa. Cuidado com o gelo!' },
  { x: -67, z: -3, name: 'Bote 08', people: 4, signal: 'Quatro a bordo. Nosso remo quebrou.' },
]
const obstacles = ice.slice()
for (let i = -66; i <= 66; i += 3)
  obstacles.push({ x: liner.x + i, z: liner.z, r: Math.min(9, 2 + (66 - Math.abs(i)) * 0.27) })
for (let j = -10; j <= 10; j += 4) obstacles.push({ x: refuge.x - 7, z: refuge.z + j, r: 3 })
indexObstacles(obstacles, Math.max(bounds.x, bounds.z))
export class Voyage {
  constructor(training = false) {
    this.training = training
    this.boat = { x: 0, z: 72, yaw: 0, r: 1.7, speed: 0, rudder: 0 }
    this.time = 0
    this.integrity = 100
    this.cooldown = 0
    this.pending = groups.slice()
    this.target = groups[0]
    this.people = 0
    this.transfer = 0
    this.state = 'play'
    this.log(this.target.signal, 6)
  }
  log(message, seconds = 4) {
    this.message = message
    this.until = this.time + seconds
  }
  get range() {
    return dist(this.boat, this.target)
  }
  get bearing() {
    return angle(this.boat, this.target)
  }
  get docking() {
    return this.range < 10 && Math.abs(this.boat.speed) <= 2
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
  tick(dt, { power = 0, helm = 0, brake = false, assist = false } = {}) {
    if (this.state !== 'play') return false
    this.time += dt
    if (!this.training && this.time >= limit) {
      this.state = 'timeout'
      return false
    }
    const b = this.boat
    this.cooldown = Math.max(0, this.cooldown - dt)
    const throttle = brake ? 0 : power > 0 ? 10.5 : power < 0 ? -4 : 0
    b.speed += (throttle - b.speed) * (1 - Math.exp(-dt * (brake ? 3.1 : power ? 0.79 : 0.39)))
    b.rudder += (helm - b.rudder) * (1 - Math.exp(-dt * 5.7))
    b.yaw += b.rudder * dt * (0.94 - 0.033 * Math.abs(b.speed))
    const dx = Math.sin(b.yaw) * b.speed * dt,
      dz = -Math.cos(b.yaw) * b.speed * dt
    const x = b.x + dx,
      z = b.z + dz
    moveBody(obstacles, b, dx, dz, bounds)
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
    this.transfer = this.docking && assist ? Math.min(1, this.transfer + dt / 2) : 0
    if (this.transfer === 1) {
      if (!this.pending.length) {
        this.state = 'won'
        return false
      }
      const saved = this.target.people
      this.people += saved
      this.pending = this.pending.filter((g) => g !== this.target)
      this.target = this.pending.slice().sort((a, c) => dist(b, a) - dist(b, c))[0] ?? refuge
      this.transfer = 0
      this.log(
        this.pending.length
          ? saved + ' pessoas resgatadas. ' + this.target.signal
          : 'Todos a bordo! Siga a luz verde do navio de apoio.',
        6,
      )
    }
    return true
  }
}

import { Duel } from './duelo.js'
import { angle, dist, turn } from './mundo.js'

// Original personifications of the trials, separate from the speaking cast.
import {guardians} from './adventure-content.js'
export {guardians}
export class Guardian extends Duel {
  constructor(kind) {
    super(kind)
    this.spec = guardians[kind]
    this.stages = this.spec.phases
    this.focus = 0
  }
  // Only the old duels need placeable devices.
  place() {}
  enter(g, b) {
    super.enter(g, b)
    this.next = g.time + (b.phase === 1 ? 0.8 : 1)
  }
  cancel(g, b) {
    super.cancel(g, b)
    this.cast = null
    this.run = null
    this.focus = 0
  }
  hit(g, b, amount, kind, combo) {
    if (!this.started) this.enter(g, b)
    if (this.exposed > g.time) return amount * 1.45
    if (
      (b.kind === 'Minos' && combo === 'cut') ||
      (b.kind === 'Peso da Soberba' && combo === 'conduction') ||
      (b.kind === 'Remo de Caronte' && combo === 'return')
    ) {
      this.breakGuard(g, b, 'Selo partido', 2.6)
      return amount * 2
    }
    if (b.kind === 'Peso da Soberba' && kind === 'espada') return amount * 0.72
    return amount
  }
  plan(g, b) {
    const p = g.p,
      phase = b.phase
    const a = angle(b, p),
      dx = Math.sin(a),
      dz = -Math.cos(a)
    this.turn++
    b.yaw = a
    this.cast = { at: g.time + 1.35, dx, dz, x: p.x, z: p.z }
    this.next = g.time + 5.7 - phase * 0.55
    b.wind = 0
    b.wait = 1.8
    g.fx('roar', 0.54, 0.73 + phase * 0.12, b)
    const mark = (x, z, r, delay = 0) =>
      g.warnings.push({
        x,
        z,
        r,
        life: 1.35 + delay,
        from: b,
        judgment: true,
        colour: b.tint,
        delay,
      })
    switch (b.kind) {
      case 'Fome da Loba':
        for (let i = 0; i <= phase; i++)
          mark(p.x - dx * i * 1.8, p.z - dz * i * 1.8, 1.04, phase === 3 ? 0.45 : 0)
        break
      case 'Minos':
        for (let i = 0; i < phase; i++)
          mark(
            p.x + dz * (i === 1 ? 3 : i === 2 ? -3 : 0),
            p.z - dx * (i === 1 ? 3 : i === 2 ? -3 : 0),
            1.85,
            i * 0.42,
          )
        break
      case 'Peso da Soberba':
        mark(b.x, b.z, 3.4 + phase * 0.55)
        if (phase >= 2) mark(p.x, p.z, 2.65, phase === 3 ? 0.82 : 0.42)
        break
      case 'Dragão do Lete':
        for (let i = -1; i < phase; i++)
          mark(p.x + dx * i * 2, p.z + dz * i * 2, 1.6, (i + 1) * 0.36)
        break
    }
  }
  tick(g, b, dt) {
    const p = g.p,
      c = this.cast
    if (this.run) {
      const run = this.run,
        step = Math.min(dt, run.left)
      b.x+=run.dx*step*18
      b.z+=run.dz*step*18
      b.moving = 18
      b.cycle += step * 14
      if (!run.hit && dist(p, b) < 1.75 && g.canSee(b, p)) {
        run.hit = true
        g.hurt(b, 16)
      }
      if ((run.left -= dt) <= 0) {
        this.run = null
        if (!run.hit) this.breakGuard(g, b, 'Bote evitado', 1.7)
      }
    }
    if (!c) return
    b.yaw = Math.atan2(c.dx, -c.dz)
    const visible = g.canSee(b, p)
    if (b.kind === 'Véu do Indizível') {
      this.focus = visible && p.aim && g.aim(21, 0.11, true) === b ? this.focus + dt : 0
      if (this.focus >= 0.74) {
        this.breakGuard(g, b, 'Contemplação', 2.8)
        g.damage(b, 80, 'magia')
        return
      }
    }
    if (g.time < c.at) return
    this.cast = null
    this.focus = 0
    b.swing = 0.45
    const phase = b.phase
    const fan = (count, spread) => {
      if (visible) for (let i = -count; i <= count; i++) g.shoot(b, p, 'enemy', 14, i * spread)
    }
    switch (b.kind) {
      case 'Fome da Loba':
        this.run = { ...c, left: Math.min(dist(b, c) + 1, 5 + phase * 3) / 18 }
        break
      case 'Remo de Caronte':
        if (visible && phase > 1 && !p.shield && p.dash <= 0)
          p.push = { x: -c.dx * phase, z: -c.dz * phase, left: 0.32 }
        fan(phase - 1, 0.29)
        break
      case 'Minos':
        if (visible && dist(p, b) < 4.6 && p.y < 0.72) g.hurt(b, 9 + phase * 3)
        break
      case 'Peso da Soberba':
        g.fx('burst', 0.9, 0.62, b)
        b.stun = 0.85
        break
      case 'Dragão do Lete':
        if (visible && dist(c, p) < 3 && !(p.wardUntil > g.time) && p.dash <= 0) {
          p.mana = Math.max(0, p.mana - 6 * phase)
          b.hp = Math.min((b.max * (4 - phase)) / 3, b.hp + 9 * phase)
        }
        break
      case 'Véu do Indizível':
        fan(phase, 0.21)
    }
  }
  hint(g, b) {
    if (this.exposed > g.time) return super.hint(g, b)
    if (this.focus) return 'Contemplação · ' + Math.floor((100 * this.focus) / 0.74) + '%'
    return this.spec.cue
  }
}

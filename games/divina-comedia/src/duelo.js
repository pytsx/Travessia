import { angle, dist, blocked } from './mundo.js'
import { limit } from './relevo.js'
import { memory } from './memoria.js'
import { gifts } from './dons.js'

const ice = [
  ['O lago desperta', 'O gelo vai ceder. Saia das fissuras e devolva o frio com fogo.'],
  ['A couraça', 'Use o grilhão de ouro! A corrente também prende quem a forjou.'],
  ['O último degelo', 'Duas ondas! Salte a primeira e esquive da segunda.'],
]
const echo = [
  ['A voz roubada', null],
  ['Galeria de espelhos', 'Vire um espelho antes que ele repita o disparo.'],
  ['O nome verdadeiro', 'Ele copia seu último dom. Prenda o reflexo e conduza um raio pelo laço.'],
]

// Transient encounter state belongs to the living actor, never the chapter save.
export class Duel {
  constructor(kind) {
    this.frost = kind === 'Carcereiro'
    this.stages = this.frost ? ice : echo
    this.nodes = []
    this.rings = []
    this.exposed = 0
    this.next = 0
    this.turn = 0
    this.started = false
    this.pending = null
    this.reprise = 'fire'
  }
  enter(g, b) {
    this.started = true
    this.turn = 0
    this.exposed = 0
    b.wind = b.swing = 0
    b.wait = 1
    b.tint = this.spec?.tint ?? (this.frost ? 'ice' : 'ward')
    const [, line] = this.stages[b.phase - 1]
    if (b.phase > 1) {
      this.cancel(g, b)
      this.nodes.length = 0
      b.speed *= 1.13
      b.stun = 1
      b.frozenUntil = b.boundUntil = 0
      this.place(g, b)
      g.fx('roar', 0.85, this.frost ? 0.8 : 1.18, b)
      g.sparks(b, b.tint, 55)
    }
    g.say(line ?? memory(g.data, 'echo'), line ? g.guide.face : 5, true)
    this.next = g.time + (b.phase === 1 ? 1.7 : 1)
  }
  // Place two usable devices near the current duel, even on a resumed map.
  place(g, b) {
    const p = g.p,
      heading = angle(p, b)
    for (const sign of [-1, 1]) {
      for (let i = 0; i < 33; i++) {
        const a = heading + sign * (0.53 + Math.floor(i / 3) * 0.56),
          r = 4.8 - (i % 3) * 0.85
        const q = {
          x: p.x + Math.sin(a) * r,
          z: p.z - Math.cos(a) * r,
          kind: 'device',
          used: false,
        }
        if (
          (!g.open && Math.max(Math.abs(q.x), Math.abs(q.z)) > limit - 1) ||
          blocked(g.obstacles, p, q, p.r - 0.01) ||
          dist(q, b) < 2 ||
          this.nodes.some((n) => dist(n, q) < 3) ||
          (!g.field.frozen && g.field.depth(q.x, q.z) > 0.12)
        )
          continue

        this.nodes.push(q)
        break
      }
    }
  }
  device(g) {
    return this.nodes.find((n) => !n.used && dist(n, g.p) < 2.6 && g.canSee(g.p, n))
  }
  use(g, b, node) {
    if (node !== this.device(g) || !node) return
    node.used = true
    g.sparks(node, 'holy', 30)
    g.fx('bell')
    if (this.frost) {
      this.breakGuard(g, b, 'Grilhão fechado', 3.5)
      b.frozenUntil = g.time + 3.5
      b.stun = 2.5
    } else {
      this.breakGuard(g, b, 'Espelho invertido', 2.6)
      g.tether(b, 'bolt', node)
      g.damage(b, 56, 'magia', 'return')
    }
  }
  cancel(g, b) {
    this.pending = null
    this.rings.length = 0
    g.warnings = g.warnings.filter((w) => w.from !== b)
    // A hit may transition the boss inside the game's projectile filter.
    for (const shot of g.shots) if (shot.from === b || this.nodes.includes(shot.from)) shot.life = 0
  }
  breakGuard(g, b, label, duration) {
    this.cancel(g, b)
    this.exposed = g.time + duration
    this.next = Math.max(this.next, this.exposed)
    b.wind = 0
    b.stun = Math.max(b.stun, 0.7)
    g.sparks(b, 'holy', 28)
    g.fx('clash', 0.7, 0.8, b)
    g.send('toast', label + ' · defesa rompida')
  }
  hit(g, b, amount, kind, combo) {
    if (!this.started) this.enter(g, b)
    const counter = this.frost ? combo === 'rupture' : combo === 'conduction' || combo === 'return'
    if (counter && this.exposed <= g.time) {
      this.breakGuard(
        g,
        b,
        this.frost ? 'Choque térmico' : combo === 'return' ? 'Contracanto' : 'Condução',
        2.4,
      )
    }
    if (this.exposed > g.time) return amount * 1.45
    if (this.frost) return amount * (b.phase === 2 ? 0.48 : 1)
    if (kind === 'guia') return amount
    if (b.armor === kind) return amount * 0.23
    if (++b.repeats >= (b.phase === 3 ? 2 : 3)) {
      b.repeats = 0
      b.armor = kind
      g.send('toast', 'O Eco aprendeu sua ' + kind)
    }
    return amount
  }
  // Each third is a separate health segment. Overkill never skips a stage.
  damage(g, b, amount, kind, combo) {
    const adjusted = this.hit(g, b, amount, kind, combo)
    const floor = (b.max * (3 - b.phase)) / 3
    b.hp = Math.max(floor, b.hp - adjusted)
    if (floor > 0 && b.hp === floor) {
      b.phase++
      this.enter(g, b)
    }
  }
  plan(g, b) {
    const p = g.p
    this.turn++
    this.next = g.time + [0, 5.4, 4.8, 4.1][b.phase]
    const a = p.moving > 0.5 ? p.travel : p.yaw
    if (this.frost) {
      if (b.phase === 1 || this.turn % 2 === 0) {
        for (const d of b.phase === 1 ? [0, 3] : [-3, 0, 3, 6])
          g.warnings.push({
            x: p.x + d * Math.sin(a),
            z: p.z - d * Math.cos(a),
            from: b,
            r: 2,
            life: 1.65,
            fissure: true,
          })
      }
      if (b.phase >= 2) {
        for (const delay of b.phase === 3 ? [0.95, 2.15] : [1.15]) {
          this.rings.push({ x: b.x, z: b.z, at: g.time + delay, r: 0, passed: false })
        }
      }
      g.fx('roar', 0.48, 0.72, b)
    } else {
      const mark = this.reprise
      this.pending = { at: g.time + 1.42, mark }
      if (b.phase === 3 || mark === 'ice')
        g.warnings.push({ x: p.x, z: p.z, r: 2.55, life: 1.65, from: b, imprint: true })
      g.fx('cast', 0.6, 0.65, b)
    }
    b.wind = 0
    b.wait = 1.55
  }
  attack(g, b) {
    const cast = this.pending
    this.pending = null
    const fire = (origin, target, offset = 0) => {
      if (!g.canSee(origin, target)) return
      g.shoot(origin, target, 'enemy', origin === b ? 17 : 11, offset)
      const shot = g.shots.at(-1)
      shot.tint = cast.mark
      shot.copy = cast.mark
      shot.from = b
      shot.origin = origin
    }
    fire(b, g.p)
    if (b.phase >= 2)
      for (const n of this.nodes) {
        if (!n.used) fire(n, g.p)
        else if (g.canSee(n, b)) {
          g.shoot(n, b, 'holy', 28)
          g.sparks(n, 'holy', 10)
        }
      }
    if (b.phase === 3 || cast.mark === 'fire') {
      fire(b, g.p, -0.24)
      fire(b, g.p, 0.24)
    }
    g.fx('cast', 0.65, 1.22, b)
  }
  impact(g, shot) {
    const p = g.p
    switch (shot.copy) {
      case 'ice':
        p.chill = g.time + 1.6
        break
      case 'pull':
      case 'gust': {
        const dir = angle(p, shot.origin),
          range = shot.copy === 'pull' ? 2.1 : -2.8
        p.push = { x: Math.sin(dir) * range, z: -Math.cos(dir) * range, left: 0.32 }
        break
      }
      case 'bolt':
        p.energy = Math.max(0, p.energy - 22)
        break
      case 'heal': {
        // Never restore a previous stage, even if several mirrors hit.
        const b = shot.from
        b.hp = Math.min((b.max * (4 - b.phase)) / 3, b.hp + 18)
        g.sparks(b, 'holy', 15)
        break
      }
      case 'ward':
      case 'drain':
        p.mana = Math.max(0, p.mana - 13)
        break
    }
  }
  tick(g, b, dt) {
    if (!this.started) return
    if (this.pending && g.time >= this.pending.at) this.attack(g, b)
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const w = this.rings[i]
      if (g.time < w.at) continue
      w.r = (g.time - w.at) * 9
      const d = dist(w, g.p)
      if (!w.passed && d <= w.r + 0.28) {
        w.passed = true
        if (d >= w.r - 9 * dt - 1 && g.p.y < 0.75 && g.canSee(w, g.p)) g.hurt(b, 20, true)
      }
      if (w.r >= 18) this.rings.splice(i, 1)
    }
  }
  hint(g, b) {
    if (!this.started) return this.frost ? 'Geada + Brasa' : 'Alterne espada e magia'
    if (this.exposed > g.time) {
      const left = Math.ceil(this.exposed - g.time)
      return (
        (this.frost && b.frozenUntil > g.time ? 'Brasa (2) · vulnerável por ' : 'Vulnerável · ') +
        left +
        ' s'
      )
    }
    if (this.pending) return 'Cópia de ' + gifts[this.pending.mark].name + ' · apare ou use Véu'
    if (this.rings.some((w) => !w.passed)) return 'Salte (Espaço) ou esquive com duplo toque na direção'
    if (this.frost) {
      if (b.frozenUntil > g.time) return 'Use Brasa (2) para romper o gelo'
      if (b.phase >= 2 && this.nodes.some((n) => !n.used))
        return 'Ative um grilhão (E) ou use Geada + Brasa'
      return b.phase === 3 ? 'Duas ondas · prepare a esquiva' : 'Saia das fissuras · Geada + Brasa'
    }
    if (b.phase >= 2 && this.nodes.some((n) => !n.used))
      return 'Resiste à ' + b.armor + ' · inverta os espelhos (E)'
    return 'Resiste à ' + b.armor + ' · Laço + Raio'
  }
}

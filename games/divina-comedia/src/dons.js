import { AbilityBook, adjustElevation } from '@travessia/engine'
import { angle, turn, dist, move, ground } from './mundo.js'

export const gifts = {
  fire: {
    name: 'Brasa',
    key: 'F',
    color: '#ff904a',
    desc: 'Dispare uma chama. Contra gelo, causa ruptura.',
    ranks: [
      { cost: 12, cooldown: 0.4, damage: 36, tip: '36 de dano por disparo' },
      { cost: 10, cooldown: 0.35, damage: 45, tip: '45 de dano e disparos mais rápidos' },
      { cost: 9, cooldown: 0.31, damage: 52, tip: '52 de dano e explosão ao atingir' },
    ],
  },
  ice: {
    name: 'Geada',
    key: 'Q',
    color: '#8de4ff',
    desc: 'Congele os inimigos em volta. Interrompe ataques.',
    ranks: [
      { cost: 29, cooldown: 4, radius: 7, damage: 34, tip: 'Raio de 7 m' },
      { cost: 26, cooldown: 3.6, radius: 8, damage: 38, tip: 'Raio de 8 m e custo menor' },
      { cost: 23, cooldown: 3, radius: 9, damage: 42, tip: 'Raio de 9 m e paralisação prolongada' },
    ],
  },
  pull: {
    name: 'Laço',
    key: '1',
    color: '#7bf2ce',
    desc: 'Puxe o alvo para a espada. Chefes resistem ao puxão.',
    ranks: [
      { cost: 16, cooldown: 2.1, range: 16, damage: 16, tip: 'Puxe a até 16 m' },
      { cost: 14, cooldown: 1.7, range: 20, damage: 22, tip: 'Alcance de 20 m' },
      {
        cost: 12,
        cooldown: 1.4,
        range: 24,
        damage: 28,
        tip: 'Alcance de 24 m e golpe duplo de espada',
      },
    ],
  },
  heal: {
    name: 'Alento',
    key: 'R',
    color: '#ffda86',
    desc: 'Recupere vida sem interromper a caminhada.',
    ranks: [
      { cost: 36, cooldown: 8, hp: 42, tip: 'Recupere 42 de vida' },
      { cost: 32, cooldown: 7, hp: 55, tip: 'Recupere 55 de vida' },
      { cost: 28, cooldown: 6, hp: 70, tip: 'Recupere 70 de vida e toda a energia' },
    ],
  },
  ward: {
    name: 'Véu',
    key: '2',
    color: '#c9acff',
    desc: 'Absorva disparos de qualquer direção e atenue rupturas.',
    ranks: [
      { cost: 32, cooldown: 10, seconds: 3, tip: 'Proteção por 3 s' },
      { cost: 28, cooldown: 9, seconds: 4, tip: 'Proteção por 4 s' },
      { cost: 25, cooldown: 8, seconds: 5, tip: 'Proteção por 5 s e disparos devolvidos' },
    ],
  },
}
export const starters = ['fire', 'ice', 'pull']
export const unlockChapters = [0, 1, 2, 3, 5]
export function progression(s, studio) {
  if (!starters.includes(s.origin)) s.origin = 'fire'
  const order = [s.origin, ...starters.filter((id) => id !== s.origin), 'heal', 'ward']
  const book = new AbilityBook(gifts, (s.gifts ??= {}))
  const open = s.free || studio
  for (const [i, id] of order.entries()) if (open || s.chapter >= unlockChapters[i]) book.unlock(id)
  if (open) book.reward('practice', 10)
  else {
    for (let i = 0; i <= s.chapter; i++) if (s.levels[i]?.taken?.length) book.reward('chapter-' + i)
    for (const i of s.stars) book.reward('star-' + i)
  }
  return { book, order }
}

export function aligned(g, point, range, cone = 0.23) {
  const p = g.p,
    d = dist(p, point)
  if (d > range || !g.canSee(p, point)) return false
  if (d < 1.8 && g.i !== 7) return true
  if (d < 0.3) return false
  const pitch = Math.atan2(ground(g.field, point.x, point.z) + 1.5 - g.eye(p), d)
  return (
    Math.abs(turn(p.yaw, angle(p, point))) < cone + 0.6 / d &&
    Math.abs(p.pitch - pitch) < cone + 0.7 / d
  )
}

export function castGift(g, id) {
  const p = g.p,
    book = g.book
  if (!book.rank(id) || (id === 'fire' && p.wait > 0)) return
  const spec = book.cast(id, g.time, p.mana, (r) => {
    const ritual = g.trial?.spell(id, r)
    if (ritual) return true
    if (id === 'fire') {
      g.shoot(p, g.aim(38, 0.135, true), 'fire', r.damage)
      g.shots.at(-1).rank = book.rank(id)
    } else if (id === 'ice') {
      g.send('nova', { x: p.x, z: p.z, radius: r.radius })
      g.sparks(p, 'ice', 36)
      for (const m of g.alive)
        if (dist(p, m) < r.radius && g.canSee(p, m)) {
          m.frozenUntil = g.time + (m.boss ? 1.4 : book.rank(id) === 3 ? 4 : 2.7)
          m.stun = m.boss ? 0.75 : m.frozenUntil - g.time
          m.wind = 0
          g.damage(m, r.damage, 'magia')
        }
    } else if (id === 'pull') {
      const m = g.aim(r.range, 0.21, true)
      if (!m) return false
      g.tether(m)
      m.wind = 0
      m.stun = m.boss ? 0.45 : 1.15
      m.boundUntil = g.time + 2
      if (!m.boss) m.pulling = 0.32
      g.damage(m, r.damage, 'magia')
    } else if (id === 'heal') {
      if (p.hp >= p.max) return false
      p.hp = Math.min(p.max, p.hp + r.hp)
      if (book.rank(id) === 3) p.energy = 100
      g.sparks(p, 'holy', 40)
    } else if (id === 'ward') {
      p.wardUntil = g.time + r.seconds
      g.sparks(p, 'ward', 36)
    }
    return true
  })
  if (!spec) return
  p.mana = Math.max(0, p.mana - spec.cost)
  p.castKind = id === 'heal' ? 'holy' : id
  p.cast = p.castDuration = id === 'fire' ? 0.33 : 0.46
  if (id === 'fire') p.wait = spec.cooldown
  if (id === 'ice') p.iceCD = spec.cooldown
  if (id === 'heal') p.healCD = spec.cooldown
  g.data.spells++
  g.fx({ ice: 'ice', fire: 'cast', pull: 'dash', heal: 'bell', ward: 'bell' }[id])
  g.send('cast', id)
}

export function pullStep(g, m, dt) {
  m.pulling -= dt
  const d = dist(m, g.p)
  if (d <= 1.85 || !g.canSee(m, g.p)) {
    m.pulling = 0
    return
  }
  const { x, z } = m,
    t = Math.min(d - 1.85, dt * 75) / d
  move(g.field, g.obstacles, m, (g.p.x - x) * t, (g.p.z - z) * t)
  adjustElevation(m, g.field, x, z)
}

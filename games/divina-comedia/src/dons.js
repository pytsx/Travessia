import { AbilityBook, adjustElevation } from '@travessia/engine'
import { angle, turn, dist, move, ground } from './mundo.js'

export const gifts = {
  fire: {
    name: 'Brasa',
    key: '2',
    alt: 'Meteoro · explosão de brasas',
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
    key: '3',
    alt: 'Nevasca · congela uma área maior',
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
    key: '4',
    alt: 'Vórtice · puxa o grupo',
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
    key: '5',
    alt: 'Renascença · cura e queima inimigos próximos',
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
    key: '6',
    alt: 'Espelho · devolve disparos e repele sombras',
    color: '#c9acff',
    desc: 'Absorva disparos de qualquer direção e atenue rupturas.',
    ranks: [
      { cost: 32, cooldown: 10, seconds: 3, tip: 'Proteção por 3 s' },
      { cost: 28, cooldown: 9, seconds: 4, tip: 'Proteção por 4 s' },
      { cost: 25, cooldown: 8, seconds: 5, tip: 'Proteção por 5 s e disparos devolvidos' },
    ],
  },
  bolt: {
    key: '7',
    name: 'Raio',
    alt: 'Tempestade · salta entre quatro alvos',
    desc: 'Eletrocute uma sombra. Alvos presos pelo Laço conduzem a descarga.',
    color: '#83aaff',
    ranks: [28, 36, 44].map((damage, i) => ({
      damage,
      cost: 17 - i,
      cooldown: 1.25 - i * 0.12,
      tip: damage + ' de dano elétrico',
    })),
  },
  gust: {
    key: '8',
    name: 'Vendaval',
    alt: 'Tufão · arremessa em todas as direções',
    desc: 'Afaste inimigos à frente. Quebre a Geada para causar dano extra.',
    color: '#9cffe2',
    ranks: [5, 7, 9].map((range, i) => ({
      range,
      cost: 19 - i,
      cooldown: 2.8 - i * 0.3,
      damage: 18 + i * 5,
      tip: 'Empurrão de até ' + range + ' m',
    })),
  },
  drain: {
    key: '9',
    name: 'Eclipse',
    alt: 'Colheita · drena as sombras ao redor',
    desc: 'Absorva parte da vida roubada de um alvo.',
    color: '#ff7ca9',
    ranks: [24, 32, 40].map((damage, i) => ({
      damage,
      cost: 24 - i,
      cooldown: 4 - i * 0.4,
      tip: damage + ' de dano e até ' + damage / 2 + ' de vida',
    })),
  },
}
export const slots = ['sword', ...Object.keys(gifts)]
export const starters = ['fire', 'ice', 'pull']
export const unlockChapters = [0, 1, 2, 3, 4, 5, 6, 7]
export function progression(s, studio) {
  if (!starters.includes(s.origin)) s.origin = 'fire'
  const order = [
    s.origin,
    ...starters.filter((id) => id !== s.origin),
    'heal',
    'bolt',
    'ward',
    'gust',
    'drain',
  ]
  const book = new AbilityBook(gifts, (s.gifts ??= {}))
  const open = s.free || studio
  for (const [i, id] of order.entries()) if (open || s.chapter >= unlockChapters[i]) book.unlock(id)
  if (open) {
    book.reward('practice', 10)
    book.reward('practice-expanded', 6)
  } else {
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

export function castGift(g, id, heavy = false) {
  if (g.loadout.active !== id) return
  const p = g.p,
    book = g.book
  if (!book.rank(id) || (id === 'fire' && p.wait > 0)) return
  const spec = book.cast(
    id,
    g.time,
    p.mana,
    (base) => {
      const r = heavy
        ? {
            ...base,
            damage: (base.damage ?? 0) * 1.65,
            radius: (base.radius ?? 0) + 4,
            hp: (base.hp ?? 0) * 1.5,
            seconds: (base.seconds ?? 0) + 2,
          }
        : base
      const ritual = g.trial?.spell(id, r)
      if (ritual) return true
      if (id === 'fire') {
        g.shoot(p, g.aim(38, 0.135, true), 'fire', r.damage)
        g.shots.at(-1).rank = book.rank(id)
        g.shots.at(-1).heavy = heavy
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
        const targets = heavy ? near(g, r.range) : [g.aim(r.range, 0.21, true)].filter(Boolean)
        if (!targets.length) return false
        for (const m of targets) {
          g.tether(m)
          m.wind = 0
          m.stun = m.boss ? 0.45 : 1.15
          m.boundUntil = g.time + 2
          if (!m.boss) m.pulling = 0.32
          g.damage(m, r.damage, 'magia')
        }
      } else if (id === 'bolt' || id === 'drain') {
        let m = g.aim(22, 0.21, true)
        if (heavy && id === 'drain') m = g.nearest(near(g, 10))
        if (!m) return false
        const chain = id === 'bolt' && m.boundUntil > g.time
        if (chain) g.send('toast', 'Laço + Raio · Condução')
        const count = heavy ? 4 : chain ? 3 : 1
        let previous = null
        const seen = new Set()
        for (let i = 0; i < count && m; i++) {
          seen.add(m)
          const hp = m.hp
          g.tether(m, id, id === 'bolt' ? previous : null)
          previous = m
          g.damage(m, r.damage * (i ? 0.72 : 1), 'magia', chain ? 'conduction' : undefined)
          if (id === 'drain') p.hp = Math.min(p.max, p.hp + (hp - m.hp) * 0.5)
          else m.stun = Math.max(m.stun, 0.4)
          const from = id === 'bolt' ? m : p
          if (i + 1 < count)
            m = g.nearest(
              g.alive.filter(
                (x) =>
                  !seen.has(x) && dist(x, from) < (id === 'bolt' ? 8 : 10) && g.canSee(from, x),
              ),
              from,
            )
        }
      } else if (id === 'gust') {
        const enemies = near(g, 10).filter(
          (m) => heavy || Math.abs(turn(p.yaw, angle(p, m))) < 0.85,
        )
        if (!enemies.length) return false
        for (const m of enemies) {
          const frozen = m.frozenUntil > g.time
          if (frozen) {
            m.frozenUntil = 0
            g.send('toast', 'Geada + Vendaval · Estilhaço')
          }
          push(g, m, r.range)
          g.damage(m, r.damage * (frozen ? 2.5 : 1), 'magia')
        }
        g.send('nova', { x: p.x, z: p.z, radius: 10, kind: 'gust' })
      } else if (id === 'heal') {
        if (p.hp >= p.max && !heavy && !(g.boss?.kind === 'Dragão do Lete' && g.boss.duel.cast))
          return false
        if (heavy) for (const m of near(g, 8)) g.damage(m, Math.round(r.hp * 0.6), 'magia')
        p.hp = Math.min(p.max, p.hp + r.hp)
        if (book.rank(id) === 3) p.energy = 100
        g.sparks(p, 'holy', 40)
      } else if (id === 'ward') {
        p.wardUntil = g.time + r.seconds
        p.mirror = heavy
        if (heavy) for (const m of near(g, 7)) push(g, m, 6)
        g.sparks(p, 'ward', 36)
      }
      return true
    },
    heavy ? 1.6 : 1,
  )
  if (!spec) {
    if (heavy) g.send('toast', 'Sem alvo ao alcance')
    return
  }
  const duel = g.boss?.duel
  if (duel?.started && !duel.frost && !duel.spec) duel.reprise = id
  if (id === 'heal' && duel?.cast && g.boss.kind === 'Dragão do Lete') {
    duel.breakGuard(g, g.boss, 'Eunoé', 3)
    g.damage(g.boss, 65, 'magia')
  }
  p.mana = Math.max(0, p.mana - spec.cost)
  p.heavy = heavy
  if (heavy) {
    g.fx('burst', 0.58)
    g.sparks(p, id === 'heal' ? 'holy' : id, 46)
  }
  p.castKind = id === 'heal' ? 'holy' : id
  p.castDuration = heavy ? 0.64 : id === 'fire' ? 0.33 : 0.46
  p.cast = p.castDuration * (heavy ? 0.73 : 1)
  if (id === 'fire') p.wait = spec.cooldown
  if (id === 'ice') p.iceCD = spec.cooldown
  if (id === 'heal') p.healCD = spec.cooldown
  g.data.spells++
  g.fx(
    {
      ice: 'ice',
      fire: 'cast',
      pull: 'dash',
      heal: 'bell',
      ward: 'bell',
      bolt: 'clash',
      gust: 'dash',
      drain: 'cast',
    }[id],
  )
  g.send('cast', id)
}

function near(g, radius) {
  return g.alive.filter((m) => dist(m, g.p) < radius && g.canSee(g.p, m))
}
function push(g, m, range) {
  m.wind = 0
  m.stun = Math.max(m.stun, 0.58)
  if (m.boss) return
  const a = angle(g.p, m)
  m.push = { x: Math.sin(a) * range, z: -Math.cos(a) * range, left: 0.32 }
  m.pulling = 0
}
export function shove(g, m, dt) {
  const v = m.push,
    { x, z } = m
  const k = Math.min(dt, v.left) / 0.32
  move(g.field, g.obstacles, m, v.x * k, v.z * k)
  adjustElevation(m, g.field, x, z)
  if ((v.left -= dt) <= 0) m.push = null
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

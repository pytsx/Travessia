import { AbilityBook } from '@travessia/engine'
import { angle, turn, dist, ground } from './mundo.js'

import { gameSpec } from '../game.js'
export const gifts = gameSpec.abilities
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
            const freeze = m.boss ? 1.4 : book.rank(id) === 3 ? 4 : 2.7
            g.effects.apply('freeze', m, g.time, { freeze, stun: m.boss ? .75 : g.time+freeze-g.time, amount:r.damage }, p)
          }
      } else if (id === 'pull') {
        const targets = heavy ? near(g, r.range) : [g.aim(r.range, 0.21, true)].filter(Boolean)
        if (!targets.length) return false
        for (const m of targets) {
          g.tether(m)
          g.effects.apply('bind',m,g.time,{stun:m.boss ? .45 : 1.15},p)
          g.effects.apply('pull',m,g.time,{},p)
          g.effects.apply('damage',m,g.time,{amount:r.damage},p)
        }
      } else if (id === 'bolt' || id === 'drain') {
        let m = g.aim(22, 0.21, true)
        if (heavy && id === 'drain') m = g.nearest(near(g, 10))
        if (!m) return false
        const chain = id === 'bolt' && g.effects.combine('conduction',m,g.time)
        if (chain) g.send('toast', 'Laço + Raio · Condução')
        const count = heavy ? 4 : chain ? 3 : 1
        let previous = null
        const seen = new Set()
        for (let i = 0; i < count && m; i++) {
          seen.add(m)
          const hp = m.hp
          g.tether(m, id, id === 'bolt' ? previous : null)
          previous = m
          g.effects.apply('damage',m,g.time,{amount:r.damage*(i ? .72 : 1)},p,{combo:chain?'conduction':undefined})
          if (id === 'drain') g.effects.apply('restore',p,g.time,{amount:(hp-m.hp)*.5},m)
          else g.effects.apply('shock',m,g.time,{},p)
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
          const frozen = g.effects.combine('shatter',m,g.time)
          if (frozen) {
            g.send('toast', 'Geada + Vendaval · Estilhaço')
          }
          push(g, m, r.range)
          g.effects.apply('damage',m,g.time,{amount:r.damage*(frozen||1)},p)
        }
        g.send('nova', { x: p.x, z: p.z, radius: 10, kind: 'gust' })
      } else if (id === 'heal') {
        if (p.hp >= p.max && !heavy && !(g.boss?.kind === 'Dragão do Lete' && g.boss.duel.cast))
          return false
        if (heavy) for (const m of near(g,8)) g.effects.apply('damage',m,g.time,{amount:Math.round(r.hp*.6)},p)
        g.effects.apply('restore',p,g.time,{amount:r.hp},p)
        if (book.rank(id) === 3) g.effects.apply('energize',p,g.time,{},p)
        g.sparks(p, 'holy', 40)
      } else if (id === 'ward') {
        g.effects.apply('protect',p,g.time,{seconds:r.seconds},p)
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
    g.effects.apply('damage',g.boss,g.time,{amount:65},p)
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
  g.effects.apply('repel',m,g.time,{},g.p)
  g.effects.apply('impulse',m,g.time,{distance:range},g.p)
}
export function shove(g, m, dt) {
  const v=m.push
  const k=Math.min(dt,v.left)/(v.duration??0.32)
  m.x+=v.x*k
  m.z+=v.z*k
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
  m.x+=(g.p.x-x)*t
  m.z+=(g.p.z-z)*t
}

import { angle, dist } from './mundo.js'

// Descriptors are shared. Timers and status effects belong to the individual actor.
export const tactics = [
  { name: 'Bote', tint: 'fire', cooldown: 5 },
  { name: 'Dízimo', tint: 'drain', cooldown: 6 },
  { name: 'Rajada', tint: 'gust', cooldown: 6 },
  { name: 'Fratura', tint: 'ice', cooldown: 7 },
  { name: 'Penitência', tint: 'ward', cooldown: 8 },
  { name: 'Enxerto', tint: 'heal', cooldown: 7 },
  { name: 'Tríade', tint: 'bolt', cooldown: 6 },
  { name: 'Juízo', tint: 'holy', cooldown: 8 },
]
export function preparePower(g, m, d, clear) {
  if (!clear || m.boss || m.wait > 0 || m.wind > 0 || g.time < m.nextPower || d > 13) return
  if (g.i === 0 && (d < 2 || d > 7)) return
  m.nextPower = g.time + tactics[g.i].cooldown
  m.special = true
  m.wind = 0.8
  m.firing = true
  m.mark = { x: g.p.x, z: g.p.z }
  g.sparks(m, m.tint, 10)
}
export function releasePower(g, m) {
  const p = g.p
  m.special = false
  const r = dist(m, p)
  g.fx('cast', 0.42, 0.85, m)
  switch (g.i) {
    case 0:
      m.leap = 0.32
      break
    case 1:
      g.shoot(m, p, 'enemy', m.damage * 0.85)
      g.shots.at(-1).siphon = true
      break
    case 2:
      if (r < 10 && !p.shield && !(p.wardUntil > g.time) && p.dash <= 0) {
        const a = angle(m, p)
        p.vx += Math.sin(a) * 13
        p.vz -= Math.cos(a) * 13
        g.sparks(p, m.tint, 18)
      } else g.shoot(m, p, 'enemy', m.damage * 0.8)
      break
    case 3:
      g.warnings.push({ ...m.mark, life: 1.2, r: 2.2, from: m, chill: true })
      break
    case 4:
      m.aegis = g.time + 2.8
      break
    case 5: {
      const ally = g.nearest(
        g.alive.filter((o) => o.hp < o.max && dist(m, o) < 9 && g.canSee(m, o)),
        m,
      )
      if (ally) {
        ally.hp = Math.min(ally.max, ally.hp + 20)
        g.sparks(ally, 'holy', 22)
      } else g.shoot(m, p, 'enemy', m.damage * 0.75)
      break
    }
    case 6:
      for (const k of [-0.2, 0, 0.2]) g.shoot(m, p, 'enemy', m.damage * 0.65, k)
      break
    case 7:
      for (const step of [0, 3])
        g.warnings.push({
          x: p.x + step * Math.sin(p.yaw),
          z: p.z - step * Math.cos(p.yaw),
          life: 1.4,
          r: 1.7,
          from: m,
          judgment: true,
        })
  }
}

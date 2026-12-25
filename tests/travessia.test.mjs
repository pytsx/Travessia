import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/jogo.js'
import { angle, dist, blocked } from '../src/mundo.js'
import { fresh } from '../src/memoria.js'

// The traveller uses movement, casting, melee and normal interactions.
// No teleport, forced damage, invulnerability or item grants.
test('Jornada completa a pé, com combate em tempo real simulado a 60 Hz', () => {
  const s = fresh('Flora')
  s.seeds = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [i, 234890 + i]))
  let conversation,
    wins = 0,
    frames = 0
  const g = new Game(s, (type, data) => {
    if (type === 'dialog') conversation = data
  })
  const dt = 1 / 60
  for (let i = 0; i < 8; i++) {
    assert.equal(g.i, i)
    g.mode = 'play'
    let last = '',
      stuck = 0,
      prev = 999
    for (let tick = 0; tick < 60 * 180; tick++) {
      frames++
      const p = g.p
      if (g.mode === 'outro') break
      if (g.mode === 'talk') {
        assert.ok(conversation.answers[0].choice)
        g.answer(conversation.answers[0].choice)
        g.mode = 'play'
        continue
      }
      assert.equal(g.mode, 'play', 'Caiu em ' + g.region.name)
      const foe =
        g.boss && dist(p, g.boss) < 19 && !blocked(g.obstacles, p, g.boss)
          ? g.boss
          : g.nearest(g.alive.filter((m) => dist(p, m) < 6 && !blocked(g.obstacles, p, m)))
      const goal = foe || g.target,
        d = dist(p, goal)
      p.yaw = angle(p, goal)
      p.pitch = foe ? Math.atan2(g.eye(foe) - 0.2 - g.eye(p), d) : 0
      if (p.hp < 60) g.action('heal')
      if (g.warnings.some((w) => w.life < 0.4 && w.life > 0.29 && dist(w, p) < w.r)) g.action('jump')
      if (foe) {
        if (d < 5 && p.mana > 55) g.action('ice')
        if (d < 3.1) g.action('attack')
        else if (d < 19) g.action('fire')
      } else if (d < 2.25 && g.interact()?.o === goal) {
        g.action('use')
        continue
      }
      if (last === goal && Math.abs(prev - d) < 0.02) stuck++
      else stuck = 0
      prev = d
      last = goal
      g.tick(dt, { z: d > (foe ? 2.25 : 1.2) ? 1 : 0, x: stuck > 14 ? 0.9 : 0 })
    }
    assert.equal(
      g.mode,
      'outro',
      'Parou em ' +
        g.region.name +
        ' / ' +
        g.goal +
        ' / ' +
        g.p.x +
        ',' +
        g.p.z +
        ' / ' +
        g.target?.x +
        ',' +
        g.target?.z,
    )
    wins++
    g.advance()
  }
  assert.equal(wins, 8)
  assert.ok(s.done)
  assert.ok(s.kills + s.assists > 0)
  console.log(
    'Travessia',
    frames,
    'quadros ·',
    s.kills,
    'vitórias do jogador ·',
    s.assists,
    'dos guias',
  )
})

import { perform } from './prova.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/jogo.js'
import { fresh } from '../src/memoria.js'
import { dist, exit, regions, layout, random, blocked, move } from '../src/mundo.js'

function start(i) {
  const data = fresh('Diana')
  data.seeds = { [i]: 234890 }
  data.chapter = i
  return new Game(data)
}
function advance(g) {
  if (!g.mission.itemsDone) return perform(g)
  const p = g.target
  g.p.x = p.x
  g.p.z = p.z
  g.use()
  if (g.mode === 'talk') {
    g.answer(1)
    g.mode = 'play'
  }
}
test('Oito contratos, com reforços após a abertura, aumento de pressão e somente chefes obrigatórios', () => {
  for (const i of regions.keys()) {
    const g = start(i)
    assert.equal(g.mobs.length, 0)
    for (let n = 0; n < 240; n++) g.tick(1 / 60)
    assert.equal(g.mobs.length, 0)
    g.mode = 'play'
    for (let n = 0; n < 181; n++) g.tick(1 / 60)
    assert.equal(g.alive.length, 1)
    assert.ok(dist(g.p, g.alive[0]) > 8)
    const count = g.mission.steps.length
    assert.ok(count >= 3)
    for (let n = 0; n < count; n++) {
      const before = g.mission.pressure
      assert.equal(g.mission.completed, n)
      assert.notEqual(g.target, exit)
      assert.ok(g.alive.length)
      if (g.mission.duel) {
        assert.equal(g.target, g.boss)
        g.damage(g.boss, 5000, 'espada')
      } else advance(g)
      const next = g.mission.pressure
      if (next) {
        assert.ok(
          next.interval < before.interval && next.cap >= before.cap && next.wave >= before.wave,
        )
        for (let j = 0; j < 80; j++) g.tick(1 / 60)
        assert.ok(g.mobs.length <= next.cap)
      }
    }
    assert.equal(g.mission.finished, true)
    assert.equal(g.target, exit)
    assert.equal(g.data.kills + g.data.assists, [3, 6].includes(i) ? 1 : 0)
    assert.equal(g.mobs.length + g.shots.length + g.warnings.length, 0)
    const resumed = new Game(structuredClone(g.data))
    resumed.mode = 'play'
    for (let n = 0; n < 850; n++) resumed.tick(1 / 60)
    assert.equal(resumed.mobs.length, 0)
    assert.equal(resumed.target, exit)
  }
})
test('Reforços reaparecem enquanto a missão estiver pendente, sem acumular cadáveres nem IDs no perfil', () => {
  const g = start(0)
  g.mode = 'play'
  for (let cycle = 0; cycle < 15; cycle++) {
    for (let i = 0; i < 780 && !g.alive.length; i++) g.tick(1 / 60)
    assert.ok(g.alive.length)
    for (const m of g.alive) g.damage(m, 300, 'espada')
    assert.ok(g.mobs.length <= 2)
    assert.equal(g.mission.completed, 0)
    assert.equal(g.level.dead.length, 0)
  }
  assert.ok(g.data.kills >= 15)
})
test('Índice espacial preserva as colisões e a linha de visão da busca completa', () => {
  const rng = random(16)
  for (const i of regions.keys()) {
    const { field, obstacles } = layout(i, 234890),
      all = obstacles.slice()
    for (let j = 0; j < 500; j++) {
      const pos = { x: rng() * 106 - 53, z: rng() * 106 - 53, r: 0.85 },
        other = { ...pos }
      const range = [1, 4, 14, 30][j % 4],
        x = (rng() - 0.5) * 2 * range,
        z = (rng() - 0.5) * 2 * range
      const b = { x: pos.x + x, z: pos.z + z }
      assert.equal(blocked(obstacles, pos, b, 0.43), blocked(all, pos, b, 0.43))
      move(field, obstacles, pos, x * 0.12, z * 0.12)
      move(field, all, other, x * 0.12, z * 0.12)
      assert.deepEqual(pos, other)
    }
  }
})

test('Carcereiro e Eco mantêm os reforços nas duas fases até a morte, inclusive após retomar', () => {
  for (const i of [3, 6]) {
    const original = start(i)
    original.mode = 'play'
    for (const item of original.items) {
      assert.ok(!original.boss)
      advance(original)
    }
    const g = new Game(structuredClone(original.data))
    g.mode = 'play'
    assert.equal(g.boss.kind, i === 3 ? 'Carcereiro' : 'Eco')
    assert.equal(g.target, g.boss)
    Object.assign(g.p, exit)
    g.use()
    assert.equal(g.mode, 'play')
    for (let phase = 1; phase <= 2; phase++) {
      assert.equal(g.boss.phase, phase)
      g.waves.tick(g, 5)
      assert.ok(g.alive.length > 1)
      for (const m of g.alive)
        if (!m.boss) {
          g.damage(m, 5000, 'magia')
          m.fall = 0
        }
      assert.equal(g.target, g.boss)
      assert.equal(g.mission.finished, false)
      if (phase === 1)
        g.damage(g.boss, g.boss.max * 0.6, g.boss.armor === 'magia' ? 'espada' : 'magia')
    }
    g.waves.tick(g, 5)
    assert.ok(g.alive.length > 1)
    g.shoot(g.boss, g.p, 'enemy', 10)
    g.damage(g.boss, 5000, 'espada')
    assert.equal(g.target, exit)
    g.waves.tick(g, 90)
    assert.equal(g.mobs.length + g.shots.length + g.warnings.length, 0)
    assert.equal(new Game(structuredClone(g.data)).target, exit)
  }
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/jogo.js'
import { fresh } from '../src/memoria.js'
import { strike } from './prova.mjs'
import { angle, dist } from '../src/mundo.js'

function arena(chapter, phase = 1) {
  const g = new Game({ ...fresh('Flora', true), chapter, seeds: { [chapter]: 123 } })
  const b = g.boss
  g.mobs = [b]
  g.obstacles = []
  Object.assign(b, { x: g.p.x, z: g.p.z - 4 })
  g.p.pitch = 0
  b.duel.enter(g, b)
  while (b.phase < phase) g.damage(b, 5000, 'magia')
  return { g, b, d: b.duel }
}

for (const chapter of [3, 6])
  test('Cada terço da vida é um combate, sem ataques herdados · ' + chapter, () => {
    const { g, b, d } = arena(chapter)
    for (let phase = 1; phase <= 3; phase++) {
      assert.equal(b.phase, phase)
      assert.equal(g.boss, b)
      d.plan(g, b)
      g.shoot(b, g.p, 'enemy', 20)
      g.damage(b, 5000, 'magia')
      g.projectiles(0.01)
      assert.equal(b.hp, (b.max * (3 - phase)) / 3)
      assert.equal(g.shots.length + g.warnings.length + d.rings.length, 0)
      assert.equal(d.pending, null)
    }
    assert.equal(g.boss, undefined)
    assert.equal(g.data.kills, 1)
  })
test('Geada e Brasa rompem a couraça. O grilhão também dissipa ondas e só funciona uma vez', () => {
  const { g, b, d } = arena(3, 2)
  const hp = b.hp
  g.damage(b, 10, 'espada')
  assert.ok(hp - b.hp < 5)
  strike(g, 'ice')
  strike(g, 'fire')
  g.projectiles(0.22)
  assert.ok(d.exposed > g.time)
  assert.equal(b.frozenUntil, 0)
  assert.ok(hp - b.hp > 110)
  g.time = 4
  d.plan(g, b)
  assert.equal(d.rings.length, 1)
  const n = d.nodes[0]
  d.use(g, b, n)
  assert.equal(n.used, false)
  Object.assign(g.p, { x: n.x, z: n.z })
  assert.equal(g.interact().o, n)
  g.action('use')
  assert.ok(n.used && b.frozenUntil > g.time)
  assert.equal(d.rings.length, 0)
  assert.notEqual(g.interact()?.o, n)
})
test('As ondas atravessam a arena uma vez cada. Salto e esquiva evitam o impacto', () => {
  for (const defense of ['jump', 'dash', 'none']) {
    const { g, b, d } = arena(3, 3)
    d.plan(g, b)
    assert.equal(d.rings.length, 2)
    const hp = g.p.hp
    for (const w of d.rings) {
      g.p.hurt = 0
      g.time = w.at + dist(g.p, b) / 9
      if (defense === 'jump') g.p.y = 1
      if (defense === 'dash') g.action('dash')
      d.tick(g, b, 1 / 60)
      assert.ok(w.passed)
      g.p.hurt = 0
      d.tick(g, b, 1 / 60)
    }
    assert.equal(g.p.hp, hp - (defense === 'none' ? 40 : 0))
  }
})
test('Laço e Raio interrompem a cópia e atravessam a resistência à magia', () => {
  const { g, b, d } = arena(6, 3)
  b.armor = 'magia'
  strike(g, 'pull')
  d.plan(g, b)
  assert.equal(d.pending.mark, 'pull')
  assert.equal(g.warnings.length, 1)
  const hp = b.hp
  strike(g, 'bolt')
  assert.equal(d.reprise, 'bolt')
  assert.equal(d.pending, null)
  assert.equal(g.warnings.length, 0)
  assert.ok(hp - b.hp > 40 && d.exposed > g.time)
})
test('O espelho invertido ataca o Eco. O outro ainda dispara o dom registrado ao iniciar a cópia', () => {
  const { g, b, d } = arena(6, 2)
  const n = d.nodes[0]
  d.plan(g, b)
  Object.assign(g.p, { x: n.x, z: n.z })
  g.action('use')
  assert.ok(n.used && d.pending === null)
  g.time = 4
  strike(g, 'ice')
  d.plan(g, b)
  strike(g, 'fire')
  g.time += 1.5
  d.tick(g, b, 0.01)
  assert.equal(g.shots.filter((s) => s.copy === 'ice').length, 2)
  assert.ok(g.shots.some((s) => s.from === n && s.kind === 'holy'))
  assert.ok(g.shots.some((s) => s.origin === d.nodes[1] && s.from === b))
  assert.equal(d.reprise, 'fire')
})
test('Aparo de um disparo lateral usa a direção do espelho e devolve o golpe ao chefe', () => {
  const { g, b, d } = arena(6, 2)
  d.reprise = 'pull'
  d.plan(g, b)
  g.time += 1.5
  d.tick(g, b, 0.01)
  const n = d.nodes[0]
  g.shots = g.shots.filter((s) => s.origin === n)
  Object.assign(g.p, { shield: true, guard: 0.1, yaw: angle(g.p, n) })
  g.projectiles(0.55)
  assert.equal(g.data.parries, 1)
  assert.equal(g.shots[0].from, g.p)
  assert.ok(!g.p.push)
  g.projectiles(0.3)
  assert.ok(d.exposed > g.time)
})
test('O Alento copiado cura o Eco sem recuperar segmentos perdidos e sem curar em caso de bloqueio', () => {
  for (const defend of [true, false]) {
    const { g, b, d } = arena(6, 2)
    b.hp -= 6
    const hp = b.hp
    d.reprise = 'heal'
    d.plan(g, b)
    g.time += 1.5
    d.tick(g, b, 0.01)
    g.shots = g.shots.filter((s) => s.origin === b)
    if (defend) g.p.wardUntil = g.time + 1
    g.projectiles(0.5)
    assert.equal(b.hp, defend ? hp : (b.max * 2) / 3)
    assert.equal(b.phase, 2)
  }
})

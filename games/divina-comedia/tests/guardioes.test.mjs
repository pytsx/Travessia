import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/jogo.js'
import { fresh } from '../src/memoria.js'
import { strike, finishSword } from './prova.mjs'

function encounter(chapter, phase = 2) {
  const g = new Game({ ...fresh('Nina', true), chapter, seeds: { [chapter]: 95 } })
  const b = g.boss,
    d = b.duel
  g.mobs = [b]
  g.obstacles = []
  Object.assign(b, { x: g.p.x, z: g.p.z - 2.5 })
  g.p.pitch = 0
  d.enter(g, b)
  for (let j = 1; j < phase; j++) g.damage(b, 5000, 'magia')
  d.plan(g, b)
  return { g, b, d }
}
test('A Loba erra o bote contra quem muda de direção e fica vulnerável', () => {
  const { g, b, d } = encounter(0)
  g.p.x += 4
  g.time = 1.36
  for (let i = 0; i < 36; i++) d.tick(g, b, 1 / 60)
  assert.ok(d.exposed > g.time)
  assert.equal(d.run, null)
  assert.equal(g.p.hp, g.p.max)
})
test('A guarda evita a corrente e o Remo lança um leque crescente', () => {
  for (const phase of [1, 2, 3]) {
    const { g, b, d } = encounter(1, phase)
    g.p.shield = phase === 3
    g.time = 1.36
    d.tick(g, b, 0.01)
    assert.equal(g.shots.length, phase * 2 - 1)
    assert.equal(!!g.p.push, phase === 2)
  }
})
test('Uma volta por fase de Minos. Laço com espada cancela as três marcas', () => {
  const { g, b, d } = encounter(2, 3)
  assert.equal(g.warnings.length, 3)
  strike(g, 'pull')
  strike(g, 'sword')
  finishSword(g)
  assert.equal(g.warnings.length, 0)
  assert.ok(d.exposed > g.time)
})
test('O Peso deixa dois impactos espaçados. A condução interrompe ambos', () => {
  const { g, d } = encounter(4, 3)
  assert.ok(g.warnings[1].life - g.warnings[0].life > 0.8)
  strike(g, 'pull')
  strike(g, 'bolt')
  assert.ok(d.exposed > g.time)
  assert.equal(g.warnings.length, 0)
})
test('Alento a plena vida impede o dreno do Lete', () => {
  for (const interrupt of [false, true]) {
    const { g, d, b } = encounter(5)
    if (interrupt) strike(g, 'heal')
    const mana = g.p.mana
    g.time = 1.36
    d.tick(g, b, 0.01)
    assert.equal(mana - g.p.mana, interrupt ? 0 : 12)
    assert.equal(d.exposed > g.time, interrupt)
  }
})
test('A contemplação precisa de mira contínua durante a preparação do Véu', () => {
  const { g, b, d } = encounter(7)
  g.p.aim = true
  d.tick(g, b, 0.3)
  g.p.yaw = Math.PI
  d.tick(g, b, 0.1)
  assert.equal(d.focus, 0)
  g.p.yaw = 0
  for (let i = 0; i < 46; i++) {
    g.time += 1 / 60
    d.tick(g, b, 1 / 60)
  }
  assert.ok(d.exposed > g.time)
  assert.equal(d.cast, null)
  assert.equal(g.shots.length, 0)
})

import { strike } from './prova.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/jogo.js'
import { fresh } from '../src/memoria.js'
import { angle } from '../src/mundo.js'
const data = () => ({ ...fresh('Dante'), free: true, seeds: { 0: 234890 } })
test('Contato do pé e som usam a mesma superfície', () => {
  const audio = []
  const g = new Game(data(), (type, d) => {
    if (type === 'sound' && d.cue === 'step') audio.push(d)
  })
  for (let i = 0; i < 55; i++) g.tick(1 / 60, { z: 1 })
  assert.ok(audio.length)
  assert.equal(new Set(audio.map(d=>d.id)).size,audio.length)
  assert.ok(audio.every(d=>Object.isFrozen(d)&&Object.isFrozen(d.position)&&d.emitter==='player'&&Number.isFinite(d.at)))
  assert.deepEqual(
    audio.map((d) => d.material),
    g.environment.effects.map((m) => m.material),
  )
  g.load(3)
  assert.equal(g.environment.sampleSurface(g.p), 'ice')
})
test('Empurrar, incendiar por projétil e recarregar sem colisão fantasma', () => {
  const g = new Game(data()),
    o = g.crate
  Object.assign(g.p, { x: o.x, z: o.z + 1.6, yaw: 0 })
  assert.equal(g.interact()?.o, o)
  const z = o.z
  g.use()
  assert.ok(o.z < z)
  g.p.yaw = angle(g.p, o)
  g.p.pitch = -0.25
  strike(g, 'fire')
  for (let i = 0; i < 12; i++) g.tick(1 / 60)
  assert.ok(o.heat)
  for (let i = 0; i < 240; i++) g.tick(1 / 60)
  assert.equal(o.strength, 0)
  assert.ok(!g.obstacles.includes(o))
  const copy = new Game(JSON.parse(JSON.stringify(g.data)))
  assert.equal(copy.crate.strength, 0)
  assert.ok(!copy.obstacles.includes(copy.crate))
})

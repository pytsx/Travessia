import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/jogo.js'
import { fresh } from '../src/memoria.js'
import { boom } from '../src/camera.js'

test('A câmera recua até uma encosta ou obstáculo e libera a visão do lado oposto', () => {
  const game = new Game(fresh('Nina', true))
  const { x, z } = game.p
  game.obstacles = [{ x, z: z + 2, r: 0.5 }]
  const fraction = boom(game, 0, 0, 3)
  assert.ok(fraction > 0.41 && fraction < 0.43)
  assert.equal(boom(game, 0, 0, -3), 1)
  game.obstacles = []
  assert.ok(boom(game, 0, -3, 0) < 0.5)
  assert.equal(boom(game, 0, 3, 0), 1)
})
test('Peregrino e guia sob a mesma gravidade, com pouso no relevo', () => {
  const g = new Game(fresh('Nina', true))
  g.guide.vy = 5.9
  g.action('jump')
  for (let j = 0; j < 60; j++) {
    g.tick(1 / 60)
    assert.ok(Math.abs(g.p.y - g.guide.y) < 0.0001)
    if (j === 18) assert.ok(g.p.y > 0.9)
  }
  assert.equal(g.p.y, 0)
})

test('W após três voltas completas segue o rumo do jogador, inclusive perto de ±180°', () => {
  const g = new Game(fresh('Nina', true))
  // Isolate heading precision from physical deflection on a sloped triangle.
  g.field = {...g.field, height:()=>0}
  const { x, z } = g.p
  for (const angle of [
    -Math.PI - 0.001,
    -Math.PI + 0.001,
    0,
    Math.PI / 2,
    Math.PI - 0.001,
    Math.PI + 0.001,
  ]) {
    const yaw = angle + 6 * Math.PI
    Object.assign(g.p, { x, z, yaw, vx: 0, vz: 0 })
    g.tick(1 / 60, { z: 1 })
    const dx = g.p.x - x,
      dz = g.p.z - z
    assert.ok(dx * Math.sin(angle) - dz * Math.cos(angle) > 0)
    assert.ok(Math.abs(dx * Math.cos(angle) + dz * Math.sin(angle)) < 1e-7)
    assert.equal(g.p.yaw, yaw)
  }
})

test('Barca de Caronte navega no curso do rio e devolve o jogador à margem sem alterar o mapa original', () => {
  const data = fresh('Nina', true)
  data.chapter = 1
  const g = new Game(data)
  const b = g.mount.vehicle
  Object.assign(g.p, { x: b.x, z: b.z + 2.5 })
  g.use()
  assert.equal(g.mount.rider, g.p)
  for (let i = 0; i < 30; i++) g.tick(1 / 60, { z: 1 })
  assert.ok(b.x > -13)
  assert.equal(b.z, g.field.river(b.x))
  g.use()
  assert.equal(g.mount.rider, null)
  assert.equal(g.p.deck, 0)
  assert.equal(new Game(data).mount.vehicle.x, -14)
})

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

import './test-physics.mjs'
// Simulated input only. Keep the seed, controls and number of ticks fixed across revisions.
// Budget per game: at most +2 µs/tick at median and +5 µs/tick at p95, in batches of 600.
// The empty loop must stay under 0.5 µs/tick at median.
import { createLoop } from '@travessia/engine'
import { Game } from '../games/divina-comedia/src/jogo.js'
import { fresh } from '../games/divina-comedia/src/memoria.js'
import { Voyage } from '../games/titanic/src/voyage.js'
import assert from 'node:assert/strict'

for (const [name, create, controls] of [
  ['empty', () => ({ tick() {} }), {}],
  [
    'divina',
    () => {
      const s = fresh('Teste', true)
      s.chapter = 2
      s.seeds = { 2: 234890 }
      return new Game(s)
    },
    { z: 1, x: 0.25 },
  ],
  ['titanic', () => new Voyage(true), { power: 0.7, helm: 0.2 }],
]) {
  const samples = []
  let result
  const ticks = name === 'empty' ? 60000 : 600
  for (let trial = 0; trial < 50; trial++) {
    const game = create()
    let count = 0
    const frame = createLoop({
      apiVersion: 1,
      prepare: () => true,
      step(dt) {
        count++
        game.tick(dt, controls)
      },
      render() {},
    })
    const start = performance.now()
    for (let i = 0; i < ticks; i++) frame((i * 1000) / 60)
    const us = ((performance.now() - start) * 1000) / ticks
    if (trial >= 10) samples.push(us)
    const p = game.p ?? game.boat
    const state = [count, p?.x, p?.z, game.time]
    result ??= state
    assert.deepEqual(state, result)
    frame.dispose?.()
  }
  samples.sort((a, b) => a - b)
  console.log(name, 'µs/tick p50', samples[19].toFixed(3), 'p95', samples[37].toFixed(3), result)
}

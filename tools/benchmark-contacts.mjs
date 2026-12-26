import './test-physics.mjs'
// Same 600 steps and input on both versions. Budget for 8 floating colliders
// and swept projectile tests: +15 µs/step at p50 and +30 µs/step at p95.
import { Game } from '../games/divina-comedia/src/jogo.js'
import { fresh } from '../games/divina-comedia/src/memoria.js'
import { Voyage } from '../games/titanic/src/voyage.js'
for (const game of ['divina', 'titanic']) {
  const samples = []
  for (let round = 0; round < 50; round++) {
    const state = fresh('Teste', true)
    state.seeds = { 0: 234890 }
    const g = game === 'divina' ? new Game(state) : new Voyage(true)
    const start = performance.now()
    for (let i = 0; i < 600; i++) {
      if (game === 'divina') {
        if (i % 15 === 0) g.shoot(g.p, null, 'fire', 0, 0.18)
        g.projectiles(1 / 60)
      } else g.tick(1 / 60, { power: 1, helm: 0.07 })
    }
    if (round >= 10) samples.push(((performance.now() - start) * 1000) / 600)
  }
  samples.sort((a, b) => a - b)
  console.log(game, 'µs/step p50', samples[19].toFixed(3), 'p95', samples[37].toFixed(3))
}

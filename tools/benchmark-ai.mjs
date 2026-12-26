import './test-physics.mjs'
// 600 fixed steps, 10 warmup + 40 samples. Budget +20 µs median,
// +40 µs p95 per tick for perception and obstacle navigation.
import { Game } from '../games/divina-comedia/src/jogo.js'
import { fresh } from '../games/divina-comedia/src/memoria.js'
import { Voyage } from '../games/titanic/src/voyage.js'
for (const game of ['divina', 'titanic']) {
  const samples = []
  for (let round = 0; round < 50; round++) {
    const state = fresh('Teste', true)
    state.seeds = { 0: 234890 }
    const g = game === 'divina' ? new Game(state) : new Voyage(true)
    if (g.p) {
      g.p.z = 10
      g.p.hp = 10000
    }
    const start = performance.now()
    for (let i = 0; i < 600; i++) {
      if (g.p) {
        g.time += 1 / 60
        g.ai(1 / 60)
      } else g.tick(1 / 60, { power: 0.6, helm: -0.15 })
    }
    if (round >= 10) samples.push(((performance.now() - start) * 1000) / 600)
  }
  samples.sort((a, b) => a - b)
  console.log(game, 'µs/step p50', samples[19].toFixed(3), 'p95', samples[37].toFixed(3))
}

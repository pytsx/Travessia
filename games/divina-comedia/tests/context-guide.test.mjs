import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/jogo.js'
import { fresh } from '../src/memoria.js'
import { bindGuide, guideIntent } from '../src/guide-behavior.js'
import { fixedStep } from '@travessia/engine'
test('native storm gaze leaves gameplay, combat, positions, inventory and progress untouched', async () => {
  const games = ['original', 'guide', 'guide-weather'].map((mode) => {
    const g = new Game({ ...fresh('Luz', true), seeds: { 0: 234890 } })
    bindGuide(g, mode)
    g.climate.set('storm')
    return g
  })
  const row = (a) => [a.x, a.y, a.z, a.yaw, a.hp, a.swing, a.wind, a.wait, a.postureFrame]
  const facts = (g) => [
    g.time,
    g.mode,
    row(g.p),
    g.p.mana,
    g.friends.map(row),
    g.mobs.map(row),
    g.shots.map((x) => [x.x, x.y, x.z, x.life]),
    g.data,
  ]
  const [a, b, c] = games
  try {
    for (const g of games) await g.prepareMotion()
    let alert = 0
    for (let i = 0; i < 660; i++) {
      const input = { x: i > 560 ? 1 : 0, run: i > 560 }
      for (const g of games) g.tick(fixedStep, input)
      assert.deepEqual(facts(a), facts(b))
      assert.deepEqual(facts(a), facts(c))
      assert.equal(guideIntent(a, a.guide), null)
      const close = Math.hypot(b.p.x - b.guide.x, b.p.z - b.guide.z) < 4
      assert.equal(guideIntent(b, b.guide).capability, close ? 'look' : null)
      if (guideIntent(c, c.guide).state === 'sky') alert++
    }
    assert.ok(alert >= 52)
    assert.equal(guideIntent(c, c.guide).state !== 'sky', true)
    const old = c.guide
    c.load(0)
    assert.equal(guideIntent(c, old), null)
    console.log('Weather attention ticks', alert)
  } finally {
    for (const g of games) g.disposeMotion()
  }
})

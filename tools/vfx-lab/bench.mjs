import { Scene, Vector3 } from 'three'
import { compileVfx, createVfx } from '@travessia/engine/vfx'
import { family } from '../../games/divina-comedia/experiments/vfx/palette.js'
import assert from 'node:assert/strict'
import { writeFileSync, mkdirSync } from 'node:fs'
const recipes = family('fire', true).recipes
const charge = compileVfx(recipes.charge),
  flight = compileVfx(recipes.flight),
  hit = compileVfx(recipes.impact)
const dt = 1 / 60
const budget = { effects: 48, particles: 2048, segments: 4096, instances: 512 }
const actors = Array.from({ length: 48 }, (_, i) => {
  const z = i < 12 ? -5 : -15 - (i % 7)
  const x = (i % 12) - 6
  return {
    values: { charge: 0, gain: 1, level: 1, heavy: 1 },
    sockets: {
      focus: new Vector3(x, 1, z),
      l: new Vector3(x - 0.13, 1, z),
      r: new Vector3(x + 0.13, 1, z),
      launch: new Vector3(x, 1, z),
      tail: new Vector3(x, 1, z + 1),
      ground: new Vector3(x, 0, z - 6),
    },
  }
})
const eye = new Vector3(0, 1, 0),
  scene = new Scene()
const memory = () => {
  global.gc?.()
  const { rss, heapUsed, arrayBuffers } = process.memoryUsage()
  return { rss, heapUsed, arrayBuffers }
}
const before = memory()
let fx = createVfx(scene, { ...budget, height: () => 0 })
let draws = 0,
  segs = 0,
  instances = 0
const times = []
function step() {
  const start = performance.now()
  fx.update(dt, eye)
  const spent = performance.now() - start
  if (measure) times.push(spent)
  draws = Math.max(draws, fx.stats.drawCalls)
  segs = Math.max(segs, fx.stats.segments)
  instances = Math.max(instances, fx.stats.instances)
}
let measure = false
function round() {
  fx.reset()
  const ids = actors.map((o, i) => {
    o.sockets.launch.z = o.sockets.focus.z
    return fx.play(charge, { ...o, seed: i })
  })
  for (let t = 1; t <= 51; t++) {
    for (const a of actors) {
      a.values.charge = t / 51
      a.sockets.l.y = 1 + 0.1 * Math.sin(t / 12)
    }
    step()
  }
  fx.freeze()
  fx.update(1, eye)
  fx.freeze(false)
  assert.equal(fx.stopMany(ids), 48)
  const moving = actors.map((o, i) => fx.play(flight, { ...o, seed: i }))
  for (let t = 0; t < 24; t++) {
    for (const a of actors) {
      a.sockets.launch.z -= 0.25
      a.sockets.tail.z = a.sockets.launch.z + 1
    }
    step()
  }
  assert.equal(fx.stopMany(moving), 48)
  for (const [i, a] of actors.entries())
    fx.play(hit, { position: a.sockets.launch, sockets: a.sockets, seed: i })
  for (let t = 0; t < 85; t++) step()
  assert.equal(fx.stats.effects + fx.stats.particles, 0)
  assert.ok(draws <= 8 && segs <= budget.segments && instances <= budget.instances)
}
round()
const warm = memory()
measure = true
for (let i = 0; i < 5; i++) round()
const after = memory(),
  stats = { ...fx.stats }
fx.dispose()
fx = null
assert.equal(scene.children.length, 0)
const end = memory()
times.sort((a, b) => a - b)
const result = {
  samples: times.length,
  budget,
  draws,
  segs,
  instances,
  p50: times[400],
  p95: times[760],
  before,
  warm,
  after,
  end,
  stats,
}
console.log(result)
mkdirSync('dist', { recursive: true })
writeFileSync('dist/vfx-stress.json', JSON.stringify(result, null, 2))

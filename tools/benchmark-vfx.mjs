import { Scene, Vector3 } from 'three'
import { compileVfx, createVfx } from '@travessia/engine/vfx'
import energy from '../studio/vfx/energy.json' with { type: 'json' }
import dust from '../studio/vfx/dust.json' with { type: 'json' }
import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'

// CPU only. Report medians of 4 s clips, avoiding per-frame timer noise.
// Identical source motion for the empty pool and the authored recipes.
const budgets = {particles:100, segments:192, spheres:8, effects:4}
const camera = new Vector3(0,1,5), path = new Vector3(), options = {follow:path}
const dt = 1/60
function run(doc) {
  const fx = createVfx(new Scene(),budgets)
  const recipe = doc && compileVfx(doc)
  const samples = []
  let draws = 0, segments = 0
  const stats = fx.stats
  for (let round = 0; round < 35; round++) {
    fx.reset()
    path.set(0,0,0)
    if (recipe) fx.play(recipe,options)
    const before = performance.now()
    for (let frame=0; frame<240; frame++) {
      const t = frame * dt
      path.set(Math.sin(t*2.35)*1.42,1.12+.34*Math.sin(t*4.7),.65*Math.cos(t*2.35))
      fx.update(dt,camera)
      draws = Math.max(draws,stats.drawCalls)
      segments = Math.max(segments,stats.segments)
    }
    if (round>=5) samples.push((performance.now()-before)/240)
    assert.equal(stats.droppedEffects+stats.droppedParticles+stats.droppedSegments+stats.droppedSpheres,0)
    assert.ok(stats.peakParticles<=budgets.particles && segments<=budgets.segments)
    assert.ok(draws <= 2)
  }
  samples.sort((a,b)=>a-b)
  const result = {p50ms:+samples[15].toFixed(4),p95ms:+samples[28].toFixed(4),draws,
    peak:stats.peakParticles,segments,emitted:stats.emitted,rng:stats.rngAllocations,uploads:stats.uploadRanges}
  fx.dispose()
  return result
}
console.table({empty:run(null),energy:run(energy),dust:run(dust)})

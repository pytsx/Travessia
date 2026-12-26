// Compare the actual baseline Studio world and the candidate under identical
// authored workload/impulses. CPU timings are fixture observations, not GPU FPS
// or an assertion that 2D and 3D solvers generate the same physics trajectories.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { prepareCharacters } from '@travessia/engine/character-controller'
import * as candidate from '../studio/world.js'

const baselineRoot = process.argv[2]
assert.ok(baselineRoot, 'Usage: node tools/benchmark-studio-rigid-bodies.mjs BASELINE_CHECKOUT')
const baselineSha = execFileSync('git', ['-C', baselineRoot, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
assert.equal(baselineSha, '5602d47bfcbd74663738a3ab44dbf196e0aea597')
const baseline = await import(pathToFileURL(resolve(baselineRoot, 'studio/world.js')).href)
await prepareCharacters()
const scene = count => ({ ...candidate.blank(), entities: Array.from({ length: count }, (_, i) => ({
  id: i + 1, kind: 'ball', x: (i % 10) * 4.8 - 21.6, z: Math.floor(i / 10) * 4.8 - 21.6,
  y: 0, scale: 1, yaw: 0, solid: true,
})) })
const quantile = (values, p) => values.toSorted((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * p))]
const run = (api, doc) => {
  const start = performance.now(), terrain = api.makeWorld(doc), sim = api.simulate(doc, terrain)
  const setup = performance.now() - start, samples = []
  try {
    for (const e of doc.entities) sim.impulse(e.id, e.id % 2 ? 3 : -3, e.id % 3 ? 2 : -2)
    for (let frame = 0; frame < 60; frame++) sim.step(1 / 60)
    for (let frame = 0; frame < 360; frame++) {
      const before = performance.now()
      sim.step(1 / 60)
      // Renderer and KCC consume these public projections; include their
      // cost rather than benchmarking an artificial no-read path.
      const positions = sim.positions(), colliders = sim.colliders()
      samples.push(performance.now() - before)
      assert.equal(positions.length, doc.entities.length)
      assert.equal(colliders.length, doc.entities.length)
      assert.ok(positions.every(p => [p.x,p.y,p.z].every(Number.isFinite) && Math.abs(p.x) <= 31.55 && Math.abs(p.z) <= 31.55))
    }
    return { setup, samples }
  } finally { sim.dispose?.() }
}
const output = []
for (const count of [20, 100]) {
  const doc = candidate.validate(scene(count)), rows = { baseline: [], candidate: [] }
  // Alternate order to reduce one-sided warmup effects. Three observations,
  // each with a fresh world, exclude 60 fixed warmup steps before samples.
  for (let round = 0; round < 3; round++) {
    for (const label of round % 2 ? ['candidate', 'baseline'] : ['baseline', 'candidate'])
      rows[label].push(run(label === 'baseline' ? baseline : candidate, doc))
  }
  for (const [solver, observations] of Object.entries(rows)) {
    const samples = observations.flatMap(row => row.samples)
    output.push({ bodies: count, solver, warmups: 60, sampledSteps: samples.length,
      setupMedianMs: quantile(observations.map(row => row.setup), 0.5),
      stepP50Ms: quantile(samples, 0.5), stepP95Ms: quantile(samples, 0.95),
      missedFixedBudget: samples.filter(ms => ms > 1000 / 60).length })
  }
}
console.log(JSON.stringify({ baseline: baselineSha, measurement: 'CPU fixed step + public pose/collider projections, three fresh worlds per solver; not graphics FPS', observations: output }, null, 2))

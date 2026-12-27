import { mkdirSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { build } from 'esbuild'
import { prepareCharacters } from '@travessia/engine/character-controller'
import { fixedStep } from '../../engine/src/core.js'
import { createQuadruped } from '../../engine/src/creatures/quadruped.js'
import { animals } from './trial.js'
import { coat } from './coat.js'
import { measure } from './metrics.js'
import { referencePlugin, revision } from './baseline.mjs'

await prepareCharacters()
mkdirSync('dist', { recursive: true })
await build({
  entryPoints: ['approved-205'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  external: ['three'],
  plugins: [referencePlugin],
  outfile: 'dist/approved-205.mjs',
})
const { createQuadruped: approved } = await import('../../dist/approved-205.mjs')
const result = {
  baseline: revision,
  sha: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  node: process.version,
  cpu: [],
  contacts: [],
}
for (const [version, animal] of [
  ['A', 'fox'],
  ['B', 'fox'],
  ['B', 'dog'],
]) {
  const { recipe, profile } = animals[animal]
  const pilot = (version === 'A' ? approved : createQuadruped)({ recipe, profile, floor: (x, z) => 0.18 * z })
  const model = coat(pilot.rig, recipe, animal)
  for (const speed of [0.7, 1.37, 2.34]) {
    pilot.reset()
    const times = []
    const frame = { actor: { x: 0, z: 0, yaw: 0 }, dt: fixedStep }
    for (let i = -1000; i < 5000; i++) {
      frame.actor.z = i * fixedStep * speed
      const t = performance.now()
      pilot.apply(frame)
      pilot.rig.skeleton.update()
      if (i >= 0) times.push(performance.now() - t)
    }
    times.sort((a, b) => a - b)
    result.cpu.push({ version, animal, speed, n: times.length, medianMs: times[2500], p95Ms: times[4750] })
  }
  model.dispose()
  pilot.dispose()
}
console.log(result.cpu)
for (const terrain of ['flat', 'slope', 'uneven']) {
  for (const [animal, baseline] of [
    ['fox', approved],
    ['fox', null],
    ['dog', null],
  ]) {
    const metrics = measure({ animal, baseline, terrain })
    result.contacts.push(metrics)
    console.log(animal, terrain, metrics.baseline ? 'A' : 'B', metrics.minGap, metrics.minWidth)
  }
}
writeFileSync('dist/animal-metrics.json', JSON.stringify(result, null, 2) + '\n')

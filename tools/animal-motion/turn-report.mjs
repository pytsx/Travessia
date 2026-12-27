import { prepareCharacters } from '@travessia/engine/character-controller'
import { writeFileSync, openSync, closeSync, writeSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createQuadruped as C } from '../../engine/src/creatures/quadruped.js'
import { before, variants, references } from './turn-reference.mjs'
import { revision } from './baseline.mjs'
import assert from 'node:assert/strict'
import { animals, trial } from './trial.js'
import { turnTrial, arcs } from './turns.js'
import { measureTurns } from './turn-metrics.js'

await prepareCharacters()
const all = { ...(await references()), C }
const columns = ['A', 'B', 'C']
const result = {
  A: revision,
  B: before,
  C: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  hz: 60,
  units: 'm, rad, s',
  columns,
  cases: [],
}
const round = (_, v) => (typeof v === 'number' ? Math.round(v * 1e9) / 1e9 : v)
const traces = openSync('dist/turn-traces.ndjson', 'w')
function record(id) {
  return (row) => writeSync(traces, JSON.stringify({ id, ...row }, round) + '\n')
}
const diagnostic = [...columns, ...variants]
const original = trial({ factories: diagnostic.map((k) => all[k]) })
Object.assign(original, { start: 544, end: 666, duration: 705 })
result.diagnostic = { columns: diagnostic, ...measureTurns(original, 'fox', { record: record('course') }) }
console.log(
  'course',
  diagnostic.map((name, i) => [
    name,
    result.diagnostic.stats[i].plants,
    result.diagnostic.stats[i].dual,
    result.diagnostic.stats[i].minWidth,
  ]),
)
for (const animal of ['fox', 'dog'])
  for (const mode of ['pivot', 'walk', 'run'])
    for (const angle of arcs)
      for (const sign of [1, -1])
        for (const terrain of ['flat', 'slope', 'uneven']) {
          const scenario = { animal, mode, angle, sign, terrain }
          const id = result.cases.length
          const m = measureTurns(turnTrial({ ...scenario, factories: columns.map((k) => all[k]) }), animal, {
            record: record(id),
            skin: true,
          })
          result.cases.push({ id, ...scenario, ...m })
          const c = m.stats[2]
          for (const joint of ['trunk', 'head', 'shoulders', 'pelvis'])
            assert.ok(
              c.maxRateChange[joint] < m.stats[0].maxRateChange[joint],
              'turn transition ' + id + ' ' + joint,
            )
          assert.ok(
            c.minWidth > animals[animal].recipe.pad.width && c.maxStep < 0.12,
            'paw separation/continuity ' + id,
          )
          assert.ok(c.ik < 1e-6 && c.anchorSlip < 1e-6 && c.overshoot === 0, 'pose ' + id)
          assert.ok(c.minGap >= 0 && c.maxGap < 0.0015, 'skin ' + id)
          assert.ok(c.finalSupports === 4 && c.finalOffset < 0.002, 'recovery ' + id)
          console.log(
            id,
            animal,
            mode,
            angle,
            sign,
            c.minWidth,
            c.minGap,
            c.maxStep,
            c.finalSupports,
            c.finalOffset,
          )
        }
closeSync(traces)
writeFileSync('dist/turn-report.json', JSON.stringify(result, null, 2) + '\n')

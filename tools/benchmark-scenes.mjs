import { schema } from '../games/divina-comedia/schema.js'
import { scene } from '@travessia/engine/scene'

function sample(label, fn, n) {
  const times = []
  for (let j = 0; j < 13; j++) {
    const start = performance.now()
    for (let i = 0; i < n; i++) fn(i)
    if (j >= 2) times.push(((performance.now() - start) * 1000) / n)
  }
  console.log(label, 'median µs', times.sort((a, b) => a - b)[5].toFixed(3))
}
const d = schema.initial(),
  codec = scene(schema)
for (let i = 0; d.entities.length < 100; i++) {
  const e = {
    x: (i % 10) * 4 - 48,
    z: Math.floor(i / 10) * 4 - 48,
    size: 1,
    id: 'r' + i,
    kind: 'rock',
  }
  d.entities.push(e)
}
sample('100 entities', () => codec.export(d), 100)

import { record } from '../../games/divina-comedia/experiments/vfx/record.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'
const data = {}
for (const id of ['fire', 'ice', 'bolt', 'ward']) {
  const { tape } = record(id)
  console.log(
    id,
    tape[0].p.equipped,
    tape.findIndex((f) => f.casts) + 1,
    tape.at(-1).m.hp,
    tape.filter((f) => f.shots.length).length,
    tape.flatMap((f) => f.events).map((e) => [e.kind, e.n, e.hit]),
  )
  data[id] = tape
}
mkdirSync('dist', { recursive: true })
writeFileSync('dist/vfx-tapes.json', JSON.stringify(data))

import './test-physics.mjs'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { existsSync } from 'node:fs'
const root = resolve(process.argv[2] || '.')
const src = pathToFileURL(
  resolve(
    root,
    existsSync(resolve(root, 'games/divina-comedia')) ? 'games/divina-comedia/src' : 'src',
  ) + '/',
)
const { Game } = await import(new URL('jogo.js', src))
const { fresh } = await import(new URL('memoria.js', src))
const { blocked, move } = await import(new URL('mundo.js', src))
const chapter = Number(process.argv[3] ?? 2)
const s = fresh('Teste', true)
s.chapter = chapter
s.seeds = { [chapter]: 234890 }
const g = new Game(s),
  field = g.field,
  obs = g.obstacles
let checksum = 0
function bench(name, count, fn, prepare = () => {}) {
  const results = []
  for (let round = 0; round < 8; round++) {
    prepare()
    const stamp = process.cpuUsage()
    for (let i = 0; i < count; i++) fn(i)
    const cpu = process.cpuUsage(stamp)
    if (round) results.push((cpu.user + cpu.system) / count)
  }
  console.log(name, results.sort((x, y) => x - y)[3].toFixed(3), 'µs/op')
}
const path = Array.from({ length: 512 }, (_, i) => ({
  x: Math.sin(i * 0.65) * 42,
  z: Math.cos(i * 0.17) * 43,
  r: 0.4,
}))
bench('visão curta', 50000, (i) => {
  const p = path[i % 512]
  checksum += Number(blocked(obs, p, { x: p.x + 3, z: p.z - 2 }))
})
bench('movimento', 50000, (i) => {
  const b = { ...path[i % 512] }
  move(field, obs, b, 0.04, -0.06)
  checksum += b.x
})
bench('reiniciar simulação', 5, () => g.load(chapter))
bench(
  'simulação livre',
  2400,
  (i) => {
    if (i % 600 === 0) {
      g.p.hp = 1e6
      g.p.z = 43
      g.p.x = 0
    }
    g.tick(1 / 60, { z: 1, x: Math.sin(i * 0.04) })
  },
  () => {
    g.load(chapter)
    g.time = 0
  },
)
console.log('controle', obs.length, checksum.toFixed(5))

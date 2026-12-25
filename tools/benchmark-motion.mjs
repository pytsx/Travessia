// Budget for the additional pose layer: +45 µs p50, +100 µs p95
// per rig per frame. No renderer or GPU upload in this measurement.
import { build } from 'esbuild'
import { mkdirSync } from 'node:fs'
import { Group, Texture } from '@travessia/engine/three'
mkdirSync('.cache', { recursive: true })
await build({
  stdin: {
    contents:
      "export * from './engine/src/humans.js'; export {outfit} from './games/divina-comedia/src/corpo.js'; export {Art} from './games/divina-comedia/src/arte.js'",
    resolveDir: process.cwd(),
  },
  loader: { '.webp': 'empty', '.gz': 'binary' },
  external: ['three', 'three/*'],
  bundle: true,
  format: 'esm',
  outfile: '.cache/motion.mjs',
})
const api = await import('../.cache/motion.mjs')
const tex = new Texture(),
  actors = await api.actors(),
  water = await api.aquaticActors()
const art = new api.Art({
  actors,
  sky: tex,
  armor: Array(4).fill(tex),
  tiles: [tex, tex],
  light: tex,
})
function measure(name, run) {
  const us = []
  for (let j = 0; j < 25; j++) {
    const start = performance.now()
    for (let i = 0; i < 100; i++) run(i + j * 100)
    if (j >= 5) us.push((performance.now() - start) * 10)
  }
  us.sort((a, b) => a - b)
  console.log(name, us[9].toFixed(2), us[18].toFixed(2))
}
for (const action of ['climb', 'fall']) {
  const scene = new Group(),
    body = new Group()
  scene.add(body)
  const m = {
    kind: 'player',
    x: 0,
    z: 0,
    yaw: Math.PI,
    hp: action === 'fall' ? 0 : 80,
    moving: 2,
    wind: 0,
    swing: 0,
  }
  const { run } = api.outfit(art, body, m, 2, '#243e56', '@#e3aa53', {
    i: 0,
    height: (x, z) => 0.22 * z,
  })
  measure(action, (i) => {
    m.z += 2 / 60
    m.fall = action === 'fall' ? 1.12 * (1 - (i % 67) / 67) : 1.12
    body.position.set(0, 0.22 * m.z, m.z)
    run(1 / 60, false)
    scene.updateMatrixWorld(true)
  })
}
const { root, bones } = api.humanRig(new Group(), water.woman)
const clip = api.clipMixer(root, water.clips)
const upper = api.upperBody(bones)
const layer = api.poseLayer?.(bones)
measure('swim', (i) => {
  upper.restore()
  clip.pose({ swim: 0.55, tread: 0.45 }, i / 60)
  upper.save()
  upper.look(1 / 60, 0, 0.14, 0.74)
  layer?.swim(1 / 60, 0.55, 0.12)
  root.updateWorldMatrix(true, true)
})

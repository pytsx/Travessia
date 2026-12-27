import { createQuadruped } from '../../engine/src/creatures/quadruped.js'
import { fixedStep as dt } from '../../engine/src/core.js'
import { foxSkin } from './skin.js'
import recipe from './fox.json' with { type: 'json' }

// Time one pose with the actual skeleton and bound skin. Exclude the lab,
// physics, GPU and readback of verification vertices. No wall-clock CI gate.
const pilot = createQuadruped({ recipe, floor: (x, z) => 0.18 * z })
const { mesh, dispose } = foxSkin(pilot.rig, recipe)
const actor = { x: 0, z: 0, yaw: 0 }
const frame = { actor, dt }
const rows = []
for (const speed of [0.66, 1.45, 2.52]) {
  pilot.reset()
  const samples = []
  let maxError = 0
  for (let i = -1000; i < 5000; i++) {
    actor.z = i * speed * dt
    const t = performance.now()
    const s = pilot.apply(frame)
    pilot.rig.skeleton.update()
    if (i >= 0) samples.push(performance.now() - t)
    for (const l of s.legs) maxError = Math.max(maxError, l.error)
  }
  samples.sort((a, b) => a - b)
  rows.push({ speed, samples: samples.length, medianMs: samples[2500], p95Ms: samples[4750], maxError })
}
console.log(
  JSON.stringify(
    {
      node: process.version,
      bones: pilot.rig.skeleton.bones.length,
      vertices: mesh.geometry.attributes.position.count,
      triangles: mesh.geometry.index.count / 3,
      rows,
    },
    null,
    2,
  ),
)
dispose()
pilot.dispose()

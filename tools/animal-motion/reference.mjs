// Numerical fingerprint of all 21 world transforms, anchors and support flags
// over the complete approved fixed-step sequence. Quantize only for portability.
import { createHash } from 'node:crypto'
import { createSession } from '../creatures/session.js'
import drills from '../creatures/drills.json' with { type: 'json' }
import { fixedStep } from '../../engine/src/core.js'

export function fingerprint() {
  const s = createSession()
  const hash = createHash('sha256')
  const row = new Int32Array(21 * 16 + 4 * 4 + 1)
  const count = drills.sequence.reduce((a, b) => a + b.ticks, 0)
  for (let i = 0; i < count; i++) {
    s.world.step(fixedStep)
    let j = 0
    for (const b of s.pilot.rig.skeleton.bones)
      for (const v of b.matrixWorld.elements) row[j++] = Math.round(v * 1e6)
    for (const leg of s.state.legs) {
      for (const v of leg.contact) row[j++] = Math.round(v * 1e6)
      row[j++] = Number(leg.planted)
    }
    row[j++] = Math.round(s.state.cycles * 1e6)
    hash.update(row)
  }
  s.world.dispose()
  return hash.digest('hex')
}

// Lab input only. Exact fixed-tick angles from the 122-tick half turn.
// No seed or random choices. Distances always come back from Rapier.
import { trial } from './trial.js'
import { fixedStep } from '../../engine/src/core.js'

export const speeds = { pivot: 0, walk: 0.76, run: 2.34 }
export const arcs = [45, 90, 180, 'curve']
export function turnTrial({ mode = 'pivot', angle = 180, sign = 1, ...options } = {}) {
  const speed = speeds[mode]
  const curve = angle === 'curve'
  const ticks = curve ? 62 : Math.round((122 * angle) / 180)
  const radians = (sign * (curve ? 45 : angle) * Math.PI) / 180
  const n = curve ? ticks / 2 : ticks
  const before = 10,
    after = 7
  const lead = { ticks: before, label: 'Entrada', follow: true, speed }
  const exit = { ticks: after, label: 'Saída', follow: true, speed }
  const hold = { ticks: 42, label: 'Recuperação' }
  const path = []
  for (let i = 0; i < ticks; i++) {
    // Smooth, continuous S, no stop or reset at the change of curvature.
    const turn = curve
      ? (radians * (Math.cos((i * Math.PI) / n) - Math.cos(((i + 1) * Math.PI) / n))) / 2
      : radians / n
    path.push({ ticks: 1, label: curve ? 'Curva em S' : 'Giro', turn, speed, follow: true })
  }
  // Center the *input* route once. Fixed camera, no root or target correction.
  const radius = curve ? 0 : (speed * ticks * fixedStep) / radians
  const x = curve ? -sign * speed * 0.19 : (-radius * (1 - Math.cos(radians))) / 2
  const z = curve
    ? -speed * 0.58
    : -speed * before * fixedStep -
      (Math.abs(radius) * Math.sin(Math.min(Math.PI / 2, Math.abs(radians)))) / 2
  const sequence = [lead, ...path, exit, hold]
  return {
    ...trial({ ...options, origin: { x, z, yaw: 0 }, sequence }),
    start: before,
    end: before + ticks,
    duration: before + ticks + after + hold.ticks,
  }
}

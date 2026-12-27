import tap from './recipes/tap.json' with { type: 'json' }
import hold from './recipes/hold.json' with { type: 'json' }
import push from './recipes/push.json' with { type: 'json' }
import welcome from './recipes/welcome.json' with { type: 'json' }
import { nativeActions } from '@travessia/engine/actions'

export const examples = { hold, tap, push, welcome }
export const input = {
  actor: 'pilot',
  target: 'box',
  position: [-0.24, 1.22, 0.46],
  socket: 'tip',
  hand: 'r',
  direction: [0, 0, 1],
  intensity: 1,
  charge: 0,
  level: 1,
  duration: 51,
}
export const facts = { permitted: true }
export function library(acquire) {
  return nativeActions({
    acquire,
    ports: ['emit', 'push'],
    cues: ['click', 'wind', 'chime'],
    effects: {
      light: {
        version: 1,
        seed: 31,
        components: [
          { type: 'halo', size: 0.43, sizeCurve: [0.14, 0.65, 1], color: '#ff9c52', duration: 0.86 },
          { type: 'sphere', size: 0.065, sizeCurve: [0.16, 0.67, 1], color: '#ffeab2', duration: 0.86 },
          {
            type: 'particles',
            rate: 46,
            size: 0.032,
            color: '#fff1b3',
            duration: 0.85,
            life: 0.42,
            speed: 0.34,
            spread: 2.1,
          },
        ],
      },
      flare: {
        version: 1,
        seed: 7,
        components: [
          { type: 'sparks', duration: 0.32, burst: 26, speed: 1.5, life: 0.3 },
          { type: 'wave', duration: 0.31, size: 0.47, color: '#ffb142' },
        ],
      },
    },
  })
}

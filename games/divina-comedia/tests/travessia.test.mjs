import test from 'node:test'
import {travel} from './traveller.mjs'
// The traveller uses movement, casting, melee and normal interactions.
// No teleport, forced damage, invulnerability or item grants.
for (const origin of ['fire', 'ice', 'pull'])
  test('Jornada completa a pé e de barca a 60 Hz · ' + origin, () => {
    travel(origin)
  })

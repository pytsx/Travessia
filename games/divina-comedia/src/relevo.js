import { gameSpec } from '../game.js'
import { generateWorld,generateWorldSteps } from '@travessia/engine'
export { noise, newSeed } from '@travessia/engine'
// One immutable height field per loaded region. The renderer and the
// simulation share the same SW–NE triangle diagonal, including on banks.
export const limit = gameSpec.world.size[0] / 2,
  extent = limit + gameSpec.world.margin,
  resolution = gameSpec.world.resolution
export function relief(i, seed) {
  return { ...generateWorld({ ...gameSpec.world, ...gameSpec.variants[i], seed }), i }
}

export function* reliefSteps(i,seed){return {...(yield* generateWorldSteps({...gameSpec.world,...gameSpec.variants[i],seed})),i}}

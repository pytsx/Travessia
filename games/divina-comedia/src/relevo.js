import { gameSpec } from '../game.js'
import { generateWorld,generateWorldSteps } from '@travessia/engine'
export { noise, newSeed } from '@travessia/engine'
// One immutable height field per loaded region. The renderer and the
// simulation share the same SW–NE triangle diagonal, including on banks.
export const limit = gameSpec.world.size[0] / 2,
  extent = limit + gameSpec.world.margin,
  resolution = gameSpec.world.resolution
// Authored native Selva material only. The shared Studio v1 height profile
// and editable crop source retain their original declared material palette.
const selvaDeposit={version:1,material:'river-sand',bankRange:[.7,7.8],clearance:.16,slopeLimit:.72,patchSize:9,
  centerReserve:13.5,routeReserve:4.5,rimReserve:4,protectedBoxes:[{minX:29,maxX:47,minZ:-21,maxZ:-10}]}
function nativeSpec(i,seed){const spec={...gameSpec.world,...gameSpec.variants[i],seed};return i===0?{...spec,valley:{...spec.valley,surfaceDeposit:selvaDeposit}}:spec}
export function relief(i, seed) {
  return { ...generateWorld(nativeSpec(i,seed)), i }
}

export function* reliefSteps(i,seed){return {...(yield* generateWorldSteps(nativeSpec(i,seed))),i}}

import { generateWorld } from '@travessia/engine'
import { gameSpec } from '../game.js'

export function cityMap(seed = gameSpec.world.seed) {
  return generateWorld({ ...gameSpec.world, seed })
}

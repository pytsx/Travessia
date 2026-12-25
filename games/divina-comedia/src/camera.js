import { sweepCamera } from '@travessia/engine'
export function boom(game, dx, dy, dz) {
  const { p, field, obstacles } = game
  return sweepCamera(
    p,
    game.eye(p),
    obstacles,
    (x, z) => Math.max(field.height(x, z), field.depth(x, z) > 0 ? field.surface(x) : -Infinity),
    dx,
    dy,
    dz,
  )
}

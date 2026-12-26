import { terrainGrid, noise, random } from '@travessia/engine'

export function cityMap(seed) {
  const n = noise(seed)
  const terrain = terrainGrid(
    500,
    500,
    (x, z) => 8 * n(x / 165, z / 165) + 1.3 * n(x / 72 + 12, z / 72 - 5),
  )
  const lots = new Map()
  for (let x = -5; x < 5; x++)
    for (let z = -5; z < 5; z++) {
      const rng = random(seed ^ Math.imul(x, 73856093) ^ Math.imul(z, 19349663))
      const blocks = []
      const count = rng() < 0.38 ? 2 : 3
      const lane = rng() < 0.56 ? 8 : 0
      const size = (76 - lane * (count - 1)) / count
      const district = Number(x >= 0) + 2 * Number(z >= 0)
      for (let i = 0; i < count; i++)
        for (let j = 0; j < count; j++) {
          const u = x * 100 + 12 + (i + 0.5) * size + i * lane,
            v = z * 100 + 12 + (j + 0.5) * size + j * lane
          const floors = 2 + Math.floor(rng() * [6, 10, 3, 5][district])
          const footing = terrain.foundation(u, v, size, size, terrain.height(u, v) + 0.16, 4)
          blocks.push({
            footing,
            floors,
            lane,
            east: i === count - 1,
            west: !i,
            north: !j,
            south: j === count - 1,
          })
        }
      lots.set(x + ',' + z, blocks)
    }
  // Adjacent cuts can lower shared edge vertices. Fit supports after all cuts.
  for (const blocks of lots.values())
    for (const lot of blocks) {
      const { x, z, width, depth, level } = lot.footing
      lot.footing = terrain.foundation(x, z, width, depth, level, 0)
    }
  function occupied(x, z, r) {
    const blocks = lots.get(Math.floor(x / 100) + ',' + Math.floor(z / 100))
    return (
      blocks?.some(
        ({ footing: f }) =>
          Math.abs(f.x - x) < f.width / 2 + r && Math.abs(f.z - z) < f.depth / 2 + r,
      ) ?? false
    )
  }
  return { seed, height: terrain.height, lots, occupied }
}

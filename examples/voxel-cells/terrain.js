import { prototypePhysicalMaterials as profiles } from '@travessia/engine/physical-materials'
import { voxelCellRecipe, voxelRecipe } from '@travessia/engine/voxel-world'

// One authored experiment, in native lattice units. No campaign state.
export const terrain = voxelRecipe({
  version: 1,
  seed: 234890,
  chunks: [3, 2, 2],
  cellSize: 0.5,
  ground: 8.75,
  relief: 1.75,
  cave: { y: 4.1, z: 8, radius: 2.65 },
  materials: ['dry-loam', 'river-sand', 'fractured-scree'],
  mechanics: { version: 1, profiles },
  brush: { version: 1, mode: 'signed-sphere' },
})
export const recipe = voxelCellRecipe(terrain)

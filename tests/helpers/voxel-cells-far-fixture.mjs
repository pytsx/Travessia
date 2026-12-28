// Shared controlled sampled world for CPU/native browser compatibility proof; no campaign content.
import {voxelCellRecipe} from '../../engine/src/voxel-world.js'
import {bakeVoxelHeightfieldSource} from '../../engine/src/voxel-heightfield-source.js'
import {prototypePhysicalMaterials} from '../../engine/src/physical-materials.js'
const chunks=[2,2,2],cellSize=.5,materials=['dry-loam','fractured-scree']
const source=bakeVoxelHeightfieldSource({origin:[-4,0,-4],chunks,cellSize,paletteSize:2,deepMaterial:1,heightAt:()=>3.2,materialAt:()=>0})
const terrain={version:1,seed:234890,chunks,cellSize,ground:4,relief:0,cave:null,materials,mechanics:{version:1,profiles:Object.fromEntries(materials.map(id=>[id,prototypePhysicalMaterials[id]]))},heightfieldSource:source,residency:{version:1,mode:'streamed'}}
export const recipe=voxelCellRecipe(terrain),src=[7,6,8],dst=[9,7,8],key='0,0,0',position={x:-.5,y:3,z:0}

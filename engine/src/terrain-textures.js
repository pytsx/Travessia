// Shared optional terrain texture pack. Callers choose palette/usage.
// Exact original CC0 Poly Haven WebP bytes; no new texture generation.
import forest from '../assets/terrain/forest_ground_04.webp'
import moss from '../assets/terrain/mossy_rock.webp'
import rocky from '../assets/terrain/rocky_terrain_02.webp'
export const terrainTextureSources=Object.freeze({forest,moss,rocky})
import * as T from 'three'
export function terrainTextureFromImage(image){
  const tile=new T.Texture(image)
  tile.colorSpace=T.SRGBColorSpace
  tile.needsUpdate=true
  tile.anisotropy=4
  tile.wrapS=tile.wrapT=T.MirroredRepeatWrapping
  return tile
}
export async function loadTerrainTexturePack(){
  const entries=await Promise.all(Object.entries(terrainTextureSources).map(async ([key,src])=>{
    const image=new Image();image.src=src;await image.decode()
    return [key,image]
  }))
  return Object.fromEntries(entries.map(([key,image])=>[key,terrainTextureFromImage(image)]))
}

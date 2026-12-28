// Optional Studio document adapter. The engine remains the only voxel recipe,
// field, delta and mesh authority. First host slice is static editor-only.
import {voxelRecipe,createVoxelField,voxelBudget} from '@travessia/engine/voxel-world'
import {prototypePhysicalMaterials} from '@travessia/engine/physical-materials'
import {environmentValues} from './environment.js'
const plain=o=>!!o&&Object.getPrototypeOf(o)===Object.prototype
export const voxelPreset=()=>structuredClone(voxelRecipe({version:1,seed:318726,chunks:[2,2,2],cellSize:1.25,ground:6.5,relief:.6,
 cave:{y:2.5,z:8,radius:1.5},materials:['dry-loam','river-sand','fractured-scree'],mechanics:{version:1,profiles:Object.fromEntries(['dry-loam','river-sand','fractured-scree'].map(id=>[id,prototypePhysicalMaterials[id]]))}}))
function flatResidentRecipe(input){
 const recipe=voxelRecipe(input)
 if(recipe.chunks[0]!==recipe.chunks[2]||recipe.residency!==undefined||recipe.chunks.reduce((a,b)=>a*b,1)>voxelBudget.maxChunks)
  throw RangeError('A prévia volumétrica requer domínio X/Z quadrado e residente.')
 return recipe
}
export function validateStudioVoxelTerrain(value){
 if(value===undefined)return undefined
 if(!plain(value)||value.version!==1||!Object.hasOwn(value,'recipe')||Object.keys(value).some(k=>!['version','recipe','snapshot'].includes(k)))
  throw RangeError('Terreno volumétrico v1 inválido.')
 const recipe=flatResidentRecipe(value.recipe)
 const field=createVoxelField(recipe,value.snapshot??null)
 if(Object.hasOwn(value,'snapshot')&&value.snapshot===null)throw RangeError('Snapshot volumétrico inválido.')
 return {version:1,recipe:structuredClone(recipe),...(value.snapshot!==undefined?{snapshot:field.snapshot()}:{})}
}
const conflicts=['terrainProfile','worldSize','water','riverCrossing','boundaryTopology','sceneSegments','navigation','building','prefabs','operations','audio','stormEvent','studioRecipes']
export function validateStudioVoxelDocument(doc){
 const value=validateStudioVoxelTerrain(doc?.voxelTerrain)
 if(!value)return undefined
 const incompatible=conflicts.find(k=>doc[k]!==undefined)
 const env=environmentValues(doc)
 if(doc.playProfile?.camera?.startPOV==='third')throw RangeError('Terreno volumétrico: use câmera inicial em primeira pessoa; terceira pessoa ainda indisponível.')
 if(incompatible||!Array.isArray(doc.entities)||doc.entities.length||env.mode!=='outdoor'||env.surface!=='plain')
  throw RangeError('Prévia volumétrica: use cena vazia, Ambiente exterior / superfície simples, sem outros perfis, objetos ou operações.'+(incompatible?' Conflito: '+incompatible+'.':''))
 return value
}
export function voxelDocumentBounds(value){
 const r=flatResidentRecipe(value?.recipe),cells=r.chunks[0]*voxelBudget.chunkCells,extent=cells*r.cellSize/2
 return Object.freeze({playable:extent-r.cellSize,extent,width:2*extent,resolution:cells,step:r.cellSize,vertices:null})
}
// This is deliberately a zero datum, not a query for terrain elevation.
// Used only for static preview ports; all geometry/picking is native mesh.
export function voxelPreviewDatum(value){
 const b=voxelDocumentBounds(value),zero=()=>0
 return {voxelDatum:true,step:b.step,resolution:b.resolution,bounds:{x:b.playable,z:b.playable},height:zero,bed:zero,cameraHeight:zero,
  depth:zero,submerged:zero,pace:()=>1,drift:()=>({dx:0,dz:0})}
}
export function createVoxelTerrainAuthor({document:read,edit,canEdit=()=>true}){
 if(![read,edit,canEdit].every(f=>typeof f==='function'))throw TypeError('Invalid Studio voxel authoring ports')
 return {
  read:()=>validateStudioVoxelTerrain(read().voxelTerrain),
  apply(recipe,{resetSnapshot=false}={}){
   if(!canEdit())throw Error('Finalize a edição atual.')
   const previous=validateStudioVoxelTerrain(read().voxelTerrain)
   const nextRecipe=structuredClone(voxelRecipe(recipe))
   const changed=!previous||JSON.stringify(previous.recipe)!==JSON.stringify(nextRecipe)
   if(previous?.snapshot&&changed&&!resetSnapshot)throw Error('A receita mudou; confirme a remoção explícita das edições volumétricas.')
   if(!changed&&(!resetSnapshot||!previous?.snapshot))return false
   const value=validateStudioVoxelTerrain({version:1,recipe:nextRecipe,...(!changed&&!resetSnapshot&&previous?.snapshot?{snapshot:previous.snapshot}:{})})
   edit(doc=>{doc.voxelTerrain=value;validateStudioVoxelDocument(doc)})
   return true
  },
  reset(){if(!canEdit())throw Error('Finalize a edição atual.');if(read().voxelTerrain===undefined)return false;edit(doc=>{delete doc.voxelTerrain});return true}
 }
}

// One explicit author transaction after the actual native mesh/collider
// commit. Failed/denied requests never add history. Restore native from the
// last accepted document if the post-commit document gate unexpectedly fails.
export function commitVoxelAuthorEdit({document:read,edit,nativeEdit,restore,canEdit},request){
 if(![read,edit,nativeEdit,restore,canEdit].every(f=>typeof f==='function')||!canEdit())throw Error('Finalize a edição atual.')
 const before=validateStudioVoxelTerrain(read().voxelTerrain)
 if(!before||request?.revision!==(before.snapshot?.revision??0))throw Error('Revisão volumétrica desatualizada.')
 let result
 try{result=nativeEdit(request)}catch(error){restore();throw error}
 if(result?.status!=='committed')return result
 try{
  const after=validateStudioVoxelTerrain({...before,snapshot:result.snapshot})
  if(after.snapshot.revision!==result.revision||after.snapshot.revision!==request.revision+1)throw Error('Recibo volumétrico incompatível.')
  edit(doc=>{doc.voxelTerrain=after;validateStudioVoxelDocument(doc)})
 }catch(error){restore();throw error}
 return result
}

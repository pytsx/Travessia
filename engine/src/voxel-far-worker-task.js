// Pure committed source/reducer worker; no renderer, physics or action authority.
import {createVoxelField} from './voxel-world.js'
import {reduceVoxelFarMesh,voxelFarBudget} from './voxel-far-lod.js'
const exact=(o,keys)=>!!o&&Object.getPrototypeOf(o)===Object.prototype&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k))
const integer=n=>Number.isSafeInteger(n)&&n>=0
export function createVoxelFarWorkerTask(){let field=null,recipe=null,recipeKey=null,generation=null,mesher='tetra'
 return function process(message){const {version,ticket}=message??{},id=ticket?.id
  try{
   const select=Object.hasOwn(message,'mesher')
   if(select&&(field||message.mesher!=='dual'))throw RangeError('Invalid far extractor')
   const keys=['version','ticket',...(select?['mesher']:[]),...(Object.hasOwn(message,'recipe')?['recipe']:[]),...(Object.hasOwn(message,'snapshot')?['snapshot']:[])]
   if(!exact(message,keys)||version!==1||!exact(ticket,['generation','id','revision','keyRevision','nearEpoch','key','recipeKey'])||![ticket.generation,id,ticket.revision,ticket.keyRevision,ticket.nearEpoch].every(integer)||ticket.keyRevision>ticket.revision||typeof ticket.key!=='string'||typeof ticket.recipeKey!=='string')throw RangeError('Invalid far worker ticket')
   if(field){if(ticket.generation!==generation||ticket.recipeKey!==recipeKey||Object.hasOwn(message,'recipe')||ticket.revision<field.revision)throw RangeError('Stale far worker source')}
   else{if(!Object.hasOwn(message,'recipe')||!Object.hasOwn(message,'snapshot'))throw RangeError('Missing far worker source');recipe=message.recipe;generation=ticket.generation;mesher=select?'dual':'tetra'}
   if(Object.hasOwn(message,'snapshot')){if(field&&ticket.revision===field.revision)throw RangeError('Duplicate far worker snapshot');if(!message.snapshot||message.snapshot.revision!==ticket.revision||message.snapshot.recipeKey!==ticket.recipeKey)throw RangeError('Invalid far worker snapshot');const next=createVoxelField(recipe,message.snapshot,{mesher});if(!next.recipe.residency||!next.recipe.heightfieldSource||next.keys.length>voxelFarBudget.maxWorldChunks)throw RangeError('Invalid far worker recipe');const canonical=next.cells?.contract??next.recipe;if(JSON.stringify(canonical)!==ticket.recipeKey)throw RangeError('Far worker canonical source mismatch');field=next;recipe=canonical;recipeKey=ticket.recipeKey}
   if(!field||field.revision!==ticket.revision||!field.keys.includes(ticket.key))throw RangeError('Far worker snapshot unavailable')
   const k=ticket.key.split(',').map(Number),min=field.position(...k.map(x=>x*8)),max=field.position(...k.map(x=>x*8+8)),reduced=reduceVoxelFarMesh(field.mesh(ticket.key),{min,max,cellSize:field.recipe.cellSize})
   return {message:{version:1,id,ticket:{...ticket},reduced},transfer:[reduced.vertices.buffer,reduced.normals.buffer,reduced.uv.buffer,reduced.indices.buffer]}
  }catch(error){return {message:{version:1,id,error:String(error)},transfer:[]}}
 }
}

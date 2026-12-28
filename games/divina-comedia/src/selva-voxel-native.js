import {createVoxelEditAdmission} from '@travessia/engine/voxel-edit-admission'
import {indexObstacles} from '@travessia/engine'
import {gameSpec} from '../game.js'
// A deliberately clear, identifiable dry trail lane. The original taller
// solids are never removed; optional ground cover is omitted here only.
export const selvaEditLane=2.75
export function anchorSelvaVoxelProps(proof,character){
 character.sync([])
 const anchored=proof.objects.map(o=>{
  const hit=character.surfaces.sampleFootprint({x:o.x,y:o.y,z:o.z},2,2)
  if(!hit||!Number.isFinite(hit.point.y))throw Error('Original Selva prop has no native voxel support')
  return {...o,y:hit.point.y,nativeDelta:hit.point.y-o.y,nativeNormal:{...hit.normal}}
 })
 return anchored
}
export function selvaVoxelPlacement(proof,character,anchored){
 const field=proof.original.field,bySource=new Map(anchored.map(o=>[o.source.x+','+o.source.z,o]))
 const min=proof.source.origin,maxX=min[0]+proof.recipe.chunks[0]*8*proof.recipe.cellSize,maxZ=min[2]+proof.recipe.chunks[2]*8*proof.recipe.cellSize
 function inCrop(x,z){return x>=min[0]&&x<=maxX&&z>=min[2]&&z<=maxZ}
 const bare=(x,z)=>Math.abs(x-field.path(z))<=selvaEditLane
 // Called before registration of the native props, so samples see actual
 // terrain triangles only. Source offsets for the authored vegetation remain.
 function place(kind,x,y,z){
  if(!inCrop(x,z))return null
  const p=proof.transform.toVoxel([x,y,z]),object=bySource.get(x+','+z)
  if(object&&(kind==='wood'&&object.kind==='tree'||kind==='stone'&&object.kind==='rock'))return [p[0],p[1]+object.nativeDelta,p[2]]
  if(bare(x,z))return null
  const original=field.bed(x,z),base=proof.transform.toVoxel([x,original,z])[1]
  const hit=character.surfaces.sampleFootprint({x:p[0],y:base,z:p[2]},2,2)
  if(!hit)return null // protective edge/no physical support, no floating cover
  return [p[0],p[1]+hit.point.y-base,p[2]]
 }
 return {place,bare,sampleTerrain(x,z){const p=proof.transform.toSource([x,0,z]);return proof.transform.toVoxel([p[0],field.bed(p[0],p[2]),p[2]])[1]}}
}
export function selvaVoxelEditAdmission({proof,game,props}){
 const safe=createVoxelEditAdmission({actors:()=>[{x:game.p.x,y:game.p.y+(game.p.support||0),z:game.p.z,r:game.p.r,height:gameSpec.character.height},
  ...props().map(o=>({x:o.x,y:o.y,z:o.z,r:o.r,height:o.h}))],rigidWorld:null})
 return request=>{
  if(!safe(request))return false
  const {min,max}=request.bounds
  // Check closed actual affected XZ halo, including corners and integer
  // source columns. Extra margin compensates the smooth meandering path.
  const a=proof.transform.toSource(min),b=proof.transform.toSource(max)
  for(let z=a[2];z<=b[2]+1e-8;z+=.25)for(const x of [a[0],b[0]])
   if(Math.abs(x-proof.original.field.path(z))>selvaEditLane-.08)return false
  for(const x of [a[0],b[0]])if(Math.abs(x-proof.original.field.path(b[2]))>selvaEditLane-.08)return false
  return true
 }
}
export function attachSelvaVoxelSolids(game,props){
 game.scenery=props;game.obstacles=props.filter(o=>o.solid);indexObstacles(game.obstacles)
 game.syncMotion()
}

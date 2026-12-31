import * as T from '@travessia/engine/three'
// Visual ownership only. Architecture owns its original fallback materials
// and geometry; the finish binding owns and releases shared PBR leases.
// Repainting never mutates a borrowed material or recreates a mesh.
import {surfaceRecipe,surfacePool,surfaceBytes} from '@travessia/engine/pbr-surfaces'
export function constructionFinishPool(bakeCache=null){
 // The plan permits 32 live recipe IDs; one extra lease allows an atomic
 // replacement while the former material is still visible.
 return surfacePool({budgetBytes:33*surfaceBytes(0),bakeCache})
}
export function bindConstructionFinishes(root,pool){
 const slots=new Map(),live=new Map()
 let disposed=false,detailKey=null,detailMaterial=null
 root.traverse(mesh=>{
  if(!mesh.isMesh)return
  if(!slots.has(mesh.name))slots.set(mesh.name,[])
  slots.get(mesh.name).push({mesh,fallback:mesh.material})
 })
 function apply(input={}){
  if(disposed)throw Error('Acabamentos encerrados')
  const wanted=new Map(Object.entries(input).map(([slot,value])=>{
   if(!slots.has(slot))throw Error('Acabamento não existe nesta peça')
   const recipe=surfaceRecipe(value)
   return [slot,{recipe,key:JSON.stringify(recipe)}]
  })),acquired=new Map()
  try{
   for(const [slot,value] of wanted)if(live.get(slot)?.key!==value.key)
    acquired.set(slot,{...value,lease:pool.acquire(value.recipe,0)})
  }catch(e){for(const x of acquired.values())x.lease.release();throw e}
  for(const [slot,meshes] of slots){
   const old=live.get(slot),next=acquired.get(slot)
   if(!next&&wanted.has(slot))continue
   if(!next&&!old)continue
   for(const {mesh,fallback} of meshes)mesh.material=next?(next.key===detailKey&&detailMaterial?detailMaterial:next.lease.material):fallback
   if(next)live.set(slot,next)
   else live.delete(slot)
   old?.lease.release()
  }
 }
 function setDetail(key,material){
  if(disposed)return
  detailKey=key;detailMaterial=material
  for(const [slot,value] of live)for(const {mesh} of slots.get(slot))mesh.material=key===value.key&&material?material:value.lease.material
 }
 // Bounds only for actual painted, visible slots. Called at LOD cadence.
 const bounds=new T.Box3()
 function* candidates(camera){
  if(disposed||!root.visible)return
  for(const [slot,value] of live)for(const {mesh} of slots.get(slot)){
   if(!mesh.visible)continue
   mesh.updateWorldMatrix(true,false)
   if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox()
   bounds.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld)
   yield {recipe:value.recipe,distance:bounds.distanceToPoint(camera)}
  }
 }
 function dispose(){
  if(disposed)return
  disposed=true
  for(const [slot,meshes] of slots)for(const {mesh,fallback} of meshes)mesh.material=fallback
  for(const x of live.values())x.lease.release()
  live.clear()
 }
 return {apply,dispose,setDetail,candidates}
}

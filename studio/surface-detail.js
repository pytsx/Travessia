// Presentation only. One active 512² recipe across the viewport. Its
// 256² source and habitat uniforms remain live during loading and eviction.
import * as T from '@travessia/engine/three'
import {surfaceBakeCache,surfaceBytes,surfaceDetailResidency,surfacePool} from '@travessia/engine/pbr-surfaces'

export function studioSurfaceDetail(){
 const cache=surfaceBakeCache(),pool=surfacePool({budgetBytes:surfaceBytes(2),bakeCache:cache,cooperativeFallback:true})
 const uses=new Set(),vp=new T.Matrix4(),frustum=new T.Frustum(),bounds=new T.Box3(),sphere=new T.Sphere()
 let selector=null,previous=null,retiring=false,activeKey=null,activeSource=null
 function setMaps(use,source){
   // All the occurrences have their own clone, including those sharing a
   // recipe. Keep the AO slot free if its coat already uses packed R.
   const m=use.material
   m.map=source.map;m.normalMap=source.normalMap;m.roughnessMap=source.roughnessMap
   if(m.aoMap)m.aoMap=source.aoMap
 }
 function bind(key,source){
   for(const use of uses)setMaps(use,use.key===key?source:use.base)
   activeKey=key;activeSource=source
 }
 function register(root,lease,response){
   const use={root,material:response.material,base:lease.material,recipe:lease.recipe,key:JSON.stringify(lease.recipe)}
   uses.add(use)
   // The selector publishes only on a change of recipe. Occurrences added
   // while that recipe is already resident must borrow the same maps now.
   if(use.key===activeKey)setMaps(use,activeSource)
   selector??=surfaceDetailResidency(pool)
   return {dispose(){
     if(!uses.delete(use))return
     setMaps(use,use.base)
     if(!uses.size){
       selector.dispose(bind)
       // A cache hit can have produced a lease whose promise has not
       // delivered it yet. A cancelled bake drains on the next task.
       retiring=pool.preparationStats.pending!==0||pool.stats.materials!==0
       selector=null;previous=null
     }
   }}
 }
 function* collect(cam){
   cam.updateMatrixWorld()
   vp.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)
   frustum.setFromProjectionMatrix(vp)
   for(const {root,recipe} of uses){
     if(!root.visible)continue
     bounds.setFromObject(root).getBoundingSphere(sphere)
     if(!frustum.intersectsSphere(sphere))continue
     yield {recipe,distance:Math.max(0,sphere.distanceToPoint(cam.position))}
   }
 }
 function update(cam,now){
   if(!selector)return
   if(retiring){
     if(pool.preparationStats.pending||pool.stats.materials)return
     retiring=false
   }
   // This delta controls optical residency while editing a paused world.
   // Never advances simulation, weather or a biological layer.
   const dt=previous===null?0:Math.max(0,(now-previous)/1000)
   previous=now
   selector.update(dt,()=>collect(cam),bind)
 }
 return {register,update,get receipt(){return {detail:selector?.receipt,cache:cache.stats,maps:pool.stats,pending:pool.preparationStats.pending}}}
}

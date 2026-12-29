// Campaign visual adaptation only: native scenery remains the authority for
// location, trunk radius, height, seed and collision. Two reusable geometries
// bound draw groups; the shared generator owns all branches and foliage.
import * as T from '@travessia/engine/three'
import {generateProceduralTree,proceduralTreeVariants} from '@travessia/engine/procedural-trees'
import {vegetationWindPadding} from '@travessia/engine/graphics'
import {vegetationParts} from '@travessia/engine/vegetation-catalogue'
export const campaignTreeVariants=Object.freeze(['forest_oak_young','forest_oak_mature'])
export function campaignTreeVariant(seed,{x,z}){
  let n=(seed^Math.imul(Math.round(x*1024),0x9e3779b1)^Math.imul(Math.round(z*1024),0x85ebca6b))>>>0
  n=Math.imul(n^(n>>>16),0x7feb352d);n=Math.imul(n^(n>>>15),0x846ca68b)
  return campaignTreeVariants[(n^(n>>>16))&1]
}
export function campaignTreeMode(testKey,experimentalPlacement=false){
  if(Object.hasOwn(proceduralTreeVariants,testKey))return testKey
  return testKey==='original'||experimentalPlacement?'original':'campaign'
}
// Raw model data has no GPU resources. One copy per selected catalogue key
// across chapter visits; the existing scene owns/disposes native geometry.
const models=new Map()
export function campaignTreeModel(key){
  if(!campaignTreeVariants.includes(key))throw TypeError('Invalid campaign tree variant')
  if(models.has(key))return models.get(key)
  const model=generateProceduralTree(proceduralTreeVariants[key]),factor=4.5/model.height
  const box=new T.Box3(),point=new T.Vector3();let padding=0
  for(const kind of ['wood','leaf'])for(const [data] of model[kind])for(let i=0;i<data.length;i+=5){
    data[i]*=factor;data[i+1]*=factor;data[i+2]*=factor
    point.set(data[i],data[i+1],data[i+2]);box.expandByPoint(point)
    padding=Math.max(padding,vegetationWindPadding((Math.max(0,point.y)/vegetationParts[kind].bendHeight)**2,vegetationParts[kind]))
  }
  const result={wood:model.wood,leaf:model.leaf,baseRadius:model.radius*factor,box,padding,stats:model.stats}
  models.set(key,result);return result
}
export function campaignTreeScale(model,{r,h}){
  // Use the actual authored collision trunk radius instead of inferring it
  // from height. Roots penetrate the ground, branches can lean/overhang.
  if(!(r>0&&h>0&&Number.isFinite(r)&&Number.isFinite(h)))throw TypeError('Invalid authored tree extent')
  return [r/model.baseRadius,h/4.5,r/model.baseRadius]
}
export function campaignTreeBounds(model,descriptor){
  // All visual LODs, with native batch-space wind allowance. Union with the
  // original culling sphere: the new canopy never clips early.
  const box=model.box.clone().applyMatrix4(descriptor.m).expandByScalar(model.padding)
  descriptor.bounds.union(box.getBoundingSphere(new T.Sphere()))
  return descriptor
}

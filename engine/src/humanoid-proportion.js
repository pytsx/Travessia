// Original rest-shape deformation for an existing humanoid skin. Changes
// authored bind translations and vertices once, never animated bone scale.
import * as T from 'three'
const cache=new WeakMap()
export const creatureArmProportion=Object.freeze({upperArm:1.36,forearm:1.64})
const vector=v=>new T.Vector3(...v)
const clamp01=x=>Math.max(0,Math.min(1,x))

export function proportionHumanoid(source,{upperArm=1,forearm=1}={}){
 if(!source?.rig||!source.points||!source.joints||!source.weights||!source.indices)throw new TypeError('Humanoid source required')
 if(![upperArm,forearm].every(x=>Number.isFinite(x)&&x>=1&&x<=1.8))throw new RangeError('Invalid arm proportion')
 if(upperArm===1&&forearm===1)return source
 let variants=cache.get(source);if(!variants)cache.set(source,variants=new Map())
 const key=upperArm+':'+forearm
 if(variants.has(key))return variants.get(key)
 const rig=source.rig.map(([n,p,v,q])=>[n,p,[...v],[...q]])
 const names=new Map(rig.map(([n],i)=>[n,i]))
 function globals(list){
   const matrix=new Array(list.length)
   function at(i){
     if(matrix[i])return matrix[i]
     const [,p,v,q]=list[i],m=new T.Matrix4().compose(vector(v),new T.Quaternion(...q).normalize(),new T.Vector3(1,1,1))
     return matrix[i]=p>=0?at(p).clone().multiply(m):m
   }
   return list.map((_,i)=>at(i))
 }
 const before=globals(rig),segment=new Map()
 for(const side of ['l','r']){
   const u=names.get('upperarm_'+side),e=names.get('lowerarm_'+side),h=names.get('hand_'+side)
   if([u,e,h].some(i=>i==null)||rig[e][1]!==u||rig[h][1]!==e)throw new Error('Arm chain missing')
   rig[e][2]=rig[e][2].map(x=>x*upperArm)
   rig[h][2]=rig[h][2].map(x=>x*forearm)
   segment.set(u,e);segment.set(e,h)
 }
 const after=globals(rig)
 const pos=m=>new T.Vector3().setFromMatrixPosition(m)
 const shifts=before.map((m,i)=>pos(after[i]).sub(pos(m)))
 const entries=before.map((m,i)=>{
   const child=segment.get(i),origin=pos(m)
   const axis=child==null?null:pos(before[child]).sub(origin)
   return {origin,axis,shift:shifts[i],extent:child==null?null:shifts[child].clone().sub(shifts[i])}
 })
 const points=[],v=new T.Vector3(),d=new T.Vector3(),s=new T.Vector3()
 // Smooth skin-weight blend between exact joint translations. Inside each
 // elongated segment, a point's axial coordinate retains its proportional
 // location; fingers/wrist descendants are only translated, never scaled.
 for(let i=0;i<source.points.length/3;i++){
   v.fromArray(source.points,3*i);d.set(0,0,0);let total=0
   for(let k=0;k<4;k++){
     const w=source.weights[i*4+k];if(!w)continue
     const e=entries[source.joints[i*4+k]]
     s.copy(e.shift)
     if(e.axis)s.addScaledVector(e.extent,clamp01(v.clone().sub(e.origin).dot(e.axis)/e.axis.lengthSq()))
     d.addScaledVector(s,w);total+=w
   }
   if(total)d.multiplyScalar(1/total)
   points.push(...v.add(d).toArray())
 }
 // Recompute normals from the new topology. Preserve the source's split
 // hard edges while smoothing duplicate positions along UV seams that
 // originally had the same normal.
 const geo=new T.BufferGeometry()
 geo.setIndex(source.indices);geo.setAttribute('position',new T.Float32BufferAttribute(points,3));geo.computeVertexNormals()
 const normals=Array.from(geo.getAttribute('normal').array),smooth=new Map()
 if(source.normals){
   for(let i=0;i<points.length;i+=3){
     const sig=[...source.points.slice(i,i+3),...source.normals.slice(i,i+3)].map(x=>Math.round(x*1e5)).join(',')
     if(!smooth.has(sig))smooth.set(sig,{sum:new T.Vector3(),indices:[]})
     const row=smooth.get(sig)
     row.sum.add(v.fromArray(normals,i));row.indices.push(i)
   }
   for(const {sum,indices} of smooth.values())if(indices.length>1&&sum.lengthSq()>1e-12){sum.normalize();for(const i of indices)sum.toArray(normals,i)}
 }
 geo.dispose()
 const result={...source,rig,points,normals};variants.set(key,result);return result
}

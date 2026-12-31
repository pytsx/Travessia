// Optional diagnostic view of surface-basin, through the native water shader.
// A moving, nonplanar shallow surface cannot use one planar reflector honestly;
// use existing sky fallback (plane:null), no extra reflection pass or renderer.
import * as T from 'three'
import {waterSurface} from './water.js'
import {waves} from './waves.js'
import {surfaceBasinLimits} from './surface-basin.js'
export function surfaceBasinView(scene,basin,{sky,ripples,deep=0x1d5b57,shallow=0x75a694,roughness=.27,bedOptics}={}){
 if(typeof basin?.surfaceInto!=='function')throw TypeError('Missing surveyed surface basin')
 const n=surfaceBasinLimits.vertices,position=new Float32Array(n*3),depth=new Float32Array(n),geometry=new T.BufferGeometry()
 const p=new T.BufferAttribute(position,3).setUsage(T.DynamicDrawUsage),d=new T.BufferAttribute(depth,1).setUsage(T.DynamicDrawUsage)
 geometry.setAttribute('position',p);geometry.setAttribute('depth',d);geometry.setDrawRange(0,0)
 let last=-1,water
 function publish(){
  if(last===basin.generation)return false
  const result=basin.surfaceInto(position,depth);last=result.generation
  geometry.setDrawRange(0,result.count)
  if(result.bounds){
   const b=result.bounds,lo=new T.Vector3(...b.slice(0,3)),hi=new T.Vector3(...b.slice(3))
   geometry.boundingBox=new T.Box3(lo,hi).expandByScalar(1.5)
   geometry.boundingSphere=geometry.boundingBox.getBoundingSphere(new T.Sphere())
  }else{geometry.boundingBox=new T.Box3(new T.Vector3(),new T.Vector3());geometry.boundingSphere=new T.Sphere(new T.Vector3(),0)}
  p.needsUpdate=d.needsUpdate=true
  if(water){water.mesh.visible=result.count>0;water.update(result.tick/60,null)}
  return true
 }
 publish()
 try{
  water=waterSurface(scene,{geometry,sky,ripples,deep,shallow,roughness,bedOptics,field:waves([]),plane:null,current:[0,0]})
 }catch(error){geometry.dispose();throw error}
 // waterSurface computes initial boundingBox from the full allocated
 // buffers; restore the exact submitted bounds before a real render.
 last=-1;publish()
 return Object.freeze({mesh:water.mesh,publish,dispose(){water.dispose()}})
}

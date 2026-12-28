// Original Selva data sampled for a small dry-bank voxel proof. Game-owned
// source configuration/art choices stay here; engine import remains generic.
import {layout} from './mundo.js'
import {bakeVoxelHeightfieldSource,voxelSourceTransform} from '@travessia/engine/voxel-heightfield-source'
import {prototypePhysicalMaterials} from '@travessia/engine/physical-materials'
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n))
export const selvaVoxelCrop=Object.freeze({seed:234890,origin:Object.freeze([-12,-2,31]),chunks:Object.freeze([3,1,3]),cellSize:1})
export const selvaVoxelFineCrop=Object.freeze({seed:234890,origin:Object.freeze([-6,-2,37]),chunks:Object.freeze([3,1,3]),cellSize:.5})
export const selvaVoxelStreamedCrop=Object.freeze({seed:234890,origin:Object.freeze([-12,-2,31]),chunks:Object.freeze([6,2,6]),cellSize:.5})
const palette=Object.freeze(['dry-loam','fractured-scree'])
export function bakeSelvaVoxelProof({fine=false,natural=false,streamed=false}={}){
 if(streamed&&(!fine||!natural))throw RangeError('Streamed Selva requires natural fine grid')
 if(natural&&!fine)throw RangeError('Natural Selva requires fine grid')
 const crop=streamed?selvaVoxelStreamedCrop:fine?selvaVoxelFineCrop:selvaVoxelCrop,original=layout(0,crop.seed),field=original.field
 const {origin,chunks,cellSize}=crop,upper=[origin[0]+chunks[0]*8*cellSize,origin[2]+chunks[2]*8*cellSize]
 // Match original trail/rock mask inputs. It is a discrete approximation
 // of the continuous optical blend, not a copy of the original ground maps.
 function materialAt(x,z){
  const h=field.step,dx=(field.bed(x+h,z)-field.bed(x-h,z))/(2*h),dz=(field.bed(x,z+h)-field.bed(x,z-h))/(2*h)
  const normalY=1/Math.hypot(dx,1,dz),path=Math.abs(x-field.path(z))
  const trail=1-clamp((path-1.14+.23*Math.sin(x*4.2+z*1.6))*.83,0,1)
  const cliff=clamp((.977-normalY)*3.5,0,1)
  const mask=Math.max(cliff,1-clamp((field.bank(x,z)-.5)/2.8,0,1),trail*.76)
  return mask>=.46?1:0
 }
 const source=bakeVoxelHeightfieldSource({origin,chunks,cellSize,paletteSize:palette.length,deepMaterial:1,heightAt:field.bed,materialAt})
 const transform=voxelSourceTransform(source)
 const rows=original.scenery.filter(o=>o.x>=origin[0]&&o.x<=upper[0]&&o.z>=origin[2]&&o.z<=upper[1])
 const objects=Object.freeze(rows.map((o,id)=>{
  const [x,y,z]=transform.toVoxel([o.x,o.y,o.z])
  return Object.freeze({id:id+1,kind:o.kind,x,y,z,r:o.r,h:o.h,spin:o.spin,solid:original.obstacles.includes(o),
   source:Object.freeze({x:o.x,y:o.y,z:o.z})})
 }))
 const start=transform.toVoxel([0,field.height(0,43),43])
 const mechanics=Object.freeze({version:1,profiles:Object.freeze(Object.fromEntries(palette.map(id=>[id,prototypePhysicalMaterials[id]])))})
 const recipe=Object.freeze({version:1,seed:crop.seed,chunks,cellSize,ground:4,relief:0,cave:null,materials:palette,mechanics,heightfieldSource:source,...(natural?{brush:Object.freeze({version:1,mode:'signed-sphere'})}:{}),...(streamed?{residency:Object.freeze({version:1,mode:'streamed'})}:{})})
 return Object.freeze({source,recipe,objects,start,transform,original})
}

// Habitat query over the resident navigation triangles. This is a read-only
// observation from above. It never supplies walking height or edits an SDF.
// The sparse bins contain only face offsets into the host's revision.
import {checkpointJSON,checkpointChecksum} from './checkpoint-storage.js'

export function exposedSurface({positions:p,indices,revision,substrate},extent){
 if(!(p instanceof Float32Array)||!(indices instanceof Uint32Array)||indices.length%3||p.length%3||
    !Number.isFinite(extent)||extent<=0)throw TypeError('Invalid exposed surface')
 // Legacy height-only callers retain their original contract. An explicit
 // substrate publication is validated and captured once, never per frame.
 let faceMaterials,substrateIdentity
 if(substrate!==undefined){
  const valid=substrate&&typeof substrate==='object'&&substrate.version===1&&
    typeof substrate.recipeKey==='string'&&/^[a-f0-9]{8}$/.test(substrate.recipeKey)&&
    Number.isSafeInteger(revision)&&revision>=0&&Array.isArray(substrate.materials)&&
    substrate.materials.length>=2&&substrate.materials.length<=4&&
    substrate.materials.every(x=>typeof x==='string'&&x.length>0&&x.length<=96)&&
    new Set(substrate.materials).size===substrate.materials.length&&Array.isArray(substrate.groups)&&
    p.every(Number.isFinite)&&indices.every(i=>i<p.length/3)
  if(!valid)throw TypeError('Invalid exposed substrate')
  faceMaterials=new Array(indices.length/3)
  for(const g of substrate.groups){
   if(!g||!Number.isSafeInteger(g.start)||!Number.isSafeInteger(g.count)||g.start<0||g.count<=0||
      g.start%3||g.count%3||g.start+g.count>indices.length||!Number.isSafeInteger(g.materialIndex)||
      g.materialIndex<0||g.materialIndex>=substrate.materials.length)throw TypeError('Invalid exposed material group')
   for(let i=g.start/3;i<(g.start+g.count)/3;i++){
    if(faceMaterials[i]!==undefined)throw TypeError('Overlapping exposed material groups')
    faceMaterials[i]=substrate.materials[g.materialIndex]
   }
  }
  for(let i=0;i<faceMaterials.length;i++)if(faceMaterials[i]===undefined)throw TypeError('Uncovered exposed material face')
  // Use the existing checkpoint checksum (accidental corruption detector),
  // scoped to the canonical recipe and actually published triangle data.
  p=p.slice();indices=indices.slice()
  substrateIdentity='voxel-habitat/1/'+checkpointChecksum(checkpointJSON({
   recipe:substrate.recipeKey,revision,extent,positions:checkpointChecksum(new Uint8Array(p.buffer)),
   indices:checkpointChecksum(new Uint8Array(indices.buffer)),materials:checkpointChecksum(checkpointJSON(faceMaterials))
  }))
 }
 const n=Math.min(96,Math.ceil(2*extent)),bin=v=>Math.max(0,Math.min(n-1,Math.floor((v+extent)*n/(2*extent))))
 const bins=Array.from({length:n*n},()=>[])
 for(let i=0;i<indices.length;i+=3){
  const a=3*indices[i],b=3*indices[i+1],c=3*indices[i+2]
  const x0=bin(Math.min(p[a],p[b],p[c])),x1=bin(Math.max(p[a],p[b],p[c]))
  const z0=bin(Math.min(p[a+2],p[b+2],p[c+2])),z1=bin(Math.max(p[a+2],p[b+2],p[c+2]))
  for(let j=z0;j<=z1;j++)for(let k=x0;k<=x1;k++)bins[j*n+k].push(i)
 }
 function faceHeight(i,x,z){
  const a=3*indices[i],b=3*indices[i+1],c=3*indices[i+2]
  const ux=p[b]-p[a],uz=p[b+2]-p[a+2],vx=p[c]-p[a],vz=p[c+2]-p[a+2]
  const cross=ux*vz-uz*vx
  if(cross>=-1e-10)return -Infinity // only upward-facing triangles
  const u=((x-p[a])*vz-(z-p[a+2])*vx)/cross
  const v=((z-p[a+2])*ux-(x-p[a])*uz)/cross
  return u>=-1e-6&&v>=-1e-6&&u+v<=1.000001?
   p[a+1]+(p[b+1]-p[a+1])*u+(p[c+1]-p[a+1])*v:-Infinity
 }
 function top(x,z){
  let best=-Infinity
  for(const i of bins[bin(z)*n+bin(x)])best=Math.max(best,faceHeight(i,x,z))
  return best
 }
 function surfaceMaterialAt(x,z){
  if(!Number.isFinite(x)||!Number.isFinite(z)||Math.abs(x)>extent||Math.abs(z)>extent)return null
  const best=top(x,z)
  if(!Number.isFinite(best))return null
  let material
  // Resolve a material from the exact exposed height, not a deeper face.
  // Equally high conflicting native faces remain explicitly ambiguous.
  for(const i of bins[bin(z)*n+bin(x)]){
   const y=faceHeight(i,x,z)
   if(best-y>1e-6)continue
   const id=faceMaterials[i/3]
   if(material!==undefined&&id!==material)return null
   material=id
  }
  return material??null
 }
 const clamp=v=>Math.max(-extent,Math.min(extent,v))
 return {revision,...(faceMaterials?{substrateIdentity,surfaceMaterialAt}:{}),hasSurface:(x,z)=>Number.isFinite(top(x,z)),
  height(x,z){const y=top(clamp(x),clamp(z));return Number.isFinite(y)?y:0}}
}

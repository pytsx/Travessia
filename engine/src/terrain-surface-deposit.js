// Optional read-only material deposit on the existing native terrain grid.
// No new terrain, physical clock, deformation, or automatic friction.
import {noise,clamp} from './physics.js'
import {materialCatalogue} from './material-catalogue.js'
import {prototypePhysicalMaterials} from './physical-materials.js'
const finite=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b
const ease=t=>{t=clamp(t,0,1);return t*t*(3-2*t)}
export function surfaceDepositProfile(input){
 const keys=['version','material','bankRange','clearance','slopeLimit','patchSize','centerReserve','routeReserve','rimReserve','protectedBoxes']
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!keys.includes(k))||input.version!==1||
   !Object.hasOwn(materialCatalogue,input.material)||!Object.hasOwn(prototypePhysicalMaterials,input.material)||
   !Array.isArray(input.bankRange)||input.bankRange.length!==2||!finite(input.bankRange[0],.35,6)||!finite(input.bankRange[1],input.bankRange[0]+1,12)||
   !finite(input.clearance,.10,1)||!finite(input.slopeLimit,.2,.9)||!finite(input.patchSize,3,24)||
   !finite(input.centerReserve,0,32)||!finite(input.routeReserve,2,12)||!finite(input.rimReserve,2,12)||
   !Array.isArray(input.protectedBoxes)||input.protectedBoxes.length>16)throw RangeError('Invalid terrain surface deposit')
 const protectedBoxes=input.protectedBoxes.map(b=>{
  if(!b||Object.keys(b).sort().join(',')!=='maxX,maxZ,minX,minZ'||![b.minX,b.maxX,b.minZ,b.maxZ].every(v=>finite(v,-352,352))||b.maxX<=b.minX||b.maxZ<=b.minZ)throw RangeError('Invalid deposit protection')
  return Object.freeze({...b})
 })
 return Object.freeze({...input,bankRange:Object.freeze([...input.bankRange]),protectedBoxes:Object.freeze(protectedBoxes)})
}
// Uses the finalized authoritative field and its existing material relief
// weights. Per-vertex bytes are the same source for renderer/contact lookup.
export function* terrainSurfaceDepositSteps(field,{profile,seed,bounds,bank,path,surface}){
 const p=surfaceDepositProfile(profile),{resolution,step,heights}=field,stride=resolution+1,extent=resolution*step/2
 if(!Number.isInteger(seed)||!Number.isInteger(resolution)||resolution<1||!finite(step,.01,100)||
   heights?.length!==stride*stride||!bounds||!finite(bounds.x,1,extent)||!finite(bounds.z,1,extent)||
   ![bank,path,surface].every(fn=>typeof fn==='function'))throw RangeError('Invalid surface deposit field')
 const bytes=new Uint8Array(heights.length),slopes=new Float32Array(heights.length),n=noise(seed^0x71c4f90d)
 // Same actual two native triangles per quad, not a visual normal estimate.
 for(let j=0;j<resolution;j++){
  for(let i=0;i<resolution;i++){
   const k=j*stride+i,a=heights[k],b=heights[k+1],c=heights[k+stride],d=heights[k+stride+1]
   const l=Math.hypot(b-a,c-a)/step,r=Math.hypot(d-c,d-b)/step
   slopes[k]=Math.max(slopes[k],l);slopes[k+1]=Math.max(slopes[k+1],l,r)
   slopes[k+stride]=Math.max(slopes[k+stride],l,r);slopes[k+stride+1]=Math.max(slopes[k+stride+1],r)
  }
  if((j+1)%8===0)yield
 }
 const [lo,hi]=p.bankRange,site={},channels=['sediment','wear']
 for(let j=0;j<stride;j++){
  const z=j*step-extent
  for(let i=0;i<stride;i++){
   const x=i*step-extent,k=j*stride+i,r=bank(x,z),base=heights[k]-surface(x)
   const rock=field.materialBlendAtVertex?.(k)??-1
   let mask=ease((r-lo)/.85)*ease((hi-r)/1.25)*ease((base-p.clearance)/.20)
   mask*=ease((p.slopeLimit-slopes[k])/.24)*ease((Math.abs(x)-p.centerReserve)/2.5)
   mask*=ease((Math.abs(x-path(z))-p.routeReserve)/2)*ease((bounds.x-Math.abs(x)-p.rimReserve)/2)*ease((bounds.z-Math.abs(z)-p.rimReserve)/2)
   if(rock>=0)mask*=1-ease((rock-.60)/.14)
   for(const b of p.protectedBoxes){
    const distance=Math.hypot(Math.max(b.minX-x,0,x-b.maxX),Math.max(b.minZ-z,0,z-b.maxZ))
    mask*=ease(distance/2)
   }
   // Authored broad irregular deposits, not a uniform band or gravel rename.
   const patch=ease((n(x/p.patchSize,z/p.patchSize)+.32)/.62)
   // Keep all native slope, water, route and foundation masks. Both
   // contact queries and the PBR blend read this same final byte.
   const history=mask>0&&field.genesis?.sampleAt(x,z,site,channels)
   const coverage=history?clamp(patch*.89+ease(history.sediment/.045)*.40-ease(history.wear/.18)*.18,0,1):patch
   bytes[k]=Math.round(255*mask*coverage)
  }
  if((j+1)%8===0)yield
 }
 function weightAt(x,z){
  if(!Number.isFinite(x)||!Number.isFinite(z)||Math.abs(x)>extent||Math.abs(z)>extent)return 0
  const u=(x+extent)/step,v=(z+extent)/step,i=Math.min(resolution-1,Math.floor(u)),j=Math.min(resolution-1,Math.floor(v))
  const f=u-i,g=v-j,k=j*stride+i,a=bytes[k],b=bytes[k+1],c=bytes[k+stride],d=bytes[k+stride+1]
  return (f+g<=1?a+(b-a)*f+(c-a)*g:d+(c-d)*(1-f)+(b-d)*(1-g))/255
 }
 const identity=Object.freeze({material:p.material,bytes:bytes.byteLength,byteAtVertex:k=>bytes[k]??0,weightAt,
  materialAt:(x,z)=>weightAt(x,z)>=.5?p.material:undefined})
 field.terrainDeposit=identity;field.surfaceMaterialAt=identity.materialAt
 return field
}

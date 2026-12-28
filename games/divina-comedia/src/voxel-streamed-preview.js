// Explicit bounded optional preview policy: host pins actual player swept
// footprint and nearby visual columns through existing voxelScene residency.
// No loader, physics integrator, hidden step or teleport.
import {voxelRecipe,voxelResidencyBudget,voxelBudget} from '@travessia/engine/voxel-world'
import {prototypePhysicalMaterials} from '@travessia/engine/physical-materials'
import {gameSpec} from '../game.js'
export const streamedPreviewRecipe=voxelRecipe({version:1,seed:318726,chunks:[4,3,4],cellSize:2,
 ground:7,relief:.6,cave:null,materials:['river-sand','dry-loam','fractured-scree'],
 mechanics:{version:1,profiles:prototypePhysicalMaterials},residency:{version:1,mode:'streamed'}})
const size=streamedPreviewRecipe.cellSize*voxelBudget.chunkCells,
 dims=streamedPreviewRecipe.chunks,extent=dims[0]*size/2
const height=gameSpec.character.height,snap=.16,maxStep=gameSpec.character.maxStep,offset=.015
const finite=(...n)=>n.every(Number.isFinite)
function feet(p){return p.y+(p.support||0)}
// Include all actual possible support/autostep/snap displacement, horizontal
// capsule extent and the host's maximum dash before committing a tick. The
// final resolved input is rechecked immediately before native KCC step.
function footprint(p,dt,dx,dz,conservative=false){
 if(!finite(p?.x,p?.y,p?.z,p?.r,p?.vy,feet(p),dt,dx,dz)||p.r<=0||dt<=0)throw RangeError('Invalid streamed actor')
 const y=feet(p),vy=Math.max(Math.abs(p.vy),gameSpec.character.jumpSpeed),
  vertical=vy*dt+gameSpec.character.acceleration*dt*dt/2+maxStep+snap+offset*2,
  horizontal=p.r+offset*2+(conservative?Math.max(23,Math.abs(p.vx||0),Math.abs(p.vz||0))*dt+.05:0)
 return {min:[Math.min(p.x,p.x+dx)-horizontal,y-vertical,Math.min(p.z,p.z+dz)-horizontal],
 max:[Math.max(p.x,p.x+dx)+horizontal,y+height+vertical,Math.max(p.z,p.z+dz)+horizontal]}
}
export function createStreamedPreviewGuard(voxel){
 if(typeof voxel?.keysForBounds!=='function'||typeof voxel?.ready!=='function'||typeof voxel?.updateResidency!=='function')throw TypeError('Streamed preview requires voxel residency')
 let status='loading',required=[],wanted=[],denied=0,allowed=0
 function plan(p,dt){
  const bounds=footprint(p,dt,0,0,true)
  try{required=voxel.keysForBounds(bounds)}
  catch(error){if(!(error instanceof RangeError))throw error;status='bounds';denied++;return false}
  if(required.length>voxelResidencyBudget.maxResident){status='budget';denied++;return false}
  // Prefer nearby columns in the current heading; mandatory keys are never
  // dropped to make space for decorative prefetch. Include lower surface layer
  // if the camera/player rises into the next vertical chunk.
  const rows=required.map(k=>k.split(',').map(Number)),levels=[...new Set([0,...rows.map(c=>c[1])])].sort((a,b)=>a-b)
  const cx=Math.floor((p.x+extent)/size),cz=Math.floor((p.z+extent)/size)
  const moving=Math.hypot(p.vx||0,p.vz||0)>.05
  const hx=moving?p.vx:Math.sin(p.yaw||0),hz=moving?p.vz:-Math.cos(p.yaw||0),columns=[]
  for(let x=Math.max(0,cx-1);x<=Math.min(dims[0]-1,cx+1);x++)for(let z=Math.max(0,cz-1);z<=Math.min(dims[2]-1,cz+1);z++){
   const ox=x-cx,oz=z-cz
   columns.push({x,z,d:Math.abs(ox)+Math.abs(oz),ahead:ox*hx+oz*hz})
  }
  columns.sort((a,b)=>a.d-b.d||b.ahead-a.ahead||a.x-b.x||a.z-b.z)
  const pins=new Set(required)
  for(const col of columns){
   const extra=levels.map(y=>col.x+','+y+','+col.z).filter(k=>!pins.has(k))
   if(pins.size+extra.length<=voxelResidencyBudget.maxResident)for(const k of extra)pins.add(k)
  }
  wanted=[...pins]
  voxel.updateResidency({x:p.x,y:feet(p),z:p.z},wanted)
  if(!voxel.ready(bounds)){status='loading';denied++;return false}
  status='ready';allowed++;return true
 }
 function permits(p,dt,dx,dz){
  const ok=voxel.ready(footprint(p,dt,dx,dz))
  if(!ok){status='loading';denied++}
  return ok
 }
 function permitsTool(from,to,radius=.02){
  const bounds={min:['x','y','z'].map(k=>Math.min(from[k],to[k])-radius),max:['x','y','z'].map(k=>Math.max(from[k],to[k])+radius)}
  return voxel.ready(bounds)
 }
 return Object.freeze({plan,permits,permitsTool,inspect:()=>Object.freeze({status,required:Object.freeze([...required]),wanted:Object.freeze([...wanted]),denied,allowed,...voxel.stats.residency})})
}

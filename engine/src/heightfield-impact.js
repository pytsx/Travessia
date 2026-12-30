// Optional coarse deformation of an existing, single-valued terrain grid.
// This is not a voxel substitute: no cavities, overhangs or transferable cell
// identities. The host supplies physical material identity, safe footprint
// admission and ALL geometry/native consumers as synchronous transaction ports.
import { terrainGrid } from './terrain.js'
import { materialResponse, materialEditWork } from './physical-materials.js'
import { physicalStimulus, stimulusLimits } from './physical-stimuli.js'
const freeze=Object.freeze,finite=Number.isFinite,integer=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b
const reject=reason=>freeze({status:'denied',reason})
const validId=x=>typeof x==='string'&&/^[a-zA-Z0-9_][a-zA-Z0-9_.:-]{0,63}$/.test(x)
const validKey=x=>typeof x==='string'&&x.split('/').length===2&&x.split('/').every(validId)
export function createHeightfieldImpactReceiver({base,recipeId,alignment=1,profiles,resistance,materialAt,admit,moistureAt,maxDepth=.15,checkpoint=null}){
 const n=base?.resolution,step=base?.step,extent=n*step/2
 if(!integer(n,2,2048)||!finite(step)||step<=0||!(base.heights instanceof Float32Array)||base.heights.length!==(n+1)**2||typeof base.height!=='function'||typeof recipeId!=='string'||!recipeId.length||recipeId.length>96||!integer(alignment,1,4)||n%alignment||!finite(maxDepth)||maxDepth<=0||maxDepth>.5||typeof materialAt!=='function'||typeof admit!=='function'||moistureAt!==undefined&&typeof moistureAt!=='function')throw RangeError('Invalid heightfield receiver')
 const m=n/alignment,coarseStep=step*alignment,stride=m+1,quota=1024,vertex=(i,j)=>j*stride+i,coord=id=>[id%stride,Math.floor(id/stride)],point=id=>coord(id).map(v=>v*coarseStep-extent)
 const baseHeights=base.heights.slice(),renderHeights=baseHeights.slice()
 // Source is visit-owned, never mutate the seeded map or its captured arrays.
 let offsets=new Map(),seen=new Set(),revision=0,failed=false,busy=false
 function grid(values){const g=terrainGrid(extent,m,()=>0);for(const [id,row] of values)g.heights[id]=row.depth;return g}
 function render(g,bounds=null){
  const h=(bounds?renderHeights:baseHeights).slice(),loX=bounds?Math.floor((bounds.minX+extent)/step):0,hiX=bounds?Math.ceil((bounds.maxX+extent)/step):n,loZ=bounds?Math.floor((bounds.minZ+extent)/step):0,hiZ=bounds?Math.ceil((bounds.maxZ+extent)/step):n
  for(let j=loZ;j<=hiZ;j++)for(let i=loX;i<=hiX;i++)h[j*(n+1)+i]=baseHeights[j*(n+1)+i]+g.height(i*step-extent,j*step-extent)
  return h
 }
 let delta=grid(offsets)
 const support=(loX,hiX,loZ,hiZ)=>freeze({minX:loX*coarseStep-extent,maxX:hiX*coarseStep-extent,minZ:loZ*coarseStep-extent,maxZ:hiZ*coarseStep-extent})
 function homogeneous(bounds,material){
  const loX=Math.round((bounds.minX+extent)/step),hiX=Math.round((bounds.maxX+extent)/step),loZ=Math.round((bounds.minZ+extent)/step),hiZ=Math.round((bounds.maxZ+extent)/step)
  for(let j=loZ;j<=hiZ;j++)for(let i=loX;i<=hiX;i++)if(materialAt(i*step-extent,j*step-extent)!==material)return false
  return true
 }
 const immutableFoundation=()=>{throw Error('Heightfield visit requires an explicit terrain transaction')}
 const wrap=(g,heights)=>({...base,heights,foundation:immutableFoundation,height:(x,z)=>base.height(x,z)+g.height(x,z),...(typeof base.bed==='function'?{bed:(x,z)=>base.bed(x,z)+g.height(x,z)}:{}),...(typeof base.cameraHeight==='function'?{cameraHeight:(x,z)=>base.cameraHeight(x,z)+g.height(x,z)}:{})})
 // Stable owner field facade for the current visit; all closures sample the
 // same committed sparse offset. Native/visual ports stage the candidate.
 const field={...base,heights:renderHeights,foundation:immutableFoundation,height:(x,z)=>base.height(x,z)+delta.height(x,z),...(typeof base.bed==='function'?{bed:(x,z)=>base.bed(x,z)+delta.height(x,z)}:{}),...(typeof base.cameraHeight==='function'?{cameraHeight:(x,z)=>base.cameraHeight(x,z)+delta.height(x,z)}:{})}
 if(checkpoint!==null){
  if(checkpoint?.version!==1||checkpoint.recipeId!==recipeId||checkpoint.alignment!==alignment||checkpoint.resolution!==n||!Array.isArray(checkpoint.deltas)||checkpoint.deltas.length>quota||!Array.isArray(checkpoint.seen)||checkpoint.seen.length>stimulusLimits.operations||checkpoint.revision!==checkpoint.seen.length||checkpoint.deltas.length>3*checkpoint.revision||new Set(checkpoint.seen).size!==checkpoint.seen.length||!checkpoint.seen.every(validKey))throw RangeError('Invalid heightfield snapshot')
  let last=-1;for(const row of checkpoint.deltas){const [id,depth,material]=Array.isArray(row)&&row.length===3?row:[];const [i,j]=coord(id);if(!integer(id,last+1,stride*stride-1)||i<=0||j<=0||i>=m||j>=m||!finite(depth)||depth>=0||depth< -maxDepth||Math.fround(depth)!==depth||!profiles?.[material]||!resistance?.[material]||materialAt(...point(id))!==material)throw RangeError('Invalid heightfield delta');const bounds=support(i-1,i+1,j-1,j+1);if(!admit({bounds,material,stimulus:null,phase:'restore'})||!homogeneous(bounds,material))throw RangeError('Protected heightfield delta');last=id;offsets.set(id,{depth,material})}
  seen=new Set(checkpoint.seen);revision=checkpoint.revision;delta=grid(offsets);renderHeights.set(render(delta))
 }
 const snapshot=()=>({version:1,recipeId,alignment,resolution:n,revision,deltas:[...offsets].sort(([a],[b])=>a-b).map(([id,r])=>[id,r.depth,r.material]),seen:[...seen].sort()})
 function prepare(input){
  const s=physicalStimulus(input),key=s.sourceId+'/'+s.eventId,[x,y,z]=s.positionM
  if(failed||busy)return reject('unavailable')
  if(seen.has(key))return reject('duplicate')
  if(seen.size>=stimulusLimits.operations)return reject('quota')
  // Coarse plate interpolation cannot represent an arbitrary large crater,
  // transient excavation lease or 3D shape. Restrict scope rather than fake.
  if(s.mode!=='impact'||s.durationTicks!==0||s.radiusM>coarseStep/3)return reject('unsupported')
  if(Math.abs(y-field.height(x,z))>.08)return reject('surface-witness')
  const u=(x+extent)/coarseStep,v=(z+extent)/coarseStep,i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j
  if(i<1||j<1||i>=m-1||j>=m-1)return reject('outside')
  const nodes=(a+b<=1?[[vertex(i,j),1-a-b],[vertex(i+1,j),a],[vertex(i,j+1),b]]:[[vertex(i+1,j+1),a+b-1],[vertex(i,j+1),1-a],[vertex(i+1,j),1-b]]).filter(([,w])=>w>1e-8)
  const xs=nodes.map(([id])=>coord(id)[0]),zs=nodes.map(([id])=>coord(id)[1]),loX=Math.min(...xs)-1,hiX=Math.max(...xs)+1,loZ=Math.min(...zs)-1,hiZ=Math.max(...zs)+1
  const bounds=support(loX,hiX,loZ,hiZ)
  const material=materialAt(x,z),profile=profiles?.[material],rule=resistance?.[material]
  if(!profile||!rule)return reject('unknown-material')
  // The represented support is the actual coarse vertex star, not the tiny
  // stimulus sphere. Host must protect the full support; mixed material is
  // rejected rather than taking credit from a neighbouring softer material.
  if(!admit({bounds,material,stimulus:s,phase:'impact'}))return reject('protected-footprint')
  if(!homogeneous(bounds,material))return reject('mixed-material')
  if(nodes.some(([id])=>offsets.has(id)&&offsets.get(id).material!==material))return reject('mixed-material')
  const available=nodes.reduce((sum,[id])=>sum+Math.max(0,maxDepth+(offsets.get(id)?.depth??0))*coarseStep**2,0)
  const moisture=moistureAt?.(x,z),response=materialResponse(s,profile,rule,{availableM3:available,...(moisture===undefined?{}:{moisture})})
  if(response.kind!=='remove'||response.volumeM3<=0)return reject('material-resistant')
  // Common lattice vertex basis has integral coarseStep² for interior stars.
  // Quantization is metered from the actual f32 *fine* grid, not desired depth.
  let accepted=null,scale=1
  for(let attempt=0;attempt<8;attempt++){
   const next=new Map(offsets)
   for(const [id,w] of nodes){const prev=offsets.get(id)?.depth??0,nextDepth=Math.fround(Math.max(-maxDepth+1e-7,prev-response.volumeM3*w*scale/coarseStep**2));if(nextDepth<prev)next.set(id,{depth:nextDepth,material})}
   if(next.size>quota)return reject('quota')
   const g=grid(next),h=render(g,bounds),changed=[];let volume=0
   for(let q=0;q<h.length;q++)if(h[q]!==renderHeights[q]){if(h[q]>renderHeights[q])throw Error('Unexpected positive deformation');changed.push(q);volume+=(renderHeights[q]-h[q])*step**2}
   if(volume<=response.volumeM3&&volume>0){accepted={next,g,h,changed,volume};break}
   if(!volume)break
   scale*=Math.min(.99,response.volumeM3/volume*.999)
  }
  if(!accepted)return reject('below-resolution')
  const {next,g,h,changed,volume}=accepted,candidateField=wrap(g,h),workJ=materialEditWork(profile,'dig',volume),massKg=volume*profile.densityKgM3,from=revision
  const result=freeze({status:'committed',ledger:freeze({owner:key,material,removedM3:volume,removedKg:massKg,sinkM3:volume,sinkKg:massKg,inputJ:s.energyJ,onsetJ:response.onsetJ,workJ,remainingJ:Math.max(0,s.energyJ-response.onsetJ-workJ)}),revision:from+1,bounds,changed:freeze(changed)})
  return freeze({status:'prepared',from,field:candidateField,result,commit(ports){
   if(failed||busy||revision!==from||!Array.isArray(ports)||!ports.length||ports.some(p=>typeof p?.stage!=='function'))throw Error('Invalid/stale heightfield transaction')
   busy=true;const stages=[]
   try{
    for(const p of ports){const stage=p.stage(candidateField,result);if(typeof stage?.commit!=='function'||typeof stage?.rollback!=='function')throw Error('Invalid heightfield stage');stages.push(stage)}
    for(const stage of stages)stage.commit()
    offsets=next;delta=g;renderHeights.set(h);seen.add(key);revision=from+1;return result
   }catch(error){const errors=[error];for(const stage of stages.reverse())try{stage.rollback()}catch(e){errors.push(e)};if(errors.length>1){failed=true;throw new AggregateError(errors,'Heightfield rollback failed')};throw error
   }finally{busy=false}
  }})
 }
 return freeze({field,snapshot,prepare,get revision(){return revision},get failed(){return failed}})
}

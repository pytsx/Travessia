// Bounded optional volumetric field, not a replacement for the terrain API.
// Coordinates are integer lattice samples; the serialized delta is sparse.
import * as T from 'three'
import {createVoxelFarVisual,voxelFarBudget} from './voxel-far-residency.js'
import {materialCatalogue} from './material-catalogue.js'
import {surfacePool} from './pbr-surfaces.js'
import {worldStream} from './stream.js'
import {checkpointJSON,checkpointChecksum} from './checkpoint-storage.js'
import {voxelHeightfieldSource,compileVoxelHeightfieldSource} from './voxel-heightfield-source.js'
import {createPhysicalMaterialCatalogue,materialEditWork} from './physical-materials.js'
import {physicalStimulus,stimulusLimits} from './physical-stimuli.js'
import {composeCuts,effectiveChanges,intersectsCut,maxLeases,maxSnapshotText,readTimeline,timeline} from './voxel-leases.js'
import {planSdfImpact} from './voxel-impact.js'
import {cellRecipe,cellField} from './voxel-cells.js'
export {raycastVoxel,selectVoxel,prepareVoxelSelection,sameVoxelSelection,voxelSurfaceMatches} from './voxel-selection.js'
import {dualChunk} from './voxel-dual.js'
function extractor(mode='tetra'){
 if(mode==='tetra')return meshChunk
 if(mode==='dual')return Object.assign((p,s,position,dims,count)=>dualChunk(p,s,position,dims,count,CHUNK),{dual:true})
 throw RangeError('Unknown voxel extractor')
}
import {voxelPages} from './voxel-pages.js'
export function createVoxelPages(options, saved = null) {
  return voxelPages(options, saved, {createVoxelField, cellField, cellRecipe, meshChunk:extractor(options.mesher), voxelBudget, MAX_REVISION})
}
import {createVoxelMaterialTransition} from './pbr-material-transition.js'
const CHUNK=8,MAX_CHUNKS=12,MAX_DELTAS=4096,MAX_REVISION=1000000
const own=(o,k)=>Object.hasOwn(o,k)
const plain=o=>!!o&&Object.getPrototypeOf(o)===Object.prototype
const exact=(o,keys)=>plain(o)&&Reflect.ownKeys(o).length===keys.length&&keys.every(k=>Object.getOwnPropertyDescriptor(o,k)?.enumerable&&own(Object.getOwnPropertyDescriptor(o,k),'value'))
const integer=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b
const number=(x,a,b)=>Number.isFinite(x)&&x>=a&&x<=b
const vec=(v,p)=>Array.isArray(v)&&v.length===3&&v.every(p)
const freezeVec=v=>Object.freeze([...v])
const bound=(x,a,b)=>Math.max(a,Math.min(x,b))
export const voxelBudget=Object.freeze({chunkCells:CHUNK,maxChunks:MAX_CHUNKS,maxDeltas:MAX_DELTAS,maxEditRadius:3,maxTrianglesPerChunk:CHUNK**3*12})
export const voxelResidencyBudget=Object.freeze({maxAxisChunks:8,maxWorldChunks:512,maxResident:12,maxInFlight:2})
// Pure coordinate hash, independent of traversal, residency and edit order.
function hash(seed,x,z){
  let h=(seed^Math.imul(x,0x1f123bb5)^Math.imul(z,0x5f356495))>>>0
  h=Math.imul(h^(h>>>16),0x7feb352d);h=Math.imul(h^(h>>>15),0x846ca68b)
  return ((h^(h>>>16))>>>0)/4294967295
}
function relief(seed,x,z){
  const nx=Math.floor(x/4),nz=Math.floor(z/4),u=x/4-nx,v=z/4-nz
  const a=u*u*(3-2*u),b=v*v*(3-2*v)
  const left=hash(seed,nx,nz)*(1-a)+hash(seed,nx+1,nz)*a
  const right=hash(seed,nx,nz+1)*(1-a)+hash(seed,nx+1,nz+1)*a
  return (left*(1-b)+right*b)*2-1
}
export function voxelRecipe(input){
  const mechanical=plain(input)&&own(input,'mechanics'),zoned=plain(input)&&own(input,'materialZones'),streamed=plain(input)&&own(input,'residency'),sourced=plain(input)&&own(input,'heightfieldSource'),signedBrush=plain(input)&&own(input,'brush')
  const fields=['version','seed','chunks','cellSize','ground','relief','cave','materials']
  if(!exact(input,[...fields,...(mechanical?['mechanics']:[]),...(zoned?['materialZones']:[]),...(streamed?['residency']:[]),...(sourced?['heightfieldSource']:[]),...(signedBrush?['brush']:[])])||
    input.version!==1||!integer(input.seed,0,4294967295)||!vec(input.chunks,n=>integer(n,1,streamed?voxelResidencyBudget.maxAxisChunks:3))||
    input.chunks.reduce((a,b)=>a*b,1)>(streamed?voxelResidencyBudget.maxWorldChunks:MAX_CHUNKS)||!number(input.cellSize,.5,2)||
    !number(input.ground,2,input.chunks[1]*CHUNK-2)||!number(input.relief,0,2)||
    input.ground+input.relief>input.chunks[1]*CHUNK-1||input.ground-input.relief<1||
    !Array.isArray(input.materials)||!integer(input.materials.length,2,mechanical?4:2)||new Set(input.materials).size!==input.materials.length||
    input.materials.some(k=>typeof k!=='string'||!own(materialCatalogue,k)||materialCatalogue[k].recipe.opacity!==1))
    throw RangeError('Invalid voxel recipe')
  const {cave}=input
  if(cave!==null&&(!exact(cave,['y','z','radius'])||!number(cave.radius,1,3)||
    !number(cave.y,cave.radius+.5,input.ground-.5)||!number(cave.z,cave.radius+.5,input.chunks[2]*CHUNK-cave.radius-.5)))
    throw RangeError('Invalid voxel cave')
  const canonical={version:1,seed:input.seed,chunks:freezeVec(input.chunks),cellSize:input.cellSize,ground:input.ground,relief:input.relief,
    cave:cave===null?null:Object.freeze({y:cave.y,z:cave.z,radius:cave.radius}),materials:freezeVec(input.materials)}
  if(mechanical){
    const m=input.mechanics
    if(!exact(m,['version','profiles'])||m.version!==1||!exact(m.profiles,input.materials))throw RangeError('Invalid voxel mechanical material map')
    const profiles=createPhysicalMaterialCatalogue(m.profiles)
    // Stable semantic field order, independent of authored JSON key order.
    const ordered=Object.fromEntries(input.materials.map(id=>{
      const {version,densityKgM3,friction,restitution,excavationJPerM3,placementJPerM3}=profiles[id]
      return [id,Object.freeze({version,densityKgM3,friction,restitution,excavationJPerM3,placementJPerM3})]
    }))
    canonical.mechanics=Object.freeze({version:1,profiles:Object.freeze(ordered)})
  }
  if(zoned){
    const zones=input.materialZones,max=[input.chunks[0]*CHUNK,input.chunks[2]*CHUNK]
    const point=v=>Array.isArray(v)&&v.length===2&&v.every((n,i)=>integer(n,0,max[i]))
    if(!mechanical||!Array.isArray(zones)||!integer(zones.length,1,4)||
      zones.some(z=>!exact(z,['min','max','material'])||!point(z.min)||!point(z.max)||
        z.min.some((n,i)=>n>=z.max[i])||typeof z.material!=='string'||!input.materials.includes(z.material)))
      throw RangeError('Invalid voxel material zones')
    // Closed global XZ sample ranges; even touching at a single shared
    // lattice sample would make two material assignments ambiguous.
    for(let i=0;i<zones.length;i++)for(let j=i+1;j<zones.length;j++)
      if(zones[i].min.every((n,k)=>n<=zones[j].max[k]&&zones[j].min[k]<=zones[i].max[k]))throw RangeError('Overlapping voxel material zones')
    canonical.materialZones=Object.freeze(zones.map(z=>Object.freeze({min:freezeVec(z.min),max:freezeVec(z.max),material:z.material}))
      .sort((a,b)=>a.min[0]-b.min[0]||a.min[1]-b.min[1]||a.max[0]-b.max[0]||a.max[1]-b.max[1]))
  }
  if(streamed){
    if(!exact(input.residency,['version','mode'])||input.residency.version!==1||input.residency.mode!=='streamed')throw RangeError('Invalid voxel residency mode')
    canonical.residency=Object.freeze({version:1,mode:'streamed'})
  }
  if(sourced){
    const source=voxelHeightfieldSource(input.heightfieldSource)
    if(cave!==null||input.relief!==0||zoned||source.cellSize!==input.cellSize||source.paletteSize!==input.materials.length||
      source.chunks.some((n,i)=>n!==input.chunks[i]))throw RangeError('Incompatible voxel heightfield source')
    canonical.heightfieldSource=source
  }
  if(signedBrush){
    if(!mechanical||!exact(input.brush,['version','mode'])||input.brush.version!==1||input.brush.mode!=='signed-sphere')throw RangeError('Invalid voxel brush')
    canonical.brush=Object.freeze({version:1,mode:'signed-sphere'})
  }
  return Object.freeze(canonical)
}
// Explicit new contract. The v1 source still owns generation and import.
export function voxelCellRecipe(terrain,profiles){
  return cellRecipe(voxelRecipe(terrain),profiles)
}
export function createVoxelField(input,stored=null,{materialMoistureAt=null,mesher='tetra'}={}){
  const extract=extractor(mesher)
  if(materialMoistureAt!==null&&typeof materialMoistureAt!=='function')throw TypeError('Invalid trusted material state port')
  if(Object.getOwnPropertyDescriptor(input??{},'kind')?.value==='voxel-cells'){
    const source=createVoxelField(voxelRecipe(input.terrain))
    return cellField(input,stored,source,extract,voxelBudget,MAX_REVISION)
  }
  const recipe=voxelRecipe(input),recipeKey=JSON.stringify(recipe),dims=recipe.chunks.map(n=>n*CHUNK)
  const [nx,ny,nz]=dims,stride=nx+1,plane=stride*(ny+1)
  const inside=(x,y,z)=>[x,y,z].every((n,i)=>integer(n,0,dims[i]))
  const editable=(x,y,z)=>inside(x,y,z)&&x>0&&x<nx&&y>0&&y<ny&&z>0&&z<nz
  const index=(x,y,z)=>x+y*stride+z*plane
  const coords=id=>[id%stride,Math.floor(id/stride)%(ny+1),Math.floor(id/plane)]
  const position=(x,y,z)=>[(x-nx/2)*recipe.cellSize,y*recipe.cellSize,(z-nz/2)*recipe.cellSize]
  const lattice=(x,y,z)=>{if(![x,y,z].every(Number.isFinite))throw RangeError('Invalid voxel world position');return [Math.round(x/recipe.cellSize+nx/2),Math.round(y/recipe.cellSize),Math.round(z/recipe.cellSize+nz/2)]}
  const imported=recipe.heightfieldSource?compileVoxelHeightfieldSource(recipe.heightfieldSource):null
  const ground=(x,z)=>recipe.ground+recipe.relief*relief(recipe.seed,x,z)
  function base(x,y,z){
    if(!editable(x,y,z))return [-256,0] // protected enclosing negative skirt, no open world edge
    if(imported)return imported.sample(x,y,z) // immutable sampled base; sparse edits remain separate
    const g=ground(x,z)
    let density=g-y
    if(recipe.cave)density=Math.min(density,Math.hypot(y-recipe.cave.y,z-recipe.cave.z)-recipe.cave.radius)
    // Zones only choose a material at the shared global lattice sample.
    // All density, zero crossings, smooth normals and world UV are unchanged.
    const zone=recipe.materialZones?.find(r=>x>=r.min[0]&&x<=r.max[0]&&z>=r.min[1]&&z<=r.max[1])
    const mat=zone?recipe.materials.indexOf(zone.material):recipe.materials.length===2?(g-y<1.5?0:1):Math.min(recipe.materials.length-1,Math.floor(Math.max(0,g-y)/1.5))
    // Fixed signed lattice, avoid exact zero degeneracy at lattice samples.
    return [bound(Math.round(density*256)||-1,-32767,32767),mat]
  }
  let delta=new Map(),revision=0,permanent=delta,previous=null
  let seen=new Set(),leases=new Map(),clock=0,savedTick=0
  const baseAt=id=>base(...coords(id))
  const rowAt=(values,id)=>values.get(id)??baseAt(id)
  const triples=values=>[...values].sort((a,b)=>a[0]-b[0]).map(([id,[d,m]])=>[id,d,m])
  function serialize(values,version,accepted,active,tick){
    const state={version:accepted.size?2:1,recipeKey,revision:version,deltas:triples(values)}
    if(accepted.size)state.timeline=timeline(tick,accepted,active)
    return state
  }
  function sampleFrom(d,x,y,z){return d.get(index(x,y,z))??base(x,y,z)}
  // Canonical permanent triples (id,density,material). V2 additionally
  // persists sparse constraints and their simulation clock, never a replay.
  function load(snapshot){
    const owned=Object.getOwnPropertyDescriptor(snapshot??{},'version')?.value===2
    if(!exact(snapshot,['version','recipeKey','revision','deltas',...(owned?['timeline']:[])])||(!owned&&snapshot.version!==1)||snapshot.recipeKey!==recipeKey||!integer(snapshot.revision,0,MAX_REVISION)||
      !Array.isArray(snapshot.deltas)||snapshot.deltas.length>MAX_DELTAS||snapshot.revision===0&&snapshot.deltas.length)
      throw RangeError('Invalid voxel snapshot')
    let prev=-1
    const next=new Map()
    for(const row of snapshot.deltas){
      if(!Array.isArray(row)||row.length!==3||!integer(row[0],0,(nx+1)*(ny+1)*(nz+1)-1)||row[0]<=prev||
        !integer(row[1],-32767,32767)||row[1]===0||!integer(row[2],0,recipe.materials.length-1))throw RangeError('Invalid voxel delta')
      const [id,d,m]=row,p=coords(id),b=base(...p)
      if(!editable(...p)||b[0]===d&&b[1]===m)throw RangeError('Noncanonical voxel delta')
      next.set(id,Object.freeze([d,m]));prev=id
    }
    permanent=next;revision=snapshot.revision
    if(owned){
      const state=readTimeline(snapshot.timeline,{recipe,coords,editable,maxId:plane*(nz+1)-1,maxDeltas:MAX_DELTAS,revision})
      seen=state.seen;leases=state.leases;clock=savedTick=state.tick
      if(revision+leases.size>MAX_REVISION||permanent.size+cutCount(leases)>MAX_DELTAS)throw RangeError('Voxel recovery budget')
      if(JSON.stringify(serialize(permanent,revision,seen,leases,clock)).length>maxSnapshotText)throw RangeError('Voxel save budget')
    }
    delta=composeCuts(permanent,leases,baseAt)
    if(delta.size>MAX_DELTAS)throw RangeError('Voxel delta budget')
  }
  if(stored!==null)load(stored)
  const snapshot=()=>serialize(permanent,revision,seen,leases,leases.size?clock:savedTick)
  const keys=[]
  for(let z=0;z<recipe.chunks[2];z++)for(let y=0;y<recipe.chunks[1];y++)for(let x=0;x<recipe.chunks[0];x++)keys.push(x+','+y+','+z)
  const keySet=new Set(keys)
  function chunk(key){if(!keySet.has(key))throw RangeError('Unknown voxel chunk');return key.split(',').map(Number)}
  function sample(x,y,z){if(!inside(x,y,z))throw RangeError('Voxel sample outside lattice');return [...sampleFrom(delta,x,y,z)]}
  // Only affected cells and a one-sample gradient halo are remeshed. Shared
  // sample coordinates across a boundary invalidate every touching chunk.
  function prepare(request){
    const editKeys=['revision','mode','center','radius','material'],mechanical=!!recipe.mechanics
    if(!exact(request,mechanical?[...editKeys,'workBudget']:editKeys)||
      request.revision!==revision||revision===MAX_REVISION||!['dig','fill'].includes(request.mode)||
      !vec(request.center,(n,i)=>Number.isSafeInteger(n))||!editable(...request.center)||
      !integer(request.radius,1,3)||!integer(request.material,0,recipe.materials.length-1)||
      mechanical&&!number(request.workBudget,0,1e13))throw RangeError('Invalid or stale voxel edit')
    const {next,changed,effort}=brush(permanent,request)
    if(recipe.brush&&effort.volumeM3===0)return finish(delta,new Set(),effort)
    if(effort&&effort.requiredJ>request.workBudget)return Object.freeze({from:revision,target:revision,changed:0,keys:Object.freeze([]),
      denied:true,effort,commit(){throw Error('Insufficient voxel edit work')}})
    if(leases.size){
      const regions=[{mode:request.mode,bounds:boundsFor(changed)}]
      const overlaps=intersectsCut(regions,leases,boundsFor)
      if(overlaps&&request.mode==='fill')return denied('lease-conflict')
      return permanentChange(next,changed,effort,{regions})
    }
    return finish(next,changed,effort)
  }
  function brush(values,request){
    const next=new Map(values),changed=new Set(),mechanical=!!recipe.mechanics,[cx,cy,cz]=request.center,r=request.radius
    // The optional CSG field also evaluates one cube-diagonal of surrounding
    // samples. This provides the outside signed values for interpolating the
    // same physical sphere on every lattice edge, not a render-only smoothing.
    const signed=!!recipe.brush,reach=signed?r+Math.sqrt(3):r,extent=Math.ceil(reach)
    for(let z=Math.ceil(cz-extent);z<=cz+extent;z++)for(let y=Math.ceil(cy-extent);y<=cy+extent;y++)for(let x=Math.ceil(cx-extent);x<=cx+extent;x++){
      const distance2=(x-cx)**2+(y-cy)**2+(z-cz)**2
      if(distance2>reach*reach||!editable(x,y,z))continue
      const id=index(x,y,z),old=sampleFrom(values,x,y,z),b=base(x,y,z)
      const sign=request.mode==='dig'?-1:1
      // Opt-in mechanics edits occupancy only. Existing material cannot be
      // repainted by filling a solid or digging air; no work-free conversion.
      if(!signed&&mechanical&&(sign<0?old[0]<0:old[0]>0))continue
      // Set a bounded signed margin for interpolation; preserve deeper solid
      // or air if already on requested side, but allow fill material painting.
      // Exact zero crossings at lattice vertices produce needle triangles.
      // Retain the sampled sign with a minimum 1/8 lattice unit margin
      // (<=6.25cm for the .5m pilot), before native and visible meshing.
      const q=signed?(Math.round(sign*(r-Math.sqrt(distance2))*256)||sign):sign*256
      const margin=signed?Math.sign(q)*Math.max(Math.abs(q),32):q
      const density=sign<0?Math.min(old[0],margin):Math.max(old[0],margin)
      const mat=signed?(sign>0&&old[0]<0&&density>0?request.material:old[1]):sign<0?b[1]:request.material
      if(old[0]===density&&old[1]===mat)continue
      if(density===b[0]&&mat===b[1])next.delete(id);else next.set(id,Object.freeze([density,mat]))
      changed.add(id)
    }
    const effort=mechanical?measure(values,next,changed,request.mode,request.material,request.strictMaterial):null
    return {next,changed,effort}
  }
  function measure(start,end,changed,mode,material,strictMaterial=false){
    return editEffort({changed,coords,dims,recipe,mode,material,strictMaterial,
      before:(...p)=>sampleFrom(start,...p),after:(...p)=>sampleFrom(end,...p)})
  }
  function boundsFor(ids){
    const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity]
    for(const id of ids)coords(id).forEach((v,i)=>{lo[i]=Math.min(lo[i],v-1);hi[i]=Math.max(hi[i],v+1)})
    return Object.freeze({min:freezeVec(position(...lo)),max:freezeVec(position(...hi))})
  }
  function cutCount(active){return [...active.values()].reduce((sum,l)=>sum+l.cuts.length,0)}
  function finish(next,changed,effort,extra={},state=null){
    const nextBase=state?.permanent??next,nextSeen=state?.seen??seen,nextLeases=state?.leases??leases
    const nextTick=state?.tick??clock
    const modified=changed.size>0||!!state
    // Always reserve room and at least one future revision for every return.
    if(nextLeases.size+revision+Number(modified)>MAX_REVISION)return denied('revision-budget')
    if(nextSeen.size&&nextBase.size+cutCount(nextLeases)>MAX_DELTAS)return denied('delta-budget')
    if(nextSeen.size&&JSON.stringify(serialize(nextBase,revision+1,nextSeen,nextLeases,nextTick)).length>maxSnapshotText-16)
      return denied('save-budget')
    if(next.size>MAX_DELTAS)throw RangeError('Voxel delta budget')
    const from=revision,dirty=new Set()
    for(const id of changed){
      const [x,y,z]=coords(id)
      for(let k=Math.floor((z-2)/CHUNK);k<=Math.floor((z+(mesher==='dual'?2:1))/CHUNK);k++)
        for(let j=Math.floor((y-2)/CHUNK);j<=Math.floor((y+(mesher==='dual'?2:1))/CHUNK);j++)
          for(let i=Math.floor((x-2)/CHUNK);i<=Math.floor((x+(mesher==='dual'?2:1))/CHUNK);i++){
            const key=i+','+j+','+k;if(keySet.has(key))dirty.add(key)
          }
    }
    const dirtyKeys=Object.freeze(keys.filter(k=>dirty.has(k))),target=from+Number(modified)
    // Exact changed sample AABB plus one interpolating cell, conservative
    // native occupancy and streamed readiness, including signed halo.
    const bounds=recipe.brush&&changed.size?boundsFor(changed):null
    let used=false
    const preparedAt=clock
    return Object.freeze({...extra,from,target,modified,changed:changed.size,keys:dirtyKeys,...(bounds?{bounds}:{}),...(effort?{effort}:{}),
      mesh:key=>extract(chunk(key),(...p)=>sampleFrom(next,...p),position,dims,recipe.materials.length),
      commit(){
        if(used||revision!==from||clock!==preparedAt)throw Error('Stale voxel proposal')
        used=true
        if(modified){
          delta=next;permanent=nextBase;revision=target;leases=nextLeases;seen=nextSeen
          clock=savedTick=nextTick;previous=state?.previous??null
        }
        return snapshot()
      }})
  }
  function denied(reason){return {denied:true,reason,from:revision,target:revision,keys:[],changed:0}}
  // Compare the visible union with the permanent base. Permanent cuts can
  // take custody from a lease, but cannot mint another copy of that mass.
  function permanentChange(next,ids,effort,extra,state={}){
    const effective=composeCuts(next,leases,baseAt),changed=effectiveChanges(ids,delta,effective)
    if(leases.size&&extra.regions[0].mode==='dig'&&extra.regions.length===1){
      const net=measure(delta,effective,changed,'dig',0)
      // Interpolation of two different cuts can expose a small *additional*
      // wedge at a material boundary. It joins custody until the last cut
      // expires, so a negative withdrawal must never be clamped away.
      const flow=recipe.materials.flatMap(material=>{
        const removedM3=net.materials.find(r=>r.id===material)?.volumeM3??0
        const sinkM3=effort.materials.find(r=>r.id===material)?.volumeM3??0
        if(!removedM3&&!sinkM3)return []
        const fromHeldM3=Math.max(0,sinkM3-removedM3),toHeldM3=Math.max(0,removedM3-sinkM3)
        const density=recipe.mechanics.profiles[material].densityKgM3
        return [Object.freeze({material,removedM3,removedKg:removedM3*density,fromHeldM3,fromHeldKg:fromHeldM3*density,
          toHeldM3,toHeldKg:toHeldM3*density,sinkM3,sinkKg:sinkM3*density})]
      })
      extra.ledger=Object.freeze({...extra.ledger,version:1,...(flow.length===1?flow[0]:{}),flow:Object.freeze(flow)})
    }
    return finish(effective,changed,effort,extra,{...state,permanent:next})
  }
  function impact(request){
    if(!exact(request,['revision','stimulus',...(own(request,'destinationM')?['destinationM']:[])]))return denied('invalid-request')
    if(request.revision!==revision||revision===MAX_REVISION)return denied('stale')
    const s=physicalStimulus(request.stimulus)
    if(s.tick<clock||leases.size&&s.tick!==clock)return denied('stale-tick')
    if(s.durationTicks&&(leases.size>=maxLeases||s.tick+s.durationTicks>stimulusLimits.tick))return denied('lease-budget')
    if(s.durationTicks&&own(request,'destinationM'))return denied('temporary-transfer')
    const plan=planSdfImpact({request,stimulus:s,recipe,dims,values:permanent,brush,boundsFor,seen,sample,materialMoistureAt})
    if(plan.denied)return plan
    const {key,next,changed,effort,ledger,regions}=plan
    const state={tick:s.tick,seen:new Set(seen).add(key)}
    const overlapping=intersectsCut(regions,leases,boundsFor)
    if(s.durationTicks){
      const cuts=[...changed].sort((a,b)=>a-b).map(id=>Object.freeze([id,rowAt(next,id)[0]]))
      const lease=Object.freeze({owner:key,start:s.tick,expires:s.tick+s.durationTicks,material:ledger.material,cuts:Object.freeze(cuts)})
      if(overlapping&&[...leases.values()].some(l=>l.material!==lease.material&&intersectsCut(regions,[l],boundsFor)))
        return denied('material-conflict')
      const active=new Map(leases).set(key,lease)
      const effective=composeCuts(permanent,active,baseAt),ids=effectiveChanges(changed,delta,effective)
      const net=measure(delta,effective,ids,'dig',0,true)
      if(net.materialConflict||net.materials.some(m=>m.id!==lease.material))return denied('material-conflict')
      const heldM3=net.volumeM3,heldKg=heldM3*recipe.mechanics.profiles[lease.material].densityKgM3
      const onsetJ=heldM3?ledger.onsetJ:0,workJ=net.requiredJ
      if(workJ+onsetJ>plan.response.deliveredJ+1e-9)return denied('insufficient-work')
      const receipt=Object.freeze({...ledger,removedM3:heldM3,removedKg:heldKg,heldM3,heldKg,sinkM3:0,sinkKg:0,
        onsetJ,workJ,remainingJ:Math.max(0,ledger.inputJ-onsetJ-workJ),expires:lease.expires})
      return finish(effective,ids,net,{ledger:receipt,regions},{...state,permanent,leases:active})
    }
    if(overlapping&&regions.length>1)return denied('lease-conflict')
    if(!leases.size&&regions.length===1)state.previous={key,before:new Map([...changed].map(id=>[id,permanent.get(id)])),ledger}
    return permanentChange(next,changed,effort,{ledger,regions},state)
  }
  function restore({revision:expected,owner}){
    if(expected!==revision||revision===MAX_REVISION||!previous||previous.key!==owner)return denied('stale-owner')
    const next=new Map(delta),changed=new Set(previous.before.keys())
    for(const [id,row] of previous.before)if(row)next.set(id,row);else next.delete(id)
    const {material,removedM3,removedKg}=previous.ledger
    const ledger=Object.freeze({version:1,owner,material,fromSinkM3:removedM3,fromSinkKg:removedKg,depositedM3:removedM3,depositedKg:removedKg})
    return finish(next,changed,null,{ledger,regions:[{mode:'fill',bounds:boundsFor(changed)}]})
  }
  const leaseBounds=new WeakMap()
  function due(tick){
    if(!integer(tick,1,stimulusLimits.tick)||tick!==clock+1)throw RangeError('Expected next voxel tick')
    clock=tick
    return [...leases.keys()].filter(k=>leases.get(k).expires<=tick).sort().map(owner=>{
      const l=leases.get(owner)
      if(!leaseBounds.has(l))leaseBounds.set(l,boundsFor(l.cuts.map(p=>p[0])))
      return {owner,bounds:leaseBounds.get(l)}
    })
  }
  function expire({owner}){
    const layer=leases.get(owner)
    if(!layer||layer.expires>clock||revision===MAX_REVISION)return denied('stale-owner')
    const active=new Map(leases);active.delete(owner)
    const next=composeCuts(permanent,active,baseAt)
    const changed=effectiveChanges(layer.cuts.map(p=>p[0]),delta,next)
    // Meter the reverse difference using the material in the *revealed*
    // solid. Never approximate an inverse with a positive brush.
    const amount=measure(next,delta,changed,'dig',0)
    const flow=Object.freeze(amount.materials.map(({id:material,volumeM3:depositedM3})=>{
      const depositedKg=depositedM3*recipe.mechanics.profiles[material].densityKgM3
      return Object.freeze({material,fromHeldM3:depositedM3,fromHeldKg:depositedKg,depositedM3,depositedKg})
    }))
    const depositedM3=amount.volumeM3,depositedKg=flow.reduce((n,r)=>n+r.depositedKg,0)
    const ledger=Object.freeze({version:1,owner,flow,fromHeldM3:depositedM3,fromHeldKg:depositedKg,depositedM3,depositedKg})
    const regions=changed.size?[{mode:'fill',bounds:boundsFor(changed)}]:[]
    return finish(next,changed,null,{ledger,regions},{permanent,leases:active})
  }
  return Object.freeze({recipe,keys:Object.freeze(keys),dims:freezeVec(dims),sample,position,lattice,snapshot,prepare,
    ...(recipe.brush?{impact,restore,due,expire}:{}),get tick(){return clock},get active(){return leases.size},
    get revision(){return revision},
    mesh:key=>extract(chunk(key),(...p)=>sampleFrom(delta,...p),position,dims,recipe.materials.length)})
}
// Six tetrahedra share cube diagonal 0→6 with identical face diagonals in
// every chunk. For each crossing edge interpolate the *same* global samples
// in canonical endpoint order; no independently rounded per-chunk edges.
// Original implementation of elementary linear zero crossing, no copied tables.
const corners=[[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]]
const tets=[[0,1,2,6],[0,2,3,6],[0,3,7,6],[0,7,4,6],[0,4,5,6],[0,5,1,6]]
const subtract=(a,b)=>a.map((v,i)=>v-b[i])
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0)
function unit(a){const len=Math.hypot(...a);return len>1e-12?a.map(v=>v/len):null}
// Exact volume fraction of the positive half of a linearly interpolated
// tetrahedron. Reference tetra has determinant1 (volume1/6); its affine
// change of basis to the same mesh tetra cancels in the normalized fraction.
const tetraReference=[[0,0,0],[1,0,0],[0,1,0],[0,0,1]]
const determinant=(a,b,c,d)=>Math.abs(dot(subtract(b,a),cross(subtract(c,a),subtract(d,a))))
export function voxelTetraSolidFraction(densities){
  if(!Array.isArray(densities)||densities.length!==4||densities.some(d=>!Number.isFinite(d)||d===0))throw RangeError('Invalid voxel tetra density')
  const rows=densities.map((d,i)=>({d,p:tetraReference[i]})),positive=rows.filter(r=>r.d>0),negative=rows.filter(r=>r.d<0)
  if(!positive.length)return 0
  if(!negative.length)return 1
  const ratio=(a,b)=>a.d/(a.d-b.d)
  if(positive.length===1)return negative.reduce((v,b)=>v*ratio(positive[0],b),1)
  if(negative.length===1)return 1-positive.reduce((v,b)=>v*ratio(negative[0],b),1)
  const [a,b]=positive,[c,d]=negative
  const point=(p,q)=>p.p.map((v,i)=>v+(q.p[i]-v)*ratio(p,q))
  const ac=point(a,c),ad=point(a,d),bc=point(b,c),bd=point(b,d)
  // The clipped wedge is three nonoverlapping tetrahedra.
  return bound(determinant(a.p,b.p,ac,ad)+determinant(b.p,ac,ad,bd)+determinant(b.p,ac,bc,bd),0,1)
}
function editEffort({changed,coords,dims,recipe,mode,material,strictMaterial=false,before,after}){
  // Only cells incident to changed lattice samples can change solid volume.
  // No geometry allocation, native query or hidden edit occurs here.
  const cells=new Map(),volumes=recipe.materials.map(()=>0)
  let materialConflict=false
  for(const id of changed){
    const [x,y,z]=coords(id)
    for(let a=x-1;a<=x;a++)for(let b=y-1;b<=y;b++)for(let c=z-1;c<=z;c++)
      if(a>=0&&b>=0&&c>=0&&a<dims[0]&&b<dims[1]&&c<dims[2])cells.set(a+','+b+','+c,[a,b,c])
  }
  const cellVolume=recipe.cellSize**3/6
  const profiles=recipe.materials.map(id=>recipe.mechanics.profiles[id])
  for(const cell of cells.values()){
    const points=corners.map(c=>c.map((v,i)=>v+cell[i]))
    const prev=points.map(p=>before(...p)),next=points.map(p=>after(...p))
    for(const tet of tets){
      if(tet.every(i=>prev[i][0]===next[i][0]))continue
      const a=voxelTetraSolidFraction(tet.map(i=>prev[i][0])),b=voxelTetraSolidFraction(tet.map(i=>next[i][0]))
      const volume=(mode==='dig'?a-b:b-a)*cellVolume
      if(volume< -1e-12)throw Error('Nonmonotonic voxel material edit')
      if(volume<=0)continue
      let mat=material
      if(strictMaterial){
        // Hardest-material metering is a conservative *work* price, but is
        // not mass custody: mixed tets can falsely credit already-present
        // soft matter to a new deposit of harder matter. The single-material
        // stimulus transaction therefore admits only homogeneous solid tets.
        const positive=tet.map(i=>prev[i]).filter(v=>v[0]>0).map(v=>v[1])
        if(mode==='dig')materialConflict ||= new Set(positive).size>1
        else materialConflict ||= positive.some(m=>m!==material) ||
          tet.map(i=>next[i]).some(v=>v[0]>0&&v[1]!==material)
      }
      if(mode==='dig'){
        // Conservative mixed-cell rule: use hardest OLD positive sample
        // across this actual changed tetra. It cannot underprice mineral
        // extraction next to a softer optical layer.
        mat=tet.map(i=>prev[i]).filter(v=>v[0]>0).map(v=>v[1])
          .reduce((best,m)=>best===null||profiles[m].excavationJPerM3>profiles[best].excavationJPerM3?m:best,null)
        if(mat===null)throw Error('Removed volume without solid material')
      }
      volumes[mat]+=volume
    }
  }
  const materials=Object.freeze(recipe.materials.flatMap((id,i)=>volumes[i]>0?[Object.freeze({id,volumeM3:volumes[i],
    workJ:materialEditWork(profiles[i],mode,volumes[i])})]:[]))
  return Object.freeze({volumeM3:materials.reduce((n,m)=>n+m.volumeM3,0),
    requiredJ:materials.reduce((n,m)=>n+m.workJ,0),spentJ:0,materials,...(materialConflict?{materialConflict}: {})})
}
function meshChunk(chunk,sample,position,dims,materialCount=2,refine=null){
  // Out-of-domain gradients use the same fixed air skirt; no chunk-local
  // derivatives, no terrain height lookup over caves/overhangs.
  const density=(x,y,z)=>x<0||y<0||z<0||x>dims[0]||y>dims[1]||z>dims[2]?-256:sample(x,y,z)[0]
  const start=chunk.map(v=>v*CHUNK),cache=new Map(),buckets=Array.from({length:materialCount},()=>[])
  const compare=(a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]
  function corner(p){
    const id=p.join(',')
    if(cache.has(id))return cache.get(id)
    const [x,y,z]=p,[d,mat]=sample(...p)
    const normal=[density(x-1,y,z)-density(x+1,y,z),density(x,y-1,z)-density(x,y+1,z),density(x,y,z-1)-density(x,y,z+1)]
    const row={p,d,mat,n:normal};cache.set(id,row);return row
  }
  function crossing(a,b){
    if(compare(a.p,b.p)>0)[a,b]=[b,a]
    const t=a.d/(a.d-b.d)
    const p=position(...a.p.map((v,i)=>v+(b.p[i]-v)*t))
    const normal=unit(a.n.map((v,i)=>v+(b.n[i]-v)*t))
    return {p,n:normal,mat:a.d>0?a.mat:b.mat}
  }
  function triangle(a,b,c,outward){
    let n=unit(cross(subtract(b.p,a.p),subtract(c.p,a.p)))
    if(!n)return // zero area guard; no authored solid from a degenerate edge
    if(dot(n,outward)<0){[b,c]=[c,b];n=n.map(v=>-v)}
    const mat=a.mat===b.mat||a.mat===c.mat?a.mat:b.mat===c.mat?b.mat:Math.min(a.mat,b.mat,c.mat)
    // Dominant-face world UV projection; no chunk-local phase reset. This
    // initial smooth mesh has projection seams, not a triplanar renderer.
    const axis=Math.abs(n[1])>=Math.abs(n[0])&&Math.abs(n[1])>=Math.abs(n[2])?1:Math.abs(n[0])>=Math.abs(n[2])?0:2
    for(const v of [a,b,c]){
      const uv=axis===1?[v.p[0],v.p[2]]:axis===0?[v.p[2],v.p[1]]:[v.p[0],v.p[1]]
      buckets[mat].push(...v.p,...(v.n??n),...uv)
    }
  }
  for(let z=start[2];z<start[2]+CHUNK;z++)for(let y=start[1];y<start[1]+CHUNK;y++)for(let x=start[0];x<start[0]+CHUNK;x++){
    const rows=corners.map(c=>corner([x+c[0],y+c[1],z+c[2]]))
    for(const tet of refine?refine(rows,tets):tets){
      const solid=tet.map(i=>rows[i]).filter(r=>r.d>0),air=tet.map(i=>rows[i]).filter(r=>r.d<0)
      if(!solid.length||!air.length)continue
      const center=r=>r.reduce((a,b)=>a.map((v,i)=>v+b.p[i]/r.length),[0,0,0])
      const outward=subtract(center(air),center(solid))
      if(solid.length===1){const a=solid[0];triangle(...air.map(b=>crossing(a,b)),outward)}
      else if(air.length===1){const a=air[0];triangle(...solid.map(b=>crossing(a,b)),outward)}
      else{
        const [a,b]=solid,[c,d]=air
        const ac=crossing(a,c),ad=crossing(a,d),bc=crossing(b,c),bd=crossing(b,d)
        triangle(ac,ad,bd,outward);triangle(ac,bd,bc,outward)
      }
    }
  }
  const count=buckets.reduce((n,b)=>n+b.length/8,0)
  if(count/3>voxelBudget.maxTrianglesPerChunk)throw Error('Voxel geometry budget')
  const vertices=new Float32Array(count*3),normals=new Float32Array(count*3),uv=new Float32Array(count*2),indices=new Uint32Array(count),groups=[]
  let i=0
  for(let mat=0;mat<buckets.length;mat++){
    const b=buckets[mat],first=i
    for(let j=0;j<b.length;j+=8,i++){
      vertices.set(b.slice(j,j+3),i*3);normals.set(b.slice(j+3,j+6),i*3);uv.set(b.slice(j+6,j+8),i*2);indices[i]=i
    }
    if(i>first)groups.push({start:first,count:i-first,materialIndex:mat})
  }
  return {vertices,normals,uv,indices,groups,triangles:count/3}
}
export function voxelGeometry(mesh){
  const geo=new T.BufferGeometry()
  if(mesh.cells)geo.userData.voxelFaces=mesh.cells
  geo.setAttribute('position',new T.BufferAttribute(mesh.vertices,3))
  geo.setAttribute('normal',new T.BufferAttribute(mesh.normals,3))
  geo.setAttribute('uv',new T.BufferAttribute(mesh.uv,2))
  geo.setIndex(new T.BufferAttribute(mesh.indices,1))
  for(const g of mesh.groups)geo.addGroup(g.start,g.count,g.materialIndex)
  if(mesh.triangles){geo.computeBoundingBox();geo.computeBoundingSphere()}
  return geo
}
// The host owns one existing scene, native terrain port group and fixed tick.
// Legacy all-active <=12 chunks or explicit 3D bounded residency. Same
// geometry/material/native ownership and synchronous edit transaction. No
// extra renderer, physics, offscreen ticks or LOD. Edit callback is synchronous;
// host must prohibit edits during physics/render and validate live occupants.
export function createVoxelScene({recipe,snapshot=null,mesher='tetra',scene,physics,pool,quality=0,admitEdit,homogeneousTerrainMaterials=false,farVisual=false,farWorkerFactory=null,materialTransition=false,materialMoistureAt=null}={}){
  if(!scene?.isScene||typeof physics?.addTerrain!=='function'||typeof physics?.removeTerrain!=='function'||
    !integer(quality,0,2)||typeof admitEdit!=='function'||typeof homogeneousTerrainMaterials!=='boolean'||typeof farVisual!=='boolean'||typeof materialTransition!=='boolean'||farWorkerFactory!==null&&typeof farWorkerFactory!=='function'||!farVisual&&farWorkerFactory!==null)throw TypeError('Invalid voxel scene host')
  const field=createVoxelField(recipe,snapshot,{materialMoistureAt,mesher})
  if(farVisual&&(!field.recipe.residency||!field.recipe.heightfieldSource||field.keys.length>voxelFarBudget.maxWorldChunks))throw RangeError('Far visual requires bounded streamed sampled source')
  if(homogeneousTerrainMaterials&&!field.recipe.mechanics)throw RangeError('Homogeneous terrain materials require mechanical profiles')
  if(materialTransition&&(field.cells||farVisual||field.recipe.residency||!field.recipe.heightfieldSource||field.recipe.cellSize!==.5||field.recipe.materials.length!==2))throw RangeError('Optical material transition requires an all-active fine SDF heightfield and two materials')
  const ownedPool=pool??surfacePool(),leases=[]
  const group=new T.Group();group.name='VoxelWorld'
  const rows=new Map(),orphans=new Set(),slots=new Map(),streamed=!!field.recipe.residency
  const keys=new Set(field.keys),chunkSize=CHUNK*field.recipe.cellSize,origin=field.position(0,0,0),edge=field.position(...field.dims)
  let closed=false,failure=null,busy=false,serial=0,remeshes=0,stream=null,loads=0,retires=0,peakResident=0,far=null,transition=null
  function release(row){
    if(row.released)return
    if(row.id!==null){if(physics.removeTerrain(row.id)===false)throw Error('Voxel native remove refused');row.id=null}
    row.mesh.removeFromParent();row.mesh.geometry.dispose();row.released=true;orphans.delete(row)
  }
  function stage(key,data){
    const geometry=voxelGeometry(data),mesh=new T.Mesh(geometry,leases.map(l=>l.material))
    mesh.name='Voxel '+key;mesh.castShadow=mesh.receiveShadow=true
    const row={key,data,mesh,released:false,id:data.triangles?'voxel:'+key+':'+(++serial):null}
    // Only a literally homogeneous emitted triangle group receives its
    // exact independently authored mechanical profile. A mixed chunk must
    // remain ONE native trimesh with existing uniform fallback: splitting by
    // material would change native seam contacts. Render geometry unchanged.
    const g=data.groups.length===1?data.groups[0]:null
    const profile=homogeneousTerrainMaterials&&g&&g.start===0&&g.count===data.indices.length
      ?field.recipe.mechanics.profiles[field.recipe.materials[g.materialIndex]]:undefined
    row.profile=profile
    try{register(row)}
    catch(error){geometry.dispose();throw error}
    orphans.add(row);return row
  }
  function register({id,data,profile}){
    if(id!==null&&(profile===undefined?physics.addTerrain(id,data.vertices,data.indices)
      :physics.addTerrain(id,data.vertices,data.indices,profile))===false)throw Error('Voxel native add refused')
  }
  function rollback(staged,error){
    const errors=[error]
    for(const row of [...staged].reverse())try{release(row)}catch(e){errors.push(e)}
    if(errors.length>1){failure=new AggregateError(errors,'Voxel native rollback failed');throw failure}
    throw error
  }
  function attach(row){far?.setNear(row.key,true);rows.set(row.key,row);orphans.delete(row);if(row.data.triangles)group.add(row.mesh)}
  // worldStream owns stable slot identity. Edits swap slot.row, not the
  // scheduler's lease; a later retire always releases the current mesh.
  function loadChunk(key,{signal}){
    if(closed||signal.aborted)return null
    if(failure)throw failure
    if(!keys.has(key)||slots.has(key)||rows.size>=voxelResidencyBudget.maxResident)throw Error('Invalid voxel residency load')
    const wasBusy=busy;busy=true
    try{
      const row=stage(key,field.mesh(key)),slot={key,row}
      try{attach(row);slots.set(key,slot);loads++;peakResident=Math.max(peakResident,rows.size)}
      catch(error){rollback([row],error)}
      return slot
    }finally{busy=wasBusy}
  }
  function retireChunk(key,slot){
    if(!slot||closed&&slot.row.released)return
    if(slots.get(key)!==slot||rows.get(key)!==slot.row)throw Error('Voxel residency identity mismatch')
    const wasBusy=busy;busy=true
    try{release(slot.row);rows.delete(key);slots.delete(key);far?.setNear(key,false);retires++}
    catch(error){failure=error;throw error}
    finally{busy=wasBusy}
  }
  function keysForBounds(bounds){
    if(!bounds||!vec(bounds.min,Number.isFinite)||!vec(bounds.max,Number.isFinite)||bounds.min.some((n,i)=>n>bounds.max[i]||n<origin[i]||bounds.max[i]>edge[i]))throw RangeError('Voxel bounds outside world')
    // The closed native footprint includes every touching chunk even when
    // exactly on its seam. No field-height or synthetic support query.
    const lo=bounds.min.map((v,i)=>Math.max(0,Math.floor((v-origin[i]-1e-8)/chunkSize)))
    const hi=bounds.max.map((v,i)=>Math.min(field.recipe.chunks[i]-1,Math.floor((v-origin[i]+1e-8)/chunkSize)))
    const out=[]
    for(let z=lo[2];z<=hi[2];z++)for(let y=lo[1];y<=hi[1];y++)for(let x=lo[0];x<=hi[0];x++)out.push(x+','+y+','+z)
    return out
  }
  function footprintReady(bounds){
    if(closed||failure)return false
    let wanted
    try{wanted=keysForBounds(bounds)}catch{return false}
    const active=new Set([...stream.values()].map(s=>s.key))
    return wanted.every(k=>active.has(k)&&slots.has(k)&&!slots.get(k).row.released)
  }
  function ready(bounds){return !busy&&footprintReady(bounds)}
  function updateResidency(position,wanted){
    if(closed||failure||busy)throw Error('Voxel scene unavailable')
    if(![position?.x,position?.y,position?.z].every(Number.isFinite)||!Array.isArray(wanted)||
      wanted.length>voxelResidencyBudget.maxResident||new Set(wanted).size!==wanted.length||wanted.some(k=>!keys.has(k)))throw RangeError('Invalid voxel residency pins')
    // The field's centered XZ coordinates are translated to its nonnegative
    // global lattice chunk keys. Explicit pins include all live footprints.
    busy=true
    try{stream.update({x:position.x-origin[0],y:position.y-origin[1],z:position.z-origin[2]},wanted)}
    catch(error){failure=error;throw error}
    finally{busy=false}
  }
  try{
    for(const key of field.recipe.materials)leases.push(ownedPool.acquire(materialCatalogue[key].recipe,quality))
    if(farVisual)far=createVoxelFarVisual({field,mesher,scene,materials:leases.map(l=>l.material),geometryFor:voxelGeometry,workerFactory:farWorkerFactory})
    if(materialTransition)transition=createVoxelMaterialTransition(leases.map(l=>l.material))
    if(streamed)stream=worldStream({dimensions:3,size:chunkSize,radius:0,budget:voxelResidencyBudget.maxInFlight,
      seed:field.recipe.seed,lodFor:()=>0,loadSector:loadChunk,unloadSector:retireChunk,onError:error=>{failure=error}})
    else for(const key of field.keys)attach(stage(key,field.mesh(key)))
    if(transition)transition.prepare([...rows.values()].map(r=>r.mesh)).commit()
    scene.add(group)
  }catch(error){
    try{rollback([...rows.values()],error)}finally{far?.dispose();transition?.dispose();for(const l of leases)l.release();if(!pool)ownedPool.dispose()}
  }
  function edit(request,prepare=field.prepare){
    if(closed||failure||busy)throw Error('Voxel scene unavailable')
    busy=true
    try{
      const proposal=prepare(request)
      if(proposal.denied)return {status:'denied',reason:proposal.reason??'insufficient-work',revision:field.revision,dirty:[],...(proposal.effort?{effort:proposal.effort}:{})}
      if(!proposal.changed&&!proposal.modified)return {status:'unchanged',revision:field.revision,dirty:[],...(proposal.effort?{effort:proposal.effort}:{})}
      // Admission is host-owned. Never auto-fill through an actor/rigid body.
      // Caller receives exact affected world AABB including interpolation halo.
      const bounds=proposal.bounds??(proposal.regions?null:{min:field.position(...request.center.map(v=>v-request.radius-1)),max:field.position(...request.center.map(v=>v+request.radius+1))})
      for(const region of proposal.regions??[{mode:request.mode,bounds}]){
        const {bounds,mode}=region
        if(streamed&&!footprintReady(bounds))return {status:'denied',reason:'unresident-footprint',revision:field.revision,dirty:[],...(proposal.effort?{effort:proposal.effort}:{})}
        if(admitEdit(Object.freeze({mode,bounds:Object.freeze({min:freezeVec(bounds.min),max:freezeVec(bounds.max)}),revision:proposal.from,...(proposal.effort?{effort:proposal.effort}:{})}))!==true)
          return {status:'denied',revision:field.revision,dirty:[],...(proposal.effort||proposal.regions?{reason:'occupied-or-host-denied'}:{}),...(proposal.effort?{effort:proposal.effort}:{})}
      }
      // The global field records every changed sample; only currently
      // attached dirty halo chunks need native/render replacement. Absent
      // neighbors are generated from the newest field when they load.
      const residentDirty=streamed?proposal.keys.filter(k=>rows.has(k)):proposal.keys
      const staged=[],farEdit=far?.prepareEdit(proposal);let opticalPlan=null
      try{for(const key of residentDirty)staged.push(stage(key,proposal.mesh(key)))
        if(transition){const replacement=new Map(staged.map(r=>[r.key,r]));opticalPlan=transition.prepare([...rows.values()].map(r=>(replacement.get(r.key)??r).mesh))}
      }
      catch(error){farEdit?.discard();rollback(staged,error)}
      // Both old and staged registrations exist only during this synchronous
      // transaction, without a native tick or render. Commit new visual and
      // physics together. Keep all prior CPU buffers and meshes intact until
      // every removal succeeds. A refusal leaves that registration unchanged.
      const detached=[]
      try{
        for(const key of residentDirty){
          const old=rows.get(key)
          if(old.id===null)continue
          if(physics.removeTerrain(old.id)===false)throw Error('Voxel native remove refused')
          detached.push(old)
        }
      }catch(error){
        farEdit?.discard()
        try{for(const old of detached)register(old)}
        catch(restoreError){failure=new AggregateError([error,restoreError],'Voxel native restore failed')}
        if(physics.failed)failure=physics.failed
        if(failure)group.visible=false
        rollback(staged,failure??error)
      }
      for(const key of residentDirty){const old=rows.get(key);old.id=null;release(old)}
      for(const row of staged){attach(row);if(streamed)slots.get(row.key).row=row}
      if(opticalPlan)try{opticalPlan.commit()}catch(error){failure=error;throw error}
      proposal.commit();farEdit?.commit();remeshes+=staged.length
      return {status:'committed',...(proposal.ledger?{ledger:proposal.ledger}:{}),revision:field.revision,changed:proposal.changed,dirty:[...proposal.keys],...(streamed?{residentDirty:[...residentDirty]}:{}),...(proposal.effort?{effort:{...proposal.effort,spentJ:proposal.effort.requiredJ}}:{})}
    }finally{busy=false}
  }
  function advance(tick){
    if(closed||failure||busy)throw Error('Voxel scene unavailable')
    const results=[]
    for(const {owner} of field.due(tick)){
      // The actual reverse difference determines admission, not the full
      // original cut. An entirely masked cut has no native restoration and
      // can release its ownership even while the original chunk is absent.
      const answer=edit({owner},field.expire)
      results.push({owner,...answer})
    }
    return results
  }
  function navigationInput(){
    if(closed||failure||busy)throw Error('Voxel scene unavailable')
    if(streamed&&stream.backlog)throw Error('Voxel navigation residency incomplete')
    const vertices=[],indices=[]
    const values=streamed?[...rows.keys()].sort().map(k=>rows.get(k)):rows.values()
    for(const {data} of values){const offset=vertices.length/3;for(const v of data.vertices)vertices.push(v);for(const i of data.indices)indices.push(i+offset)}
    return {revision:field.revision,...(streamed?{residencyRevision:stream.revision}:{}),positions:Float32Array.from(vertices),indices:Uint32Array.from(indices)}
  }
  // Habitat observes the same native triangles as navigation, with the
  // physical material groups from their current resident publication.
  // Navigation retains its original geometry-only result and ownership.
  function habitatInput(){
    const nav=navigationInput(),groups=[]
    const values=streamed?[...rows.keys()].sort().map(k=>rows.get(k)):rows.values()
    let offset=0
    for(const {data} of values){
      for(const group of data.groups)groups.push({...group,start:offset+group.start})
      offset+=data.indices.length
    }
    return {...nav,substrate:{version:1,recipeKey:checkpointChecksum(checkpointJSON(field.recipe)),
      materials:[...field.recipe.materials],groups}}
  }
  return {edit:request=>edit(request),...(field.impact?{impact:request=>edit(request,field.impact),restore:request=>edit(request,field.restore),advance}:{}),get tick(){return field.tick},get activeLeases(){return field.active},snapshot:field.snapshot,navigationInput,habitatInput,lattice:field.lattice,position:field.position,...(streamed?{updateResidency,keysForBounds,ready}:{}),...(far?{presentFar(frame,position){if(closed||failure||busy)return false;return far.present(frame,position)}}:{}),get revision(){return field.revision},get failed(){return failure},
    get stats(){const data=[...rows.values()].map(r=>r.data);return {chunks:rows.size,render:group.children.length,triangles:data.reduce((n,d)=>n+d.triangles,0),
      geometryBytes:data.reduce((n,d)=>n+d.vertices.byteLength+d.normals.byteLength+d.uv.byteLength+d.indices.byteLength,0),remeshes,materials:ownedPool.stats,...(far?{farVisual:far.stats()}:{}),
      ...(transition?{opticalTransition:transition.stats}:{}),
      ...(streamed?{residency:{worldChunks:field.keys.length,ready:stream.count,attached:rows.size,backlog:stream.backlog,revision:stream.revision,peakResident,loads,retires,maxResident:voxelResidencyBudget.maxResident,maxInFlight:voxelResidencyBudget.maxInFlight}}:{})}},
    ...(field.cells?{cells:field.cells}:{}),
    dispose(){if(closed)return;closed=true;const errors=[]
      if(stream){
        try{stream.dispose()}catch(e){errors.push(e)}
        // A synchronous load may be attached before worldStream publishes
        // its active lease. Dispose that stable slot now; its aborted late
        // scheduler callback sees the already released row and does nothing.
        for(const [key,slot] of [...slots])try{retireChunk(key,slot)}catch(e){errors.push(e)}
      }
      for(const row of new Set([...rows.values(),...orphans]))try{release(row)}catch(e){errors.push(e)}
      far?.dispose();group.removeFromParent();transition?.dispose();for(const l of leases)l.release();if(!pool)ownedPool.dispose();rows.clear();slots.clear()
      if(errors.length)throw new AggregateError(errors,'Voxel disposal incomplete')}}
}

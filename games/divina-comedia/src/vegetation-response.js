// Scene-authored flora indexes, not a second collision world. KCC contact
// identity is the source obstacle itself, and support gates soft vegetation.
import {Matrix4,Vector3} from '@travessia/engine/three'
import {vegetationBranchProfiles,projectedBranchImpact,structuralRootResponseMax} from '@travessia/engine/vegetation-branch-response'
import {createVegetationReaction,vegetationProfiles,vegetationAreaCandidates} from '@travessia/engine/vegetation-reaction'
import {contactStimulus,physicalStimulus} from '@travessia/engine/physical-stimuli'
const limit=256,cell=8,empty=Object.freeze([])
const cellIndex=(x,z)=>x+z*1024 // authored campaign footprint ±8 cells
const cellKey=(x,z)=>cellIndex(Math.floor(x/cell),Math.floor(z/cell))
// All actual LODs + optional directional leaf sectors share one effective
// tip height. This guarantees displacement <= authored profile max at every
// vertex, even where the raw asset extends beyond its nominal height.
export function reactionLocalHeight(...parts){
  let max=.001
  for(const lods of parts)for(const [data] of lods??empty)for(let j=1;j<data.length;j+=5)max=Math.max(max,Math.abs(data[j]))
  return max
}
export function bindReactionDescriptor(o,id,profile,localHeight){
  o.reactionId=id;o.reactionHeight=localHeight*Math.abs(o.m.elements[5])
  o.restRadius=o.bounds.radius
  o.bounds.radius+=vegetationProfiles[profile].maxDeflectionM
  return o
}
export const grassReactionId=(key,row)=>'g:'+key.replace(',','.')+':'+row
const treeKey=o=>[o.kind,o.x,o.z,o.r,o.h,o.spin].join('/')
// Bridge staging adjusts visual anchor height by cloning an authored source;
// the native obstacles retain the original exact author identity. Resolve
// once by invariant authored geometry, and fail closed if ambiguous.
export function vegetationTreeObstacles(obstacles){
  const known=new Set(obstacles),byKey=new Map()
  for(const o of obstacles)if(o.kind==='tree'||o.kind==='cypress'){const key=treeKey(o);byKey.set(key,byKey.has(key)?null:o)}
  return o=>known.has(o)?o:byKey.get(treeKey(o))??null
}
const rootInfluence=(x,y,z,fx,fz,feet,bodyRadius,r)=>{
  if(Math.abs(y-feet)>.35)return 0
  const range=bodyRadius+r,dist=Math.hypot(x-fx,z-fz)
  return dist<range?1-dist/range:0
}
export function campaignVegetationResponse(patches,bushes,trees,sourceId,branchPose=null,rootStructures=null){
  const state=createVegetationReaction(branchPose?{profiles:vegetationBranchProfiles,allowStructuralProfiles:!!rootStructures}:{}),byTree=new Map(),treeDescriptors=new Map(),treeCells=new Map(),bushCells=new Map(),pressurePatches=new Map()
  let packedRows=0
  for(const [key,data] of patches){const ids=Array(data.length/7),[x,z]=key.split(',').map(Number);for(let row=0;row<ids.length;row++)ids[row]=grassReactionId(key,row);pressurePatches.set(cellIndex(x,z),{data,ids});packedRows+=ids.length}
  for(const {source,descriptor} of trees){byTree.set(source,descriptor.reactionId);if(branchPose)treeDescriptors.set(source,descriptor);const k=cellKey(descriptor.x,descriptor.z);if(!treeCells.has(k))treeCells.set(k,[]);treeCells.get(k).push({source,descriptor})}
  for(const o of bushes){const k=cellKey(o.x,o.z);if(!bushCells.has(k))bushCells.set(k,[]);bushCells.get(k).push(o)}
  const rows=Array.from({length:limit},()=>({id:'',profile:'grass',weight:0,direction:[0,0,0],structuralProfile:null})),candidates=[],treeContacts=Array.from({length:limit},()=>({id:'',dx:0,dz:0,v:0}))
  const impactCandidates=[{id:'',profile:'tree',weight:1,direction:undefined,structuralProfile:null,impulseScale:undefined}],matrixScratch=new Matrix4(),axisScratch=new Vector3(),stateScratch=new Float64Array(3)
  let open=false,enabled=false,applied=0,pressure=0,contactCount=0,lastImpact=null,treeCount=0,trackImpact=false,pendingArea=null,lastArea=null;const peakScratch=new Float64Array(3)
  function frame(){enabled=true;treeCount=0;open=false}
  function offer(id,profile,weight,dx,dz){
    if(weight<=0)return
    const n=Math.hypot(dx,dz)
    let row
    if(candidates.length===limit){
      // Keep strongest contacts (stable ID tie break) under bounded admission.
      let weakest=0;for(let k=1;k<candidates.length;k++){const a=candidates[k],b=candidates[weakest];if(a.weight<b.weight||a.weight===b.weight&&a.id>b.id)weakest=k}
      row=candidates[weakest];if(weight<row.weight||weight===row.weight&&id>=row.id)return
    }else{row=rows[candidates.length];candidates.push(row)}
    row.id=id;row.profile=profile;row.weight=weight;row.structuralProfile=profile==='tree'?rootStructures?.get(id)?.response??null:null
    // A planted foot both pushes laterally and compresses soft cover. The
    // exact root center presses straight down rather than choosing a side.
    const soft=profile!=='tree',horizontal=soft?.8:1
    row.direction[0]=n<1e-8?0:horizontal*dx/n
    row.direction[1]=n<1e-8?-1:soft?-.6:0
    row.direction[2]=n<1e-8?0:horizontal*dz/n
  }
  function wall(obstacle,dx,dz){
    const id=byTree.get(obstacle);if(!enabled||!id)return
    const v=Math.hypot(dx,dz);if(v>.05&&treeCount<limit){const c=treeContacts[treeCount++];c.id=id;c.dx=dx;c.dz=dz;c.v=v}
  }
  function begin(body,feet,contact=null){
    if(!enabled||open)return
    candidates.length=0
    const grounded=!!body?.grounded&&Number.isFinite(feet)
    if(grounded){
      const fx=contact?.at.x??body.x,fz=contact?.at.z??body.z
      // Actual supported capsule footprint, not proximity to airborne player.
      const bodyRadius=body.r
      for(let ix=Math.floor((fx-1.5)/cell);ix<=Math.floor((fx+1.5)/cell);ix++)
        for(let iz=Math.floor((fz-1.5)/cell);iz<=Math.floor((fz+1.5)/cell);iz++){
          const key=cellIndex(ix,iz),patch=pressurePatches.get(key),data=patch?.data,ids=patch?.ids
          if(data)for(let j=0;j<data.length;j+=7){
            const w=rootInfluence(data[j],data[j+1],data[j+2],fx,fz,feet,bodyRadius,.23)
            if(w)offer(ids[j/7],'grass',w,data[j]-fx,data[j+2]-fz)
          }
          for(const o of bushCells.get(key)??empty){const m=o.m.elements,w=rootInfluence(o.x,m[13],o.z,fx,fz,feet,bodyRadius,Math.min(.75,(o.restRadius??o.bounds.radius)*.4));if(w)offer(o.reactionId,'bush',w,o.x-fx,o.z-fz)}
        }
      for(let k=0;k<treeCount;k++){const c=treeContacts[k];offer(c.id,'tree',Math.min(1,c.v/3),c.dx,c.dz)}
    }
    pressure=state.begin(state.tick+1,grounded,candidates)
    contactCount+=pressure;open=true;if(pendingArea){const p=pendingArea;pendingArea=null;applyArea(p)}
  }
  function queryArea(x,z,r,offer){
    for(let ix=Math.floor((x-r)/cell);ix<=Math.floor((x+r)/cell);ix++)
      for(let iz=Math.floor((z-r)/cell);iz<=Math.floor((z+r)/cell);iz++){
        const key=cellIndex(ix,iz),patch=pressurePatches.get(key),data=patch?.data
        if(data)for(let j=0;j<data.length;j+=7)offer(patch.ids[j/7],'grass',data[j],data[j+1]+.35,data[j+2])
        for(const o of bushCells.get(key)??empty)offer(o.reactionId,'bush',o.x,o.m.elements[13]+.55,o.z)
        for(const {source,descriptor:o} of treeCells.get(key)??empty)offer(o.reactionId,'tree',o.x,o.m.elements[13]+Math.min(1.5,o.reactionHeight*.25),o.z,source,rootStructures?.get(o.reactionId)?.response??null)
      }
  }
  function applyArea({stimulus,halfAngleRad,heightM,visibility}){
    const sampler=visibility();let selected,result
    try{
      selected=vegetationAreaCandidates(stimulus,{halfAngleRad,heightM,query:queryArea,visible:sampler.visible})
      result=state.impact(stimulus,stimulus.energyJ,selected.candidates)
    }finally{sampler.dispose()}
    const receipt={...result,eventId:stimulus.eventId,energyJ:stimulus.energyJ,positionM:stimulus.positionM,direction:stimulus.direction,halfAngleRad,heightM,scanned:selected.scanned,occluded:selected.occluded,selected:selected.candidates.map(c=>({id:c.id,profile:c.profile,direction:c.direction}))}
    if(result.status==='committed'){lastArea=receipt;applied+=result.appliedJ}
    return receipt
  }
  // The paid cast host may receive a desktop pointer/gamepad event between
  // fixed ticks, or release a charge during a tick. One bounded visit-owned
  // pending packet resolves at the next grounded begin, never outside physics.
  function queueArea(input,{halfAngleRad,heightM,visibility}){
    if(state.disposed||pendingArea)return null
    const stimulus=physicalStimulus(input)
    if(stimulus.sourceId!==sourceId||stimulus.tick!==state.tick+1||stimulus.mode!=='impact'||typeof visibility!=='function')return null
    const area={stimulus,halfAngleRad,heightM,visibility}
    if(open)return applyArea(area)
    pendingArea=area
    return null
  }
  function receiveImpact(target,surfaceContact,input){
    if(!enabled||!open)return null;const id=byTree.get(target);if(!id)return null;const s=physicalStimulus(input);if(s.mode!=='impact')return null;const c=impactCandidates[0];c.id=id;c.profile='tree';c.direction=undefined;c.impulseScale=undefined;c.structuralProfile=rootStructures?.get(id)?.response??null;let allocatedJ=s.energyJ;const info=surfaceContact?.articulation,owner=branchPose?.owner(id),limb=info&&owner?.groups.get(info.group),descriptor=limb&&treeDescriptors.get(target);if(limb&&descriptor&&Number.isFinite(info.lever)&&info.lever>0&&info.lever<=1){const m=reactionMatrix(descriptor,state,stateScratch,matrixScratch),axis=axisScratch.fromArray(limb.axis).transformDirection(m),projection=projectedBranchImpact(s.direction,[axis.x,axis.y,axis.z],info.lever);c.id=limb.reactionId;c.profile=limb.profile;c.direction=projection.direction;c.structuralProfile=limb.structure?.response??null;if(c.structuralProfile)c.impulseScale=Math.sqrt(projection.fraction);allocatedJ*=projection.fraction}
    const result=state.impact(s,allocatedJ,impactCandidates);const receipt={...result,id:c.id,...(c.id!==id?{rootId:id,unappliedTotalJ:s.energyJ-result.appliedJ}:{}),energyJ:s.energyJ,contactId:s.eventId,...(rootStructures?{structuralLimitM:c.structuralProfile?.maxDeflectionM??null,couplingLimitJ:c.structuralProfile?.impactEnergyLimitJ??null,lever:info?.lever??null,projectionFraction:s.energyJ?allocatedJ/s.energyJ:0,surfaceStatus:surfaceContact?.status??null,peakDeflectionM:0,peakTick:null}:{})};if(!rootStructures||result.status==='committed'){lastImpact=receipt;trackImpact=!!rootStructures}applied+=result.appliedJ;return receipt
  }
  function impact(terminal){
    if(!enabled||!open||terminal?.reason!=='wall'||terminal.type!=='terminated')return
    const b=terminal.projectile,id=byTree.get(terminal.target)
    if(!id||!b?.physicalStimulus||b.physicalStimulus.sourceId!==sourceId||!terminal.contactId)return
    const speed=Math.hypot(b.vx,b.vy,b.vz);if(!speed)return
    // Exclusive won wall contact: no editable terrain receiver can also
    // receive this energy. Allocate the packet once; unused energy dissipates.
    const s=contactStimulus(terminal,{...b.physicalStimulus,version:1,tick:state.tick+1,direction:[b.vx/speed,b.vy/speed,b.vz/speed],shape:'sphere'})
    return receiveImpact(terminal.target,terminal.surfaceContact,s)
  }
  function finish(){
    if(!enabled)return
    try{if(!open)begin(null,NaN);state.advance(state.tick+1);branchPose?.commit(state);if(trackImpact){const active=state.sample(lastImpact.id,peakScratch),peak=Math.hypot(...peakScratch);if(peak>lastImpact.peakDeflectionM){lastImpact.peakDeflectionM=peak;lastImpact.peakTick=state.tick}if(!active)trackImpact=false}}finally{open=false;enabled=false;pendingArea=null}
  }
  // Read-only diagnostics, no save keys or visual state injection.
  return {sourceId,state,branchPose,rootResponseMax:rootStructures?structuralRootResponseMax:vegetationProfiles.tree.maxDeflectionM,frame,wall,begin,impact,receiveImpact,queueArea,finish,
    // Optional read-only request outside the renderer/tick path. Useful to
    // diagnose which real authored rows or native wall contacts contributed.
    inspectPressure(){return candidates.map(c=>({id:c.id,profile:c.profile,weight:c.weight,direction:[...c.direction]}))},
    get active(){return enabled},get stats(){return {tick:state.tick,packedRows,stateBytes:state.stateBytes,active:state.activeCount,pressure,contactCount,appliedJ:applied,lastImpact,lastArea,revision:state.revision}}}
}
// Root fixed in world space. One affine deformation translates the effective
// tip, preserving base and shared wood/bark/canopy instance transform.
export function reactionMatrix(o,state,sample,scratch){
  if(!o.reactionId||!state?.sample(o.reactionId,sample))return o.m
  const h=o.reactionHeight
  if(!(h>0)||!(sample[0]||sample[1]||sample[2]))return o.m
  const m=scratch.copy(o.m).elements,scale=m[5]/h
  m[4]+=sample[0]*scale;m[5]+=Math.max(-.8*h,sample[1])*scale;m[6]+=sample[2]*scale
  return scratch
}

import { fixedStep } from '@travessia/engine'
import { beginAimedToolAction,defineToolAction } from '@travessia/engine/tool-actions'
import { sameVoxelSelection,voxelGeometry,raycastVoxel,voxelSurfaceMatches } from '@travessia/engine/voxel-world'
import * as T from '@travessia/engine/three'
import {sweepSolidContact} from '@travessia/engine/character-controller'
import {gameSpec} from '../game.js'
import { check } from './world.js'
import poses from './ground-tool-poses.js'
import axePose from './axe-work-pose.js'
import { treeWorkTarget,isBracedSelection } from './tool-contact.js'
import {veredasWoodContact} from './tree-wood-contact.js'

const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
const xyz=([x,y,z])=>({x,y,z})
const treeContactReach=(origin,point)=>{const d=Math.hypot(point.x-origin.x,point.z-origin.z);return Number.isFinite(d)&&d>=.28&&d<=.62}
const nominalAxe=defineToolAction(axePose)
const supported=(tool,selection)=>Object.hasOwn(poses,tool)&&(!selection||
 selection.operation==='dig'&&selection.brush==='cell'&&(selection.normal[1]>=.65||isBracedSelection(selection)&&selection.normal[1]>0))

// Uses the already presented native mesh/face ownership. A cell's solid
// surface may offer a reachable exposed strike point even when the clicked
// centre is occupied by the actor's feet. Never change the selected cell.
function selectedFace(world,selection,x,z,braced=false){
 const page=[...world.active.values()].find(q=>!q.lod&&voxelSurfaceMatches(selection,q.mesh))
 if(!page)return null
 const geometry=voxelGeometry(page.mesh),material=new T.MeshBasicMaterial({side:T.DoubleSide})
 try{
  const mesh=new T.Mesh(geometry,material)
  const ray=raycastVoxel(new T.Raycaster(new T.Vector3(x,8,z),new T.Vector3(0,-1,0)),[mesh])
  const owner=selection.cells[0].center,native=world.surface(x,z)
  if(!ray?.owner||!ray.owner.every((v,i)=>v===owner[i])||(braced?ray.normal[1]<=0:ray.normal[1]<.65)||!native||Math.abs(native.y-ray.point[1])>.025)return null
  return {target:xyz(ray.point),normal:xyz(ray.normal)}
 }finally{geometry.dispose();material.dispose()}
}

// Native work pose pilot. No second material receiver; the existing
// atomic sculpt operation remains the only authority for ledger mutation.
export function groundToolAuthority(){
 let pending=null,certified=null,committing=false,record=null,impact=null
 const publishImpact=(tick,event,material)=>{
  const p=pending;if(!p?.committed)return
  impact=Object.freeze({id:'work-'+record.startTick+'-'+tick,tick,tool:p.tool,material,
    point:Object.freeze({...event.contactPoint}),direction:Object.freeze({...event.direction})})
 }
 const cancel=()=>{if(pending){pending.action.cancel();record={...record,finishTick:pending.world.data.tick,finishReason:'cancelled',...(pending.kind==='terrain'&&pending.committed?{recoveryReason:'cancelled'}:{})}}pending=null;certified=null}
 function authorizeTool(intent,{trace}){
  const c=certified
  if(!c||intent.tool!==c.tool||intent.kind!==c.kind||intent.id!==c.id||intent.tick!==c.tick||
     intent.revision!==c.revision||intent.selection!==c.selection||distance(intent.target,c.target)>.001)return null
  if(c.guard?.(c.trajectory.from,c.trajectory.to,c.trajectory.radius))return null
  const contact=trace(c.trajectory)
  if(!contact||contact.id!==c.event.id||distance(contact.point,c.event.contactPoint)>.001)return null
  return {intent,trajectory:c.trajectory,contact}
 }
 // A certified paid contact carries the original physical target, never
 // a fresh moving-trunk aim. The live trajectory is rechecked in trace().
 authorizeTool.treeTarget=(id,tick,revision)=>{const c=certified;return c?.kind==='tree'&&c.id===id&&c.tick===tick&&c.revision===revision?c.target:null}
 authorizeTool.terrainTarget=(selection,tick,revision)=>{const c=certified;return c?.kind==='terrain'&&c.selection===selection&&c.tick===tick&&c.revision===revision?c.target:null}
 function prepare(game,shown,current,reselect,commit){
  const {world}=game,{player:p,data,pages,physics}=world
  check(shown?.allowed&&sameVoxelSelection(shown,current)&&shown.operation==='dig'&&shown.brush==='cell'&&supported(shown.tool,shown),'Escolha uma célula')
  check(distance(xyz(shown.point),xyz(current.point))<=.018,'Mira mudou. Confirme novamente.')
  const braced=!p.grounded?world.bracedSupport?.():null
  if(braced){
   // Same host admission as the presented selection; no deeper work
   // or arbitrary airborne contact is admitted.
   check(world.bracedWiden(current.cells[0].center),'Alargue a célula vizinha para sair do poço')
  }
  check((p.grounded&&Math.abs(p.vy)<.01||braced)&&p.moving<.08,'Pare e apoie os pés')
  const selectedPoint=xyz(current.point),clickedNormal=xyz(current.normal),origin={x:p.x,y:p.y,z:p.z}
  check(clickedNormal.y>=.65||braced&&isBracedSelection(current)&&clickedNormal.y>0,'Selecione a face superior do terreno')
  const revision=pages.revision,tool=shown.tool
  const makeSupports=yaw=>{
   const c=Math.cos(yaw),s=Math.sin(yaw)
   return [[-.11,-.116],[-.11,.116],[.11,-.116],[.11,.116]].map(([x,z])=>({x:p.x+x*c-z*s,z:p.z+x*s+z*c}))
  }
  const inSelected=q=>current.cells.some(cell=>
    Math.abs(q.x-cell.position[0])<=current.size/2+.025&&Math.abs(q.z-cell.position[2])<=current.size/2+.025)
  const clickedYaw=Math.atan2(selectedPoint.x-p.x,p.z-selectedPoint.z)
  const supportRemoval=makeSupports(clickedYaw).some(inSelected)
  // The lower half of the actual KCC envelope is a conservative physical
  // exclusion for the sweeping tool head during supporting-cell removal.
  // A strike must approach an exposed part of the cell, not its own feet.
  const self={x:origin.x,z:origin.z,bottom:origin.y-.015,top:origin.y+gameSpec.character.height/2+.015,r:p.r+.015}
  const guard=supportRemoval||braced?(a,b,r)=>sweepSolidContact(a,b,[self],r,q=>q):null
  const query=(a,b,radius)=>{
   const terrain=physics.sweepTerrainContact(a,b,radius),other=physics.toolOcclusion(a,b,radius),own=guard?.(a,b,radius)
   if(own&&(!terrain||own.fraction<=terrain.fraction+1e-7)&&(!other||own.fraction<=other.fraction+1e-7))
     return {id:'self',fraction:own.fraction,blocking:true}
   if(other?.id!=null&&(!terrain||other.fraction<=terrain.fraction+1e-7))return other
   if(!terrain||other&&other.fraction<terrain.fraction-1e-5)return other
   return {id:terrain.body.id,fraction:terrain.fraction,blocking:false,contactPoint:terrain.contactPoint}
  }
  function makeAction(target,normal){
   const yaw=Math.atan2(target.x-p.x,p.z-target.z),supports=makeSupports(yaw)
   const supportedNow=(height=origin.y,tolerance=.025)=>supports.every(q=>{
    const h=world.surface(q.x,q.z)
    return h&&Math.abs(h.y-height)<=tolerance&&(supportRemoval||!inSelected(q))
   })
   check(supportedNow(),'Apoio instável. Mude de posição.')
   return beginAimedToolAction(poses[tool],{origin,target,yaw,normal,startTick:data.tick,durationTicks:108,
    fixedStep,contactWindow:[.40,.75],contactFraction:0,radius:.02,query,
    validate(live){
     if(braced&&!pending?.committed)return world.bracedWiden(current.cells[0].center)&&distance(live,origin)<.015&&pages.revision===revision&&supportedNow(live.y)
     if(!live.grounded||Math.abs(live.vy)>=.01||Math.hypot(live.x-origin.x,live.z-origin.z)>=.015)return false
     // The sole paid sweep has already been delivered. The remesh may
     // change one old square-foot sample even when native KCC support is
     // stable. Recovery follows the current capsule (grounded, vertical
     // velocity and horizontal displacement above), not the pre-hit samples.
     // Before payment, all original support/selection/revision gates remain.
     if(pending?.committed)return true
     return distance(live,origin)<.015&&pages.revision===revision&&supportedNow()
    }})
  }
  let target=selectedPoint,normal=clickedNormal,action
  if(!supportRemoval&&!braced){
   action=makeAction(target,normal)
   check(action.accepted,'Aproxime-se da superfície com a ferramenta')
  }else{
   // Reuse the same authored pose and bounded anatomical solver. Prefer
   // the clicked point if it has a real unobstructed hit; otherwise sample
   // exposed corners of the SAME selected cell. Native first-hit preflight
   // is a disposable action clock; only the subsequent live stroke pays.
   const cell=current.cells[0],h=current.size/2-.015,candidates=[{target,normal}]
   // The camera may see the far edge of the adjacent cell while the
   // actor is below its crest. Sample the facing region of that SAME
   // cell, with unchanged reach, native ownership and first-hit rules.
   const offsets=braced?[-h,-h*2/3,0,h*2/3,h]:[-h,h]
   for(const dx of offsets)for(const dz of offsets){
    if(braced&&Math.hypot(cell.position[0]+dx-p.x,cell.position[2]+dz-p.z)>.75)continue
    const q=selectedFace(world,current,cell.position[0]+dx,cell.position[2]+dz,!!braced)
    if(q)candidates.push(q)
   }
   candidates.sort((a,b)=>distance(a.target,selectedPoint)-distance(b.target,selectedPoint))
   for(const candidate of candidates){
    if(Math.hypot(candidate.target.x-p.x,candidate.target.z-p.z)<=p.r+.02)continue
    let trial
    try{
     trial=makeAction(candidate.target,candidate.normal)
     if(!trial.accepted)continue
     let hit
     for(let i=1;i<=108&&trial.active;i++){
      const result=trial.advance(data.tick+i,p)
      if(result.receipt){hit=result.receipt.event.contactPoint;break}
     }
     if(!hit||distance(hit,candidate.target)>.045||!selectedFace(world,current,hit.x,hit.z,!!braced))continue
     target=candidate.target;normal=candidate.normal;action=makeAction(target,normal)
     if(action.accepted)break
    }catch(error){if(!(error instanceof RangeError)||error.message!=='Apoio instável. Mude de posição.')throw error}
    finally{trial?.cancel?.()}
   }
   check(action?.accepted,'Mire na parte exposta da célula ou ajuste o apoio dos pés')
  }
  return {action,revision,tool,kind:'terrain',id:undefined,target,selectedPoint,supportRemoval,bracedEscape:!!braced,guard,current,shown,reselect,commit,world,committed:false}
 }
 function prepareTreeAim(game,tree,commit,providedAim=null){
  const {world}=game,{player:p,data,pages,physics}=world
  check(data.bag.axe&&tree?.kind==='tree','Equipe o machado')
  const q=world.entities().find(q=>q.id===tree.id),aim=q&&(providedAim??treeWorkTarget(world,q))
  check(aim,'Tronco não está disponível')
  check(p.grounded&&Math.abs(p.vy)<.01&&p.moving<.08,'Pare e apoie os pés')
  const {target,normal}=aim,origin={x:p.x,y:p.y,z:p.z},yaw=Math.atan2(-normal.x,normal.z)
  const reach=Math.hypot(target.x-p.x,target.z-p.z)
  check(reach>=.28&&reach<=.62,'Aproxime-se do tronco com o machado')
  const revision=pages.revision,id=q.id,changed=world.changed
  const c=Math.cos(yaw),s=Math.sin(yaw),supports=[[-.11,-.116],[-.11,.116],[.11,-.116],[.11,.116]].map(([x,z])=>({x:p.x+x*c-z*s,z:p.z+x*s+z*c}))
  const supportedNow=()=>supports.every(v=>{const h=world.surface(v.x,v.z);return h&&Math.abs(h.y-origin.y)<=.035})
  check(supportedNow(),'Apoio instável. Mude de posição.')
  const resident=()=>world.entities().some(t=>t.id===id&&t.kind==='tree'&&t.x===q.x&&t.y===q.y&&t.z===q.z)
  const native=veredasWoodContact(world)
  const query=(a,b,radius,tick)=>{
   const hit=native?native.trace(a,b,radius,tick):physics.toolOcclusion(a,b,radius,null,{witness:true})
   if(!hit||hit.id!==id||!hit.contactPoint||native&&(!hit.trunk||!treeContactReach(origin,hit.contactPoint)))return hit
   return {...hit,blocking:false}
  }
  // A real strike aims slightly beyond the physical surface, not at a
  // tangent. The separate frozen surface target still certifies the hit.
  const strikeTarget=native?{x:target.x-.018*normal.x,y:target.y,z:target.z-.018*normal.z}:target
  const action=beginAimedToolAction(axePose,{origin,target:strikeTarget,yaw,normal,maxError:native?.020:.035,startTick:data.tick,durationTicks:108,
   fixedStep,contactWindow:[.40,.75],contactFraction:.75,radius:.02,query,
   validate(live){
    if(!live.grounded||Math.abs(live.vy)>=.01||distance(live,origin)>=.015||!supportedNow())return false
    return pending?.committed||pages.revision===revision&&world.changed===changed&&resident()
   }})
  check(action.accepted,'Ajuste a distância e a posição para o golpe')
  return {action,revision,tool:'axe',kind:'tree',id,target,world,commit,committed:false,resident}
 }
 function prepareTree(game,tree,commit){
  const native=veredasWoodContact(game.world)
  if(!native)return prepareTreeAim(game,tree,commit)
  const a=native.aim(tree),p=game.world.player
  if(!a)throw Error('Tronco não está disponível')
  const yaw=Math.atan2(-a.normal.x,a.normal.z),origin={x:p.x,y:p.y,z:p.z}
  const phases=[.46,.52,.58,.64,.70],probes=phases.map(phase=>{const b=nominalAxe.toolPose(phase,origin,yaw),q=b.base.lerp(b.tip,.75);return {x:q.x,y:q.y,z:q.z}})
  let firstError=null,planned=false
  const current=native.aims(tree,probes),start=game.world.data.tick
  function* candidates(){
   yield* current
   yield* native.futureAims(tree,probes.map((point,i)=>({point,tick:start+Math.round(phases[i]*108)})),current)
  }
  for(const aim of candidates()){
   let trial
   try{
    trial=prepareTreeAim(game,tree,()=>false,aim);planned=true
    const start=trial.world.data.tick
    for(let i=1;i<=108&&trial.action.active;i++){
     const {receipt}=trial.action.advance(start+i,trial.world.player)
     if(!receipt)continue
     if(receipt.event.id===trial.id&&treeContactReach(trial.world.player,receipt.event.contactPoint)){
      const selected=prepareTreeAim(game,tree,commit,aim)
      return {...selected,prediction:receipt}
     }
     break
    }
   }catch(error){firstError??=error}finally{trial?.action.cancel()}
  }
  throw planned?Error('Aproxime-se ou dê um passo ao lado do tronco.'):firstError??Error('Tronco não está disponível')
 }
 function startTree(game,tree,commit){
  if(pending)return false
  pending=prepareTree(game,tree,commit)
  const {tool,revision,id,target,world}=pending
  record={tool,startTick:world.data.tick,revision,target,id,contact:null,committed:false}
  return true
 }
 function start(game,shown,current,reselect,commit){
  if(pending)return false
  pending=prepare(game,shown,current,reselect,commit)
  const {tool,revision,target,world}=pending
  record={tool,startTick:world.data.tick,revision,target,selectedPoint:pending.selectedPoint,supportRemoval:pending.supportRemoval,bracedEscape:pending.bracedEscape,cell:current.cells[0].home,contact:null,committed:false}
  return true
 }
 // Read-only predictive probe for authoring/test diagnostics. It consumes a
 // disposable action clock against current native geometry, never a world
 // tick or material receipt. The real click starts a separate live action.
 function preview(game,shown,current){
  if(pending)return {ok:false,reason:'Ação em andamento'}
  let prepared
  try{
   prepared=prepare(game,shown,current,()=>null,()=>false)
   const {action,world,target}=prepared,start=world.data.tick
   for(let i=1;i<=108&&action.active;i++){
    const {receipt}=action.advance(start+i,world.player)
    if(receipt)return {ok:distance(receipt.event.contactPoint,target)<=.045,reason:'native-surface',supportRemoval:!!prepared.supportRemoval,bracedEscape:!!prepared.bracedEscape}
   }
   return {ok:false,reason:'Sem contato físico autorizado'}
  }catch(error){return {ok:false,reason:error.message}}finally{prepared?.action.cancel()}
 }
 function previewTree(game,id){
  const tree=game.world.entities().find(q=>q.id===id&&q.kind==='tree')
  if(!tree)return null
  const at={x:tree.x,z:tree.z}
  if(pending)return {...at,ok:false,reason:'Ação em andamento'}
  let prepared
  try{
   prepared=prepareTree(game,tree,()=>false)
   if(prepared.prediction)return {...at,ok:true,reason:'native-surface'}
   const {action,world,target}=prepared,start=world.data.tick
   for(let i=1;i<=108&&action.active;i++){
    const {receipt}=action.advance(start+i,world.player)
    if(receipt)return {...at,ok:receipt.event.id===id&&distance(receipt.event.contactPoint,target)<=.045,reason:'native-surface'}
   }
   return {...at,ok:false,reason:'Sem contato físico autorizado'}
  }catch(error){return {...at,ok:false,reason:error.message}}finally{prepared?.action.cancel()}
 }
 function advance(tool,blocked=false){
  const p=pending;if(!p)return null
  // The hit already committed and published its physical impact. Do not
  // demand the removed footing through the recovery frames; the actual KCC
  // now owns the fall or new support. Do not label a paid strike cancelled.
  if(p.kind==='terrain'&&p.committed&&!p.world.player.grounded){
   p.action.cancel();record={...record,finishTick:p.world.data.tick,finishReason:'complete',recoveryReason:'support-lost'};pending=null
   return 'complete'
  }
  if(blocked||tool!==p.tool){cancel();return null}
  const result=p.action.advance(p.world.data.tick,p.world.player)
  if(result.receipt&&!p.committed){
   const {event,trajectory,tick}=result.receipt
   if(p.kind==='tree'&&event.id===p.id&&p.resident()&&(veredasWoodContact(p.world)?treeContactReach(p.world.player,event.contactPoint):distance(event.contactPoint,p.target)<=.045)){
    const native=veredasWoodContact(p.world),physicalTarget=native?event.contactPoint:p.target
    certified={event,trajectory,tick,kind:'tree',id:p.id,tool:p.tool,revision:p.revision,selection:undefined,target:physicalTarget}
    committing=true
    try{p.committed=p.commit(p.id)!==false;record={...record,contact:{tick,phase:p.action.frame().phase,event,trajectory,...(native?{target:physicalTarget}:{})},committed:p.committed,afterRevision:p.world.pages.revision};publishImpact(tick,event,'forest-bark')}
    catch(error){cancel();return error.message}finally{certified=null;committing=false}
   }else if(p.kind==='terrain'&&distance(event.contactPoint,p.target)<=.045){
    const live=p.reselect()
    if(live&&sameVoxelSelection(p.current,live)&&distance(xyz(live.point),p.selectedPoint)<.001&&
       (!(p.supportRemoval||p.bracedEscape)||selectedFace(p.world,live,event.contactPoint.x,event.contactPoint.z,p.bracedEscape))){
     certified={event,trajectory,tick,kind:'terrain',id:undefined,tool:p.tool,revision:p.revision,selection:live,target:p.target,guard:p.guard}
     committing=true
     try{p.committed=p.commit(p.shown,live)!==false;record={...record,contact:{tick,phase:p.action.frame().phase,event,trajectory},committed:p.committed,afterRevision:p.world.pages.revision};publishImpact(tick,event,live.cells[0].material)}catch(error){cancel();return error.message}finally{certified=null;committing=false}
    }
   }
  }
  if(!p.action.active){
   const reason=result.reason
   record={...record,finishTick:p.world.data.tick,finishReason:reason,
    ...(p.kind==='terrain'&&p.committed?{recoveryReason:reason==='complete'?'full-duration':reason}:{})}
   pending=null
   return reason==='complete'&&!p.committed?'Sem contato físico autorizado':
    reason==='stale'?(p.committed?'Golpe aplicado: recuperação interrompida':'Ação cancelada: posição ou terreno mudou'):reason
  }
  return null
 }
 return Object.freeze({supports:supported,start,startTree,advance,cancel,authorizeTool,preview,previewTree,
   get record(){return record&&structuredClone(record)},get impact(){return impact},get frame(){return pending?.action.frame()??null},get active(){return !!pending},get committing(){return committing}})
}

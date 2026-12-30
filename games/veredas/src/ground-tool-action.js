import { fixedStep } from '@travessia/engine'
import { beginAimedToolAction,defineToolAction } from '@travessia/engine/tool-actions'
import { sameVoxelSelection } from '@travessia/engine/voxel-world'
import { check } from './world.js'
import poses from './ground-tool-poses.js'
import axePose from './axe-work-pose.js'
import { treeWorkTarget } from './tool-contact.js'
import {veredasWoodContact} from './tree-wood-contact.js'

const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
const xyz=([x,y,z])=>({x,y,z})
const treeContactReach=(origin,point)=>{const d=Math.hypot(point.x-origin.x,point.z-origin.z);return Number.isFinite(d)&&d>=.28&&d<=.62}
const nominalAxe=defineToolAction(axePose)
const supported=(tool,selection)=>Object.hasOwn(poses,tool)&&(!selection||
 selection.operation==='dig'&&selection.brush==='cell'&&selection.normal[1]>=.65)

// Native work pose pilot. No second material receiver; the existing
// atomic sculpt operation remains the only authority for ledger mutation.
export function groundToolAuthority(){
 let pending=null,certified=null,committing=false,record=null,impact=null
 const publishImpact=(tick,event,material)=>{
  const p=pending;if(!p?.committed)return
  impact=Object.freeze({id:'work-'+record.startTick+'-'+tick,tick,tool:p.tool,material,
    point:Object.freeze({...event.contactPoint}),direction:Object.freeze({...event.direction})})
 }
 const cancel=()=>{if(pending){pending.action.cancel();record={...record,finishTick:pending.world.data.tick,finishReason:'cancelled'}}pending=null;certified=null}
 function authorizeTool(intent,{trace}){
  const c=certified
  if(!c||intent.tool!==c.tool||intent.kind!==c.kind||intent.id!==c.id||intent.tick!==c.tick||
     intent.revision!==c.revision||intent.selection!==c.selection||distance(intent.target,c.target)>.001)return null
  const contact=trace(c.trajectory)
  if(!contact||contact.id!==c.event.id||distance(contact.point,c.event.contactPoint)>.001)return null
  return {intent,trajectory:c.trajectory,contact}
 }
 // A certified paid contact carries the original physical target, never
 // a fresh moving-trunk aim. The live trajectory is rechecked in trace().
 authorizeTool.treeTarget=(id,tick,revision)=>{const c=certified;return c?.kind==='tree'&&c.id===id&&c.tick===tick&&c.revision===revision?c.target:null}
 function prepare(game,shown,current,reselect,commit){
  const {world}=game,{player:p,data,pages,physics}=world
  check(shown?.allowed&&sameVoxelSelection(shown,current)&&shown.operation==='dig'&&shown.brush==='cell'&&supported(shown.tool,shown),'Escolha uma célula')
  check(distance(xyz(shown.point),xyz(current.point))<=.018,'Mira mudou. Confirme novamente.')
  check(p.grounded&&Math.abs(p.vy)<.01&&p.moving<.08,'Pare e apoie os pés')
  const target=xyz(current.point),normal=xyz(current.normal),origin={x:p.x,y:p.y,z:p.z},yaw=Math.atan2(target.x-p.x,p.z-target.z)
  check(normal.y>=.65,'Selecione a face superior do terreno')
  const revision=pages.revision,tool=shown.tool
  // Two planted heels and toes from the native rig's rest support. Verify
  // actual native surfaces outside the entire volume selected for removal.
  const c=Math.cos(yaw),s=Math.sin(yaw),supports=[[-.11,-.116],[-.11,.116],[.11,-.116],[.11,.116]].map(([x,z])=>({x:p.x+x*c-z*s,z:p.z+x*s+z*c}))
  const supportedNow=(height=origin.y,tolerance=.025)=>supports.every(q=>{
   const h=world.surface(q.x,q.z)
   return h&&Math.abs(h.y-height)<=tolerance&&!current.cells.some(cell=>
    Math.abs(q.x-cell.position[0])<=current.size/2+.025&&Math.abs(q.z-cell.position[2])<=current.size/2+.025)
  })
  check(supportedNow(),'Apoio instável. Mude de posição.')
  const query=(a,b,radius)=>{
   const terrain=physics.sweepTerrainContact(a,b,radius),other=physics.toolOcclusion(a,b,radius)
   if(other?.id!=null&&(!terrain||other.fraction<=terrain.fraction+1e-7))return other
   if(!terrain||other&&other.fraction<terrain.fraction-1e-5)return other
   return {id:terrain.body.id,fraction:terrain.fraction,blocking:false,contactPoint:terrain.contactPoint}
  }
  const action=beginAimedToolAction(poses[tool],{origin,target,yaw,normal,startTick:data.tick,durationTicks:108,
   fixedStep,contactWindow:[.40,.75],contactFraction:0,radius:.02,query,
   validate(live){
    if(!live.grounded||Math.abs(live.vy)>=.01||Math.hypot(live.x-origin.x,live.z-origin.z)>=.015)return false
    // A committed terrain edit can settle the real KCC vertically as the
    // shared mesh is replaced. No further contact is queried after the
    // first receipt; recovery follows the new support, not the old Y.
    if(pending?.committed)return supportedNow(live.y,.04)
    return distance(live,origin)<.015&&pages.revision===revision&&supportedNow()
   }})
  check(action.accepted,'Aproxime-se da superfície com a ferramenta')
  return {action,revision,tool,kind:'terrain',id:undefined,target,current,shown,reselect,commit,world,committed:false}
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
  const probes=[.46,.52,.58,.64,.70].map(phase=>{const b=nominalAxe.toolPose(phase,origin,yaw),q=b.base.lerp(b.tip,.75);return {x:q.x,y:q.y,z:q.z}})
  let firstError=null,planned=false
  for(const aim of native.aims(tree,probes)){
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
  record={tool,startTick:world.data.tick,revision,target,cell:current.cells[0].home,contact:null,committed:false}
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
    if(receipt)return {ok:distance(receipt.event.contactPoint,target)<=.045,reason:'native-surface'}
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
    if(live&&sameVoxelSelection(p.current,live)&&distance(xyz(live.point),p.target)<.001){
     certified={event,trajectory,tick,kind:'terrain',id:undefined,tool:p.tool,revision:p.revision,selection:live,target:p.target}
     committing=true
     try{p.committed=p.commit(p.shown,live)!==false;record={...record,contact:{tick,phase:p.action.frame().phase,event,trajectory},committed:p.committed,afterRevision:p.world.pages.revision};publishImpact(tick,event,live.cells[0].material)}catch(error){cancel();return error.message}finally{certified=null;committing=false}
    }
   }
  }
  if(!p.action.active){record={...record,finishTick:p.world.data.tick,finishReason:result.reason};pending=null;return result.reason==='complete'&&!p.committed?'Sem contato físico autorizado':result.reason==='stale'?'Ação cancelada: posição ou terreno mudou':result.reason}
  return null
 }
 return Object.freeze({supports:supported,start,startTree,advance,cancel,authorizeTool,preview,previewTree,
   get record(){return record&&structuredClone(record)},get impact(){return impact},get frame(){return pending?.action.frame()??null},get active(){return !!pending},get committing(){return committing}})
}

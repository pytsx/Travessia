import {fixedStep} from '@travessia/engine'
import {beginAimedToolAction,defineToolAction} from '@travessia/engine/tool-actions'
import {cylinderToolQuery} from '@travessia/engine/tool-sweep'
import {gameSpec} from '../game.js'
import {check} from './world.js'
import authored from './pickup-pose.js'

const durationTicks=60,recoveryTicks=24
// Spend about a third of the motion descending; compress the long kneel-work loop.
// Only the clock changes: authored rig, palm geometry, and native sweep remain shared.
const rephase=t=>t<=.152?.025+(t-.025)*(.30-.025)/(.152-.025):
 t<=.785?.30+(t-.152)*(.60-.30)/(.785-.152):.60+(t-.785)*(.975-.60)/(.975-.785)
const pickupPose={...authored,frames:authored.frames.map(f=>({...f,phase:rephase(f.phase)}))}
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
const xyz=p=>({x:p.x,y:p.y,z:p.z})
const same=(a,b)=>a?.id===b.id&&a.kind===b.kind&&a.x===b.x&&a.y===b.y&&a.z===b.z&&a.yaw===b.yaw
// Small logical contact volumes on the central visible member of each
// resource bundle. They are NOT movement colliders or exact render meshes.
function aim(q){
 let {x,y,z}=q,r,min,max,goal,reach
 if(q.kind==='twig'){r=.027;min=y+.083;max=y+.132;goal=y+.19;reach=.32}
 else if(q.kind==='stone'){x+=.07*Math.sin(q.yaw);z+=.07*Math.cos(q.yaw);r=.08;min=y+.06;max=y+.19;goal=y+.21;reach=.39}
 else if(q.kind==='seed'){r=.017;min=y+.13;max=y+.30;goal=y+.20;reach=.37}
 else return null
 return {target:{x,y:goal,z},volume:{id:q.id,x,z,min,max,r},reach}
}
const planted=p=>p.grounded&&Math.abs(p.vy)<.01&&p.moving<.08
const close=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)<.018
// Same authored pose/marker and native fixed-clock sweep as physical tools.
// The host alone supplies normal KCC movement and the existing transaction.
export function pickupAuthority(){
 let pending=null,certified=null,committing=false,record=null
 const resident=p=>p.world.entities().find(q=>same(q,p.item))
 function stop(reason){
  if(!pending)return
  pending.action?.cancel()
  record={...record,finishTick:pending.world.data.tick,finishReason:reason};pending=null;certified=null
 }
 const cancel=()=>stop('cancelled')
 function start(game,item,tool,commit){
  if(pending)return false
  const {world}=game,{player,data,physics}=world,q=world.entities().find(q=>same(q,item)),a=q&&aim(q)
  check(a&&typeof tool==='string'&&distance(player,q)<=gameSpec.rules.reach&&Math.abs(q.y-player.y)<2.4,'Fora de alcance')
  check(player.grounded&&Math.abs(player.vy)<.01,'Apoie os pés')
  check(physics.clearSegment({...player,y:player.y+1},{...q,y:q.y+.24},q.id),'Caminho obstruído')
  pending={world,item:{...q},tool,commit,...a,last:data.tick,previous:null,stuck:0,committed:false,action:null}
  record={id:q.id,kind:q.kind,tool,requestedTick:data.tick,startTick:null,contact:null,committed:false,finishReason:null}
  return true
 }
 function movement(){
  const p=pending
  if(!p||p.action)return null
  const at=p.world.player,goal=p.stance??p.target,dx=goal.x-at.x,dz=goal.z-at.z,d=Math.hypot(dx,dz),reach=p.stance?0:p.reach
  if(!resident(p))return {dx:0,dz:0}
  if(Math.abs(d-reach)<=.006)return {dx:0,dz:0}
  const n=Math.sign(d-reach)*Math.min(2.4*fixedStep,Math.abs(d-reach))
  return d>1e-7?{dx:dx*n/d,dz:dz*n/d}:{dx:Math.sin(p.item.yaw)*n,dz:Math.cos(p.item.yaw)*n}
 }
 function authorize(q,tool,world){
  const c=certified
  if(!c||c.world!==world||c.tick!==world.data.tick||c.tool!==tool||!same(q,c.item))return false
  // Spend before mutation, including a synchronous save failure.
  certified=null
  return true
 }
 function nextStance(p){
  const live=p.world.player
  if(p.stanceAngle==null)p.stanceAngle=Math.atan2(live.z-p.target.z,live.x-p.target.x)
  // Try neighboring sides of the same bundle (bounded real KCC movement).
  // The actor never receives a new position or fake support.
  const offsets=[Math.PI/6,-Math.PI/6,Math.PI/3,-Math.PI/3]
  while((p.stanceIndex??0)<offsets.length){
   const i=p.stanceIndex??0;p.stanceIndex=i+1
   const a=p.stanceAngle+offsets[i]
   p.stance={x:p.target.x+p.reach*Math.cos(a),z:p.target.z+p.reach*Math.sin(a)}
   p.previous=null;p.stuck=0
   return true
  }
  return false
 }
 function beginPose(p){
  const {world,volume}=p,live=world.player,origin=xyz(live)
  let target=p.target
  const yaw=Math.atan2(target.x-live.x,live.z-target.z)
  const revision=world.pages.revision
  const query=cylinderToolQuery([volume],(a,b,r)=>world.physics.toolOcclusion(a,b,r),{recoverRim:false})
  // Fixed authentic crouch/kneel pose; actual palm trajectory is clipped
  // to the contact window and queries the live native world.
  const make=goal=>beginAimedToolAction(pickupPose,{origin,target:goal,yaw,startTick:world.data.tick,durationTicks,
   fixedStep,contactWindow:[.12,.8],radius:.055,contactFraction:0,maxError:.035,query,originAt:live=>live,
   validate(live){return planted(live)&&close(live,origin)&&
     (p.committed||world.pages.revision===revision&&!!resident(p))}})
  let action=null,targetMode='nominal'
  {
   // On a slope, a target just above the bundle may exceed the authored
   // joint limits even though the hand can touch the same solid resource.
   // Sample only interior points of its EXISTING contact volume. Neither
   // reach, palm radius, joint correction nor resource geometry is widened.
   const height=volume.max-volume.min
   for(const y of [target.y,volume.max-Math.min(.02,height/4),volume.min+height/2,volume.min+height/4]){
    const goal={x:target.x,y,z:target.z},trial=make(goal)
    if(!trial.accepted)continue
    let witnessed=false
    try{
     for(let i=1;i<=durationTicks&&trial.active;i++){
      const {receipt}=trial.advance(world.data.tick+i,live)
      if(receipt){witnessed=receipt.event.id===p.item.id;break}
     }
    }finally{trial.cancel()}
    if(!witnessed)continue
    action=make(goal)
    if(action.accepted){targetMode=y===target.y?'nominal':'volume';target=goal;break}
   }
  }
  if(!action?.accepted)return false
  p.action=action;p.origin=origin;p.revision=revision
  record={...record,startTick:world.data.tick,origin,target,targetMode,reach:distance(origin,target),stanceAttempts:p.stanceIndex??0}
  return true
 }
 function advance(tool,blocked=false){
  const p=pending;if(!p)return null
  if(blocked||tool!==p.tool){cancel();return null}
  const {world}=p,live=world.player,tick=world.data.tick
  if(tick===p.last)return null
  if(tick!==p.last+1){stop('stale');return 'Coleta interrompida'}
  p.last=tick
  if(!p.action){
   if(!resident(p)){stop('stale');return 'Recurso indisponível'}
   const d=distance(live,p.stance??p.target)
   const error=Math.abs(d-(p.stance?0:p.reach)),prev=p.previous
   p.previous=error
   if(error>.007){
    p.stuck=prev!==null&&prev-error<.002?p.stuck+1:0
    if(tick-record.requestedTick>180){stop('blocked');return 'Caminho obstruído. Aproxime-se do recurso.'}
    if(p.stuck>=18&&(!p.stance||!nextStance(p))){stop('blocked');return 'Caminho obstruído. Aproxime-se do recurso.'}
    return null
   }
   // Wait for the legitimate KCC settle; never change the actor's feet.
   if(!planted(live)){
    if(tick-record.requestedTick>180){stop('unsupported');return 'Apoio instável'}
    return null
   }
   if(!beginPose(p)){
    if(tick-record.requestedTick<=180&&nextStance(p))return null
    stop('unreachable');return 'Ajuste a posição para recolher'
   }
   return null
  }
  if(p.recovery){
   if(!planted(live)||!close(live,p.origin)){stop('stale');return 'Coleta interrompida'}
   if(tick-record.contact.tick>=recoveryTicks){stop('complete');return 'complete'}
   return null
  }
  const result=p.action.advance(tick,live)
  if(result.receipt&&!p.committed&&result.receipt.event.id===p.item.id&&resident(p)){
   const {event}=result.receipt
   certified={world,item:p.item,tool:p.tool,tick}
   committing=true
   try{
    p.committed=p.commit(p.item.id)!==false
    record={...record,contact:{tick,phase:p.action.frame().phase,event},committed:p.committed}
    if(p.committed){
     const {pose,phase,yaw}=p.action.frame()
     const rise=authored.frames.filter(f=>f.phase>=.816)
     // Continue from exact solved contact, then lift using the authored standing
     // return. Never replay the rest of the kneeling work after payment.
     const end=phase+(1-phase)*.94
     const frames=[pose.sampleLocal(phase),...rise.map((f,i)=>({...f,phase:phase+(end-phase)*(.28+.72*i/(rise.length-1))}))]
     p.recovery={pose:defineToolAction({...authored,frames}),yaw,phase}
    }
   }catch(error){stop('commit-failed');return error.message}
   finally{certified=null;committing=false}
  }
  if(!p.action.active){
   const reason=result.reason,committed=p.committed
   stop(reason)
   return reason==='complete'?(committed?'complete':'Sem contato físico autorizado'):'Coleta interrompida'
  }
  return null
 }
 return Object.freeze({start,movement,advance,cancel,authorize,get active(){return !!pending},get committing(){return committing},
  get frame(){
  const p=pending
  if(p?.recovery){
   const r=p.recovery,elapsed=p.world.data.tick-record.contact.tick
   return {pose:r.pose,yaw:r.yaw,phase:r.phase+(1-r.phase)*elapsed/recoveryTicks,pickup:true,kind:p.item.kind,committed:true,grip:Math.min(1,elapsed/4),id:p.item.id}
  }
  return pending?.action?{...pending.action.frame(),pickup:true,kind:pending.item.kind,committed:pending.committed,grip:pending.committed?Math.min(1,(pending.action.frame().phase-record.contact.phase)*18):0,id:pending.item.id}:null},
  get record(){return record&&structuredClone(record)}})
}

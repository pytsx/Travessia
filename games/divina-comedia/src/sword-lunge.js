import { defineToolAction, beginActionAdvance, beginToolActionTrack, toolActionPhase } from '@travessia/engine/tool-actions'
import { cylinderToolQuery } from '@travessia/engine/tool-sweep'
import authored from './sword-lunge-pose.js'
import diagonal from './sword-diagonal-pose.js'
import {ground} from './mundo.js'

// Host-authored physical action. The engine owns the generic track, native
// query and bounded advance; Divina owns damage, attack window and balance.
export const swordLunge=Object.freeze({distance:.846,duration:.39*9/24,radius:.04})
export const swordPoses=Object.freeze({low:defineToolAction(authored),diagonal:defineToolAction(diagonal)})
export const swordPoseFor=variant=>swordPoses[variant]??swordPoses.diagonal
// Existing accepted blade counter is persisted and independent of combo damage.
// New isolated strikes also alternate; there is no separate random/balance state.
export const swordVariant=accepted=>accepted%2===1?'diagonal':'low'
export const swordPose=swordPoses.diagonal
export const swordFrame=(player,time,duration,yaw=player.swordAction?.yaw)=>{
 const action=player.swordAction
 if(!action)return null
 const phase=toolActionPhase(time,action.start,duration)
 return {phase,yaw,variant:action.variant,weight:swordPoseFor(action.variant).weight(phase)}
}
export const bladeOrigin=(field,p)=>({x:p.x,y:ground(field,p.x,p.z)+(p.y||0)+(p.support||0)+(p.deck||0),z:p.z})
function hurtbox(g,m){
 const min=bladeOrigin(g.field,m).y
 return {id:m.id,x:m.x,z:m.z,min,max:min+(m.boss?4.06:m.beast?1.15:2.2),r:m.r}
}
export function beginSwordLunge(g,duration,window,yaw,variant){
 const pose=swordPoseFor(variant)
 if(Math.abs(window[0]-duration*pose.window[0])>1e-10||Math.abs(window[1]-duration*pose.window[1])>1e-10)
   throw Error('Sword visual/contact marker mismatch')
 const start=g.time
 const advance=beginActionAdvance(swordLunge,start,yaw)
 const track=beginToolActionTrack(pose,{window,radius:swordLunge.radius},start,bladeOrigin(g.field,g.p),yaw)
 return {
   start,yaw,
   cancel(){advance.cancel();track.cancel()},
   rebase(offset){track.translate(offset)},
   request(now){
     const move=advance.request(now),amount=Math.hypot(move.dx,move.dz)
     if(!amount)return move
     const origin=bladeOrigin(g.field,g.p);origin.y+=.65
     const end={...origin,x:origin.x+move.dx,z:origin.z+move.dz}
     // Actors are logical native hurtbox cylinders, not duplicated static
     // world colliders. Prevent only the extra action advance from entering
     // an occupied body. The KCC still resolves the entire movement once.
     const targets=g.alive.filter(m=>Math.hypot(m.x-g.p.x,m.z-g.p.z)<3).map(m=>hurtbox(g,m))
     const hit=cylinderToolQuery(targets)(origin,end,g.p.r)
     if(hit){
       const fraction=Math.max(0,hit.fraction-.018/amount)
       move.dx*=fraction;move.dz*=fraction
     }
     return move
   },
   sample(now,contact){
     const phase=toolActionPhase(now,start,duration)
     // Only nearby actual eligible actors. The former authored envelope
     // remains documentation/marker metadata, never a second hit path.
     const targets=g.alive.filter(m=>{
       // Horizontal obstacle footprints are only locomotion hints. Native
       // finite-height line and thick blade queries are the contact authority.
       if(Math.hypot(m.x-g.p.x,m.z-g.p.z)>=4)return false
       const from=bladeOrigin(g.field,g.p),to=bladeOrigin(g.field,m)
       from.y+=1.35;to.y+=m.beast?.65:1
       return g.character.clearSegment(from,to)
     })
     const entries=targets.map(m=>hurtbox(g,m)),byId=new Map(targets.map(m=>[m.id,m]))
     const crate=g.crate?.strength&&Math.hypot(g.crate.x-g.p.x,g.crate.z-g.p.z)<4?g.crate:null
     if(crate){const origin=bladeOrigin(g.field,crate);entries.push({id:'crate',x:crate.x,z:crate.z,min:origin.y,max:origin.y+(crate.h||1.2),r:crate.r});byId.set('crate',crate)}
     const query=cylinderToolQuery(entries,(a,b,r)=>g.character.toolOcclusion(a,b,r,crate),{recoverRim:true})
     const result=track.advance(now,phase,bladeOrigin(g.field,g.p),g.p.swordFrame?.yaw??yaw,query)
     for(const event of result.contacts){const target=byId.get(event.id);if(target)contact(target,event.at,event.id==='crate',event)}
     return result.active
   }
 }
}

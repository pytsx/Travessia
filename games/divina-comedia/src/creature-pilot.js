import {bodyContact,postureController,periodicEffects} from '@travessia/engine'
import {ground,dist,angle,turn} from './mundo.js'
// One disposable Selva free-play variant, never enabled by default. All
// numeric combat values are pilot values, not final balancing decisions.
export const creaturePilotProfile={range:3,halfAngle:1.68,memory:2,patrolSeconds:14,seatSeconds:8,alertSeconds:.24,attackSeconds:.62,attackMarker:.31,recoverySeconds:.75,bodyHeight:.92,patrolSpeed:.72,mouth:{forward:.64,height:.55,radius:.27},poison:{interval:.8,duration:3.2,amount:2}}
const base=(game,a)=>ground(game.field,a.x,a.z)+(a.y||0)+(a.support||0)+(a.deck||0)
export function attachCreaturePilot(game,a,provider,initial='patrol') {
  if(!provider||typeof provider.create!=='function')throw new TypeError('Creature motion provider required')
  a.creatureProvider=provider;a.creatureVisualKey='creature-pilot';a.posture=postureController(creaturePilotProfile,{initial,now:game.time});a.postureDistance=0;a.postureFrame=a.posture.snapshot();return a
}
export function mouthContact(game,a,p,{anticipation=false}={}) {
 const m=creaturePilotProfile.mouth,worldY=base(game,a)+m.height,playerY=base(game,p)
 const mouth={x:a.x+Math.sin(a.yaw)*m.forward,z:a.z-Math.cos(a.yaw)*m.forward,r:m.radius+(anticipation?.22:0)}
 return bodyContact(mouth,p,{baseA:worldY-mouth.r,baseB:playerY,heightA:mouth.r*2,heightB:1.8})&&game.canSee(a,p)
}
export function creatureIntent(game,a,p,dt,interrupted=false) {
 const profile=creaturePilotProfile,contact=bodyContact(a,p,{baseA:base(game,a),baseB:base(game,p),heightA:profile.bodyHeight,heightB:1.8})
 const frame=a.posture.update(game.time,a,p,{clear:game.canSee,contact,alert:a.alerted===true,interrupted,canAttack:a.wait<=0&&mouthContact(game,a,p,{anticipation:true})})
 a.alerted=false;if(a.postureFrame.state!==frame.state)a.postureDistance=0;a.postureFrame=frame;a.awake=!['seated','patrol'].includes(frame.state)
 if(interrupted)return
 const dir=angle(a,frame.target)
 if(frame.state==='patrol') {
   const goal={x:a.baseX+Math.sin(game.time*.56+a.id)*2.1,z:a.baseZ+Math.cos(game.time*.41+a.id)*1.8}
   a.yaw+=turn(a.yaw,angle(a,goal))*Math.min(1,dt*3)
   if(dist(a,goal)>.45)game.walk(a,goal,profile.patrolSpeed,dt)
 }else if(frame.state==='alert'||frame.state==='chase'){
   a.yaw+=turn(a.yaw,dir)*Math.min(1,dt*7)
   if(frame.state==='chase'&&dist(a,frame.target)>a.r+p.r)game.walk(a,frame.target,a.speed,dt)
 }else if(frame.state==='attack'){
   a.yaw+=turn(a.yaw,angle(a,p))*Math.min(1,dt*4)
 }
 if(frame.marker&&mouthContact(game,a,p)){
   let acceptedDamage=false
   game.hurt(a,a.damage,false,a,{onAcceptedDamage:()=>{acceptedDamage=true}})
   if(game.mode==='play'&&p.hp>0&&acceptedDamage)game.creaturePoison.start('poison',p,a,game.time,{acceptedDamage})
 }
}
export function createCreaturePoison(game) {
 return periodicEffects({poison:creaturePilotProfile.poison},{isAlive:p=>p.hp>0&&game.mode==='play',apply:e=>game.periodicPlayerDamage(e.amount,e.source)})
}

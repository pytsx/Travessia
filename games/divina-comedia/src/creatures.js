import {bodyContact,postureController,periodicEffects} from '@travessia/engine'
import {ground,dist,angle,turn} from './mundo.js'
// The original encounter IDs and combat stats are kept. The three common
// beasts share one authored posture/action contract; the guardian remains
// governed by its original multi-stage duel.
export const creatureAbility=Object.freeze({riseSeconds:.68,castSeconds:.80,castMarker:.44,returnSeconds:.67,cooldown:12,firstDelay:3.5,minRange:1.95,maxRange:3,damageMultiplier:.83,emissionHeight:1.07,emissionForward:.66,emissionLateral:-.66})
export const creatureProfile={ability:creatureAbility,range:3,halfAngle:1.68,memory:2,patrolSeconds:14,seatSeconds:8,alertSeconds:.24,attackSeconds:.62,attackMarker:.31,recoverySeconds:.75,bodyHeight:.92,patrolSpeed:.72,mouth:{forward:.64,height:.55,radius:.27},poison:{interval:.8,duration:3.2,amount:2}}
const base=(game,a)=>ground(game.field,a.x,a.z)+(a.y||0)+(a.support||0)+(a.deck||0)
export const commonCreatureKinds=Object.freeze(['onça','leão','loba'])
export const guardianCreatureKind='Fome da Loba'
export function attachCreature(game,a,initial='patrol') {
  if(commonCreatureKinds.includes(a.kind)){a.creatureVisualKey='humanoid-'+a.kind;a.posture=postureController(creatureProfile,{initial,now:game.time});a.postureDistance=0;a.postureFrame=a.posture.snapshot()}
  else if(a.kind===guardianCreatureKind){a.creatureVisualKey='humanoid-guardian';a.postureDistance=0}
  return a
}
export function mouthContact(game,a,p,{anticipation=false}={}) {
 const m=creatureProfile.mouth,worldY=base(game,a)+m.height,playerY=base(game,p)
 const mouth={x:a.x+Math.sin(a.yaw)*m.forward,z:a.z-Math.cos(a.yaw)*m.forward,r:m.radius+(anticipation?.22:0)}
 return bodyContact(mouth,p,{baseA:worldY-mouth.r,baseB:playerY,heightA:mouth.r*2,heightB:1.8})&&game.canSee(a,p)
}
export function creatureIntent(game,a,p,dt,interrupted=false) {
 const profile=creatureProfile,contact=bodyContact(a,p,{baseA:base(game,a),baseB:base(game,p),heightA:profile.bodyHeight,heightB:1.8})
 const wasAbility=['rise','cast','return'].includes(a.postureFrame.state),d=dist(a,p),scale=a.kind==='leão'?1.24:1
 // A physically displaced caster cannot keep the grounded pose or launch
 // from the intended hand. Cancel before release, never snap the actor back.
 const displaced=wasAbility&&a.abilityAnchor&&(dist(a,a.abilityAnchor)>.12*scale||Math.abs(turn(a.abilityAnchor.yaw,a.yaw))>.25)
 interrupted=interrupted||(wasAbility&&a.hurt>0)||!!displaced
 const canCast=a.wait<=0&&d>=creatureAbility.minRange&&d<=creatureAbility.maxRange&&Math.abs(turn(a.yaw,angle(a,p)))<=.22&&game.canSee(a,p)
 const frame=a.posture.update(game.time,a,p,{clear:game.canSee,contact,alert:a.alerted===true,interrupted,canAttack:a.wait<=0&&mouthContact(game,a,p,{anticipation:true}),canCast})
 if(frame.state==='rise'&&a.postureFrame.state!=='rise')a.abilityAnchor={x:a.x,z:a.z,yaw:a.yaw}
 if(!['rise','cast','return'].includes(frame.state))a.abilityAnchor=null
 a.alerted=false;if(a.postureFrame.state!==frame.state)a.postureDistance=0;a.postureFrame=frame;a.awake=!['seated','patrol'].includes(frame.state)
 a.wind=frame.state==='attack'?Math.max(0,profile.attackMarker-frame.elapsed):frame.state==='rise'?Math.max(0,creatureAbility.riseSeconds-frame.elapsed)+creatureAbility.castMarker:frame.state==='cast'?Math.max(0,creatureAbility.castMarker-frame.elapsed):0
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
 if(frame.marker?.kind==='cast'){
   // Existing enemy projectile, with a game-owned origin appropriate to the
   // upright creature. A missed/obstructed cast is consumed, never replayed.
   const aim=turn(a.yaw,angle(a,p))
   if(game.mode==='play'&&p.hp>0&&d<=creatureAbility.maxRange&&Math.abs(aim)<=.55&&game.canSee(a,p)){
     const forward=creatureAbility.emissionForward*scale,lateral=creatureAbility.emissionLateral*scale
     // Calibrated to the native authored release pose's leading left hand;
     // the simulation never reads current renderer state for hit geometry.
     const origin={x:a.x+Math.sin(a.yaw)*forward+Math.cos(a.yaw)*lateral,z:a.z-Math.cos(a.yaw)*forward+Math.sin(a.yaw)*lateral,y:base(game,a)+creatureAbility.emissionHeight*scale}
     if(!game.obstructed(origin,origin,.09)&&game.canSee(origin,p)){game.shoot(a,p,'enemy',a.damage*creatureAbility.damageMultiplier,0,origin);game.fx('cast',.42,.85,a)}
   }
 }else if(frame.marker&&mouthContact(game,a,p)){
   let acceptedDamage=false
   game.hurt(a,a.damage,false,a,{onAcceptedDamage:()=>{acceptedDamage=true}})
   if(game.mode==='play'&&p.hp>0&&acceptedDamage)game.creaturePoison.start('poison',p,a,game.time,{acceptedDamage})
 }
}
export function createCreaturePoison(game) {
 return periodicEffects({poison:creatureProfile.poison},{isAlive:p=>p.hp>0&&game.mode==='play',apply:e=>game.periodicPlayerDamage(e.amount,e.source)})
}

// Game host: engine topology uses only the existing river field and native
// Rapier support/clearance. No new collision world or quest/scene transition.
import {createRiverLoop} from '@travessia/engine/river-loop'
import {atmosphereVisibilityProfile} from '@travessia/engine/graphics'
import {chapterEdit} from './mundo.js'
// Native authored river fields only; imported chapter geometry is not assumed
// to contain a safe paired channel. Seven liquid regions and independently
// verified walkable frozen Cócito share the default authored channel topology.
const nativeRiver=game=>Number.isInteger(game.i)&&game.i>=0&&game.i<8&&!chapterEdit(game.i)&&game.field&&['river','radius','depth','height'].every(k=>typeof game.field[k]==='function')
export function riverMode(game,search=globalThis.location?.search){
 if(game.data?.openWorld)return 'legacy'
 if(!nativeRiver(game))return 'legacy'
 const params=new URLSearchParams(search)
 if(params.get('riverLoop')==='0')return 'legacy'
 if(params.get('riverLoop')==='1')return 'loop'
 if(params.get('riverContinuation')==='0')return 'legacy'
 if(params.get('riverContinuation')==='1')return 'visual'
 return 'loop'
}
export const riverLoopFog=atmosphereVisibilityProfile({distance:1.75,transmittance:.008,color:0x788892,horizon:1,
 layer:{near:.08,height:4.5,variation:.08,frequency:.45,far:3.1}})
export function gameRiverLoop(game){
 return riverMode(game)==='loop'&&!game.connection?createRiverLoop(game.field,{version:1,channelInset:.28,rearmDistance:1.15,arrivalInset:.16,mistDistance:5.5,minDepth:game.field.frozen ? .04 : .23},{surface:game.field.frozen?'frozen':'liquid'}):null
}
export function resolveGameRiverLoop(game,previous,dx){
 const loop=game.riverLoop,p=game.p
 if(!loop||game.connection)return null
 // Avoid shifting unresolved combat sweep/charge, airborne or knockback
 // authority across the map. Ordinary walking/running/holding input is valid.
 const event=loop.resolve(p,{previous,dx,eligible:!game.pendingStrike&&p.swing<=0&&p.dash<=0&&!p.push&&!p.charge&&!game.mount?.rider,validate:target=>{
  const hit=game.character.surfaces.sample(target,.65,.65)
  if(!hit||hit.normal.y<.7||Math.abs(hit.point.y-target.y)>.16)return null
  const y=hit.point.y,r=p.r
  if(game.character.toolOcclusion({x:target.x,y:y+r+.055,z:target.z},{x:target.x,y:y+1.8-r,z:target.z},Math.max(.1,r-.03)))return null
  if([...game.mobs,...game.friends].some(a=>a.hp>0&&Math.hypot(a.x-target.x,a.z-target.z)<r+(a.r??.4)+.1))return null
  return {offset:hit.point.y-target.y,normal:hit.normal}
 }})
 if(event){game.cameraSupport=event.normal;game.send('river-loop',event)}
 return event
}

import { environmentalHazards } from '@travessia/engine/environmental-hazards'
import { fixedStep } from '@travessia/engine'
import { gameSpec } from '../game.js'
import { createEnvironmentalImpact } from './environmental-impact.js'

const point=(x,y,z)=>({x,y,z})
const ground=(g,x,z)=>g.field.height(x,z)
function support(g,where){
  if(!g.character||g.connection)return null
  const y=ground(g,where.x,where.z)
  const from=point(where.x,y+30,where.z),to=point(where.x,y-2,where.z)
  // Actual same native terrain/scenery; roof or solid above ground means
  // this open-ground hazard may not establish a misleading ground telegraph.
  const hit=g.character.toolOcclusion(from,to,.01)
  if(!hit||!Number.isFinite(hit.fraction))return null
  const nativeY=from.y+(to.y-from.y)*hit.fraction-.01
  if(Math.abs(nativeY-y)>.12)return null
  return point(where.x,y,where.z)
}
function playerContacts(g,strike){
  const p=g.p
  if(g.mode!=='play'||!g.character||g.connection||p.hp<=0||p.deck||g.mount?.rider)return []
  const feet=g.eye(p)-(p.bodyPhysics?.eye??gameSpec.character.eye),dx=p.x-strike.point.x,dz=p.z-strike.point.z
  const distance=Math.max(0,Math.hypot(dx,dz)-p.r)
  if(distance>strike.radius||Math.abs(feet-strike.point.y)>2.2)return []
  const head=g.eye(p),above=point(p.x,head+30,p.z)
  const exposed=g.character.clearSegment(above,point(p.x,head,p.z))&&
    g.character.clearSegment(point(strike.point.x,strike.point.y+.2,strike.point.z),point(p.x,feet+.45,p.z))
  return [{id:'player',distance,exposed}]
}
function create(g){
  const profile=g.stormHazardProfile,recipe=profile.recipe
  const session='vendaval-'+g.seed
  const saved=g.level.stormHazard
  const checkpoint=saved?.session===session&&saved.seed===g.seed?saved:undefined
  const apply=createEnvironmentalImpact(g,{session,hazard:recipe.id,effect:recipe.effect,amount:profile.damage})
  const scheduler=environmentalHazards(recipe,{session,seed:g.seed,checkpoint,
    impactAt:p=>support(g,p),contacts:event=>playerContacts(g,event),apply})
  const pending=checkpoint?.pending
  const warning=pending?Object.freeze({phase:'warning',event:pending.serial,point:Object.freeze({...pending.point}),
    tick:pending.warnedAt,impactTick:pending.impactTick,radius:recipe.radius}):null
  // Reuse the authoritative weather field, sampled only for a scheduled
  // strike. A non-spatial visit keeps the existing scalar climate path.
  const localStorm=({x,z})=>g.climate.sampleAt(x,z).storm
  return {scheduler,owner:g.level,warning,impact:null,suspended:false,localStorm}
}
export function resetStormHazard(g){
  g.stormRuntime?.scheduler.dispose();g.stormRuntime=null;g.stormPresentation=null
}
export function saveStormHazard(g){
  if(g.stormRuntime&&g.stormRuntime.owner===g.level)g.level.stormHazard=g.stormRuntime.scheduler.checkpoint()
}
function publish(g,r){
  g.stormPresentation=Object.freeze({tick:r.scheduler.tick,warning:r.warning,impact:r.impact})
}
export function updateStormHazard(g,dt){
  if(g.stormHazardProfile?.target!=='player'){if(g.stormRuntime)resetStormHazard(g);return}
  if(g.stormRuntime&&g.stormRuntime.owner!==g.level)resetStormHazard(g)
  if(!g.stormRuntime){
    if(g.connection||g.mode!=='play'||!g.character)return
    g.stormRuntime=create(g)
  }
  const r=g.stormRuntime,s=r.scheduler
  if(g.connection){
    // The bridge owns a different coordinate frame/physics. Never rebase a
    // pending strike across it or count bridge time as local danger.
    if(!r.suspended){s.cancelPending();r.warning=null;r.impact=null;saveStormHazard(g)}
    r.suspended=true;g.stormPresentation=null;return
  }
  if(g.mode!=='play')return
  r.suspended=false
  if(Math.abs(dt-fixedStep)>1e-10)throw Error('Storm hazard requires the existing fixed simulation step')
  const intensity=g.climate.state.spatial&&typeof g.climate.sampleAt==='function'?r.localStorm:g.climate.state.storm
  const events=s.advance(s.tick+1,intensity)
  for(const event of events){
    if(event.phase==='warning')r.warning=event
    else {
      r.warning=null
      if(event.phase==='impact'){
        const distance=Math.hypot(g.p.x-event.point.x,g.p.z-event.point.z)
        r.impact=Object.freeze({...event,thunderDelay:Math.min(.2,distance/343)})
      }
    }
  }
  // Existing weather lighting and existing filtered thunder bus consume
  // the same local impact clock, not an independent renderer timer.
  if(r.impact){
    const age=(s.tick-r.impact.tick)*fixedStep,t=age-r.impact.thunderDelay
    if(age<.24)g.climate.state.flash=Math.max(g.climate.state.flash,Math.max(0,1-age/.24))
    if(t>=0&&t<2.4)g.climate.state.thunder=Math.max(g.climate.state.thunder,Math.min(1,(2.4-t)/2.3))
    if(age>=2.6)r.impact=null
  }
  publish(g,r)
}

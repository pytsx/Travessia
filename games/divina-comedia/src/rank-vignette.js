import {TimedSequence} from '@travessia/engine'
import {atmosphereVisibilityProfile} from '@travessia/engine/graphics'
import {gameSpec} from '../game.js'
export const rankFogProfile=atmosphereVisibilityProfile(gameSpec.visuals.atmosphereProfiles.rank)

// 0.85s is the actual held action preparation. Only presentation time slows.
export const rankRate=.25,rankChargeSeconds=.85,rankLead=0
export const rankDuration=rankLead+rankChargeSeconds/rankRate+.65
export const rankEntrySeconds=.65,rankExitSeconds=.55,rankLandLead=.18
const clamp=x=>Math.max(0,Math.min(1,x))
const smooth=x=>{x=clamp(x);return x*x*(3-2*x)}
export const createRankSequence=()=>new TimedSequence({duration:rankDuration,maxDelta:.24,capacity:8})
// The cinematic does not inherit the physics frame's 120ms truncation:
// slow renderers still present bounded gesture samples from real elapsed time.
export function createRankPresentationClock(){
  let previous=null
  return {reset(now=null){previous=now},sample(now){
    if(!Number.isFinite(now))return 0
    const dt=previous==null?0:Math.max(0,(now-previous)/1000)
    previous=now
    return dt
  }}
}
export function rankChange(data,gifts){
  if(!data||typeof data.id!=='string'||!Object.hasOwn(gifts,data.id)||!Number.isInteger(data.from)||!Number.isInteger(data.to)||data.from<1||data.to!==data.from+1||data.to>3)return null
  const gift=gifts[data.id]
  return Object.freeze({id:data.id,from:data.from,to:data.to,name:gift.name,color:gift.color,variant:typeof gift.alt==='string'&&gift.alt.length?'hold':'tap'})
}
/** The dark vignette contains preparation only. The actual release comes at
 * the exact presentation boundary, never during frozen simulation. */
export function rankFrame(clock){
  if(!clock)return null
  const t=clock.elapsed,remaining=clock.duration-t
  const sourceTime=Math.max(0,t-rankLead)*rankRate
  const charge=clock.value.variant==='hold'?clamp(sourceTime/rankChargeSeconds):0
  const lift=.62*smooth(t/.55)*smooth(remaining/.50)
  const entry=clamp(t/rankEntrySeconds),exit=clamp(1-remaining/rankExitSeconds)
  const landElapsed=Math.max(0,exit*rankExitSeconds-rankLandLead)
  const worldFade=Math.min(smooth(entry),smooth(1-exit))
  return Object.freeze({...clock.value,elapsed:t,sourceTime,progress:clock.progress,done:clock.done,
    lift,entry,exit,landElapsed,worldFade,gesture:charge,charge,released:false,power:0,fade:0,
    gesturing:charge>0,darkness:smooth(t/.42),cameraBlend:1})
}
export function rankPreviewActor(actor,frame){
  return {...actor,rankReleaseVisual:null,y:(actor.y||0)+frame.lift,grounded:frame.lift<=.001?actor.grounded:false,
    moving:0,dash:0,hurt:0,wind:0,shield:false,charge:frame.charge||0,aim:false,heavy:frame.variant==='hold',
    equipped:frame.id,equippedRank:frame.to,equippedSublevel:1,castSublevel:1,castKind:frame.id==='heal'?'holy':frame.id,castRank:frame.to,
    castAbility:frame.id,castVariant:frame.variant||'tap',cast:0,castDuration:0,
    swing:0,switchTime:0,stepRise:0,pitch:0}
}
/** One render-only continuation of the earned grant, without changing the
 * equipped slot, accepted gameplay cast, cooldown, or actor physics. */
export function rankReleaseActor(actor,time){
  const pose=actor.rankReleaseVisual
  if(!pose || actor.hp<=0 || time>=pose.at+pose.duration || time<pose.at)return actor
  const remaining=pose.duration-(time-pose.at)
  return {...actor,equipped:pose.id,equippedRank:pose.rank,equippedSublevel:1,castSublevel:1,castKind:pose.id==='heal'?'holy':pose.id,
    castRank:pose.rank,castAbility:pose.id,castVariant:pose.heavy?'hold':'tap',heavy:pose.heavy,
    charge:0,shield:false,cast:remaining,castDuration:pose.duration,swing:(remaining/pose.duration)*.38,swingDuration:.38,switchTime:0}
}

/** Reuse the native hit/stumble clip only for actors actually displaced by
 * the cinematic pulse. Do not mutate actual hurt, timers or locomotion. */
export function rankPulseActor(actor,phaseTime,displaced){
  if(!(displaced>1e-4)||phaseTime<0||phaseTime>=.44||actor.hp<=0)return actor
  const progress=clamp(phaseTime/.44)
  return {...actor,hurt:Math.max(.001,.33*(1-progress)),wind:0,swing:0,moving:0,dash:0}
}

/** A controller grip held through the cinematic cannot re-arm a cast on
 * resume. Both buttons must physically release once. */
export function createRankInputGate(){
  let blocked=false
  return {block(){blocked=true},sample(primary,secondary,movement=0){
    if(blocked&&!primary&&!secondary&&movement<.08)blocked=false
    return {blocked,primary:!blocked&&!!primary,secondary:!blocked&&!!secondary}
  }}
}

import {TimedSequence} from '@travessia/engine'

export const rankDuration=2.45
const clamp=x=>Math.max(0,Math.min(1,x))
const smooth=x=>{x=clamp(x);return x*x*(3-2*x)}
const SOURCE_CAST_SECONDS=.46,POSE_RATE=.65
export const createRankSequence=()=>new TimedSequence({duration:rankDuration,maxDelta:.12,capacity:8})
export function rankChange(data,gifts){
  if(!data||typeof data.id!=='string'||!Object.hasOwn(gifts,data.id)||!Number.isInteger(data.from)||!Number.isInteger(data.to)||data.from<1||data.to!==data.from+1||data.to>3)return null
  return Object.freeze({id:data.id,from:data.from,to:data.to,name:gifts[data.id].name,color:gifts[data.id].color})
}
/** Presentation seconds, independent of the 60 Hz simulation. Lift and land
 * use normal real-time intervals; only the original authored cast gesture
 * is sampled at .65 of its normal source playback speed. */
export function rankFrame(clock){
  if(!clock)return null
  const t=clock.elapsed,remaining=clock.duration-t,enter=smooth(t/.42),leave=smooth(remaining/.42)
  const lift=.62*smooth(t/.58)*smooth(remaining/.59)
  const gesture=clamp((t-.56)*POSE_RATE/SOURCE_CAST_SECONDS)
  return Object.freeze({...clock.value,elapsed:t,progress:clock.progress,done:clock.done,lift,gesture,
    gesturing:t>=.32&&t<1.88,darkness:Math.min(enter,leave),cameraBlend:Math.min(enter,leave)})
}
/** Copy only render data; the real actor body, HP, spell, cooldown and
 * velocity are never reassigned or advanced by the vignette. */
export function rankPreviewActor(actor,frame){
  const active=frame.gesturing,remaining=active?Math.max(.0001,1-frame.gesture):0
  return {...actor,y:(actor.y||0)+frame.lift,grounded:frame.lift<=.001?actor.grounded:false,
    moving:0,dash:0,hurt:0,wind:0,shield:false,charge:0,aim:false,heavy:false,
    equipped:frame.id,equippedRank:frame.to,castKind:frame.id,castRank:frame.to,castAbility:frame.id,castVariant:'tap',cast:remaining*SOURCE_CAST_SECONDS,castDuration:SOURCE_CAST_SECONDS,
    swing:remaining*.38,swingDuration:.38,switchTime:0,stepRise:0,pitch:0}
}

/** A controller grip held through the cinematic cannot re-arm a cast on
 * resume. Both buttons must physically release once. */
export function createRankInputGate(){
  let blocked=false
  return {block(){blocked=true},sample(primary,secondary){
    if(blocked&&!primary&&!secondary)blocked=false
    return {blocked,primary:!blocked&&!!primary,secondary:!blocked&&!!secondary}
  }}
}

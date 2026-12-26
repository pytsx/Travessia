import {TimedSequence} from '@travessia/engine'

export const rankDuration=2.45
const clamp=x=>Math.max(0,Math.min(1,x))
const smooth=x=>{x=clamp(x);return x*x*(3-2*x)}
const SOURCE_CAST_SECONDS=.46,POSE_RATE=.65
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
/** Presentation seconds, independent of the 60 Hz simulation. Lift and land
 * use normal real-time intervals; only the original authored cast gesture
 * is sampled at .65 of its normal source playback speed. */
export function rankFrame(clock){
  if(!clock)return null
  const t=clock.elapsed,remaining=clock.duration-t,enter=smooth(t/.42),leave=smooth(remaining/.42)
  const lift=.62*smooth(t/.58)*smooth(remaining/.59)
  const charged=clock.value.variant==='hold'
  const releaseAt=charged?1.12:.56
  const source=charged?.64:SOURCE_CAST_SECONDS
  const charge=charged&&t<releaseAt?clamp((t-.10)/(releaseAt-.10)):0
  const released=t>=releaseAt
  const gesture=released?clamp((t-releaseAt)*POSE_RATE/source):charge
  const power=released?clamp((t-releaseAt)/.75):0
  const fade=Math.max(1-smooth(t/.17),1-smooth(remaining/.18))
  return Object.freeze({...clock.value,elapsed:t,progress:clock.progress,done:clock.done,lift,gesture,charge,released,power,fade,
    gesturing:charge>0||(released&&gesture<1),darkness:Math.min(enter,leave),cameraBlend:Math.min(enter,leave)})
}
/** Copy only render data; the real actor body, HP, spell, cooldown and
 * velocity are never reassigned or advanced by the vignette. */
export function rankPreviewActor(actor,frame){
  const heavy=frame.variant==='hold',source=heavy?.64:SOURCE_CAST_SECONDS
  const active=frame.gesturing&&frame.released,remaining=active?Math.max(.0001,1-frame.gesture)*(heavy?.73:1):0
  return {...actor,y:(actor.y||0)+frame.lift,grounded:frame.lift<=.001?actor.grounded:false,
    moving:0,dash:0,hurt:0,wind:0,shield:false,charge:frame.charge||0,aim:false,heavy,
    equipped:frame.id,equippedRank:frame.to,castKind:frame.id,castRank:frame.to,castAbility:frame.id,castVariant:heavy?'hold':'tap',cast:remaining*source,castDuration:source,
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

// A bounded optional receiver for explicit thermal packets. Stored joules
// describe heat above an authored reference. No ambient Kelvin can be
// inferred from the existing normalized weather temperature.
import {fixedStep} from './core.js'
import {data,fields,integer} from './attributes/contract.js'
import {physicalStimulus,stimulusLimits} from './physical-stimuli.js'
import {regionalMaterialLimits} from './regional-material-state.js'

export const thermalMaterialLimits=Object.freeze({
 receivers:128,receipts:stimulusLimits.operations, intervalTicks:regionalMaterialLimits.intervalTicks,
 energyJ:stimulusLimits.energyJ,tick:stimulusLimits.tick,
 heatCapacityJPerK:1e9,maxRiseK:2000,halfLifeSeconds:86400,
})
const L=thermalMaterialLimits
const validId=x=>typeof x==='string'&&/^[a-zA-Z0-9_][a-zA-Z0-9_.:-]{0,63}$/.test(x)
const range=(x,min,max)=>Number.isFinite(x)&&x>=min&&x<=max
const tickOK=x=>integer(x,0,L.tick)
const check=(ok,why)=>{if(!ok)throw RangeError('Invalid thermal material state: '+why)}
const ordered=(a,b)=>a.id<b.id?-1:a.id>b.id?1:0
const recipeKeys=['version','coolingHalfLifeSeconds','maxRiseK','rainCooling','windCooling']
const cap=p=>p.heatCapacityJPerK*p.maxRiseK

// Either explicitly authored J/K, or actual mass supplied by a physical host
// times authored specific heat. Never infer physical mass from art/scale.
// Optional dimensionless rain/wind cooling coefficients are not an ambient
// heat source. The legacy/no-opt-in material has no thermal receiver here.
export function thermalMaterialProfile(input){
 const p=data(input,20),hasCapacity=Object.hasOwn(p,'heatCapacityJPerK')
 const rainCooling=Object.hasOwn(p,'rainCooling')?p.rainCooling:0,windCooling=Object.hasOwn(p,'windCooling')?p.windCooling:0
 fields(p,'thermal profile',['version','coolingHalfLifeSeconds','maxRiseK',...(hasCapacity?['heatCapacityJPerK']:['massKg','specificHeatJPerKgK'])],['rainCooling','windCooling'])
 check(p.version===1&&range(p.coolingHalfLifeSeconds,.25,L.halfLifeSeconds)&&range(p.maxRiseK,.001,L.maxRiseK)&&
       range(rainCooling,0,4)&&range(windCooling,0,3),'profile')
 if(!hasCapacity)check(range(p.massKg,1e-6,stimulusLimits.massKg)&&range(p.specificHeatJPerKgK,1,30000),'actual mass and specific heat')
 const capacity=hasCapacity?p.heatCapacityJPerK:p.massKg*p.specificHeatJPerKgK
 check(range(capacity,1e-6,L.heatCapacityJPerK)&&range(capacity*p.maxRiseK,1e-6,L.energyJ),'capacity')
 return Object.freeze({version:1,heatCapacityJPerK:capacity,coolingHalfLifeSeconds:p.coolingHalfLifeSeconds,
   maxRiseK:p.maxRiseK,rainCooling,windCooling})
}
export function validateThermalWeather(local){
 check(range(local?.rain,0,1)&&range(local?.wind,0,2.54),'normalized rain/wind')
 return local
}
function climateScale(profile,local){
 validateThermalWeather(local)
 return 1+profile.rainCooling*local.rain+profile.windCooling*local.wind/2.54
}
function state(id,profile,heatJ,updatedTick,coolingScale){
 return Object.freeze({id,profile,heatJ,updatedTick,coolingScale,temperatureRiseK:heatJ/profile.heatCapacityJPerK})
}
function cooled(row,tick){
 const dt=(tick-row.updatedTick)*fixedStep
 const heatJ=row.heatJ*Math.exp(-Math.LN2*dt/row.profile.coolingHalfLifeSeconds*row.coolingScale)
 return {heatJ,dissipatedJ:row.heatJ-heatJ}
}
function decode(input,receiverLimit,receiptLimit){
 const s=data(input,receiverLimit*20+receiptLimit+32)
 fields(s,'thermal checkpoint',['version','tick','receivers','seen'])
 check(s.version===1&&tickOK(s.tick)&&Array.isArray(s.receivers)&&s.receivers.length<=receiverLimit&&
  Array.isArray(s.seen)&&s.seen.length<=receiptLimit,'checkpoint header')
 const receivers=new Map(),seen=new Set()
 for(const r of s.receivers){
  fields(r,'thermal receiver',['id','profile','heatJ','updatedTick','coolingScale'])
  fields(r.profile,'checkpoint thermal profile',[...recipeKeys,'heatCapacityJPerK'])
  const p=thermalMaterialProfile(r.profile)
  check(validId(r.id)&&!receivers.has(r.id)&&range(r.heatJ,0,cap(p))&&tickOK(r.updatedTick)&&r.updatedTick<=s.tick&&
    range(r.coolingScale,1,1+p.rainCooling+p.windCooling),'checkpoint receiver')
  receivers.set(r.id,state(r.id,p,r.heatJ,r.updatedTick,r.coolingScale))
 }
 for(const key of s.seen){
  check(typeof key==='string'&&key.split('/').length===2&&key.split('/').every(validId)&&!seen.has(key),'checkpoint receipt')
  seen.add(key)
 }
 return {tick:s.tick,receivers,seen}
}

// The host calls advance before physical receivers on *every* fixed tick.
// Cooling commits on quarter boundaries and exact admitted contact time.
// A weather sample for the coming interval is held until the next boundary;
// prior stored energy cools with the previous rate, never retroactive weather.
export function createThermalMaterialState({receiverLimit=L.receivers,receiptLimit=L.receipts,checkpoint}={}){
 check(integer(receiverLimit,1,L.receivers)&&integer(receiptLimit,1,L.receipts),'limits')
 let tick=0,receivers=new Map(),seen=new Set(),busy=false
 function restore(input){
  check(!busy,'restore during update')
  if(input===undefined||input===null)return false // earlier save without port
  const decoded=decode(input,receiverLimit,receiptLimit)
  ;({tick,receivers,seen}=decoded)
  return true
 }
 restore(checkpoint)
 function register(id,input){
  check(!busy&&validId(id),'receiver id')
  const p=thermalMaterialProfile(input),previous=receivers.get(id)
  if(previous){
   check(JSON.stringify(previous.profile)===JSON.stringify(p),'receiver profile changed')
   return previous
  }
  check(receivers.size<receiverLimit,'receiver quota')
  const row=state(id,p,0,tick,1);receivers.set(id,row);return row
 }
 function advance(next,climateSource){
  check(!busy&&tickOK(next),'step clock')
  if(next<=tick)return Object.freeze({status:next===tick?'duplicate':'stale',tick,updated:0,dissipatedJ:0})
  if(next%L.intervalTicks!==0){
   tick=next
   return Object.freeze({status:'not-due',tick,updated:0,dissipatedJ:0})
  }
  const hasWeather=climateSource!==undefined&&climateSource!==null
  if(hasWeather)check(climateSource.tick===next&&typeof climateSource.sampleAtReceiver==='function','weather must advance first')
  const staged=new Map(),scratch={}
  let dissipatedJ=0
  busy=true
  try{
   for(const r of [...receivers.values()].sort(ordered)){
    const cooling=cooled(r,next),p=r.profile
    let scale=1
    if(hasWeather&&(p.rainCooling>0||p.windCooling>0)){
     scratch.rain=scratch.wind=NaN
     const sample=climateSource.sampleAtReceiver(r.id,scratch)
     if(sample!==null)scale=climateScale(p,sample??scratch)
    }
    dissipatedJ+=cooling.dissipatedJ
    staged.set(r.id,state(r.id,p,cooling.heatJ,next,scale))
   }
   if(hasWeather)check(climateSource.tick===next,'weather changed during sample')
   receivers=staged;tick=next
   return Object.freeze({status:'updated',tick,updated:staged.size,dissipatedJ})
  }finally{busy=false}
 }
 // Admission uses a committed contact ID + target chosen by the host, never
 // another raycast. One explicit packet can heat only one chosen receiver.
 // A host supplying multiple receivers must issue separately budgeted
 // packets with distinct event IDs. Rejected packets do not change state.
 // An admitted extraction consumes its receipt even when the recipient is
 // already cold: no delayed extraction after an unrelated later heat input.
 function receive(id,input){
  check(!busy&&validId(id),'receiver id')
  const s=physicalStimulus(input),key=s.sourceId+'/'+s.eventId
  const extraction=s.mode==='thermal-extraction'
  const r=receivers.get(id),before=r?.heatJ??0,inputJ=s.mode==='thermal'||extraction?s.heatJ:0
  const deny=reason=>Object.freeze({status:'denied',reason,key,id,tick,inputJ,retainedJ:0,...(extraction?{extractedJ:0}:{}),rejectedJ:inputJ,dissipatedJ:0,storedBeforeJ:before,storedAfterJ:before})
  if(s.mode!=='thermal'&&!extraction)return deny('not-thermal')
  if(s.durationTicks!==0)return deny('unsupported-duration')
  if(s.tick!==tick)return deny('wrong-tick')
  if(seen.has(key))return deny('duplicate')
  if(!r)return deny('unsupported')
  if(seen.size>=receiptLimit)return deny('quota')
  if(inputJ===0)return deny('empty')
  const cooling=cooled(r,tick)
  if(extraction){
   // Heat extraction is a nonnegative requested sink, not negative heat
   // input. Never infer an absolute ambient temperature or create cold debt.
   const requested=Math.min(inputJ,cooling.heatJ),after=Math.max(0,cooling.heatJ-requested)
   const extractedJ=after<cooling.heatJ?requested:0,rejectedJ=inputJ-extractedJ
   const tolerance=8*Number.EPSILON*Math.max(1,before,inputJ,after)
   check(extractedJ<=inputJ&&extractedJ<=cooling.heatJ&&Math.abs(before-after-cooling.dissipatedJ-extractedJ)<=tolerance&&
     Math.abs(inputJ-extractedJ-rejectedJ)<=tolerance,'extraction energy balance')
   receivers.set(id,state(id,r.profile,after,tick,r.coolingScale));seen.add(key)
   return Object.freeze({status:'committed',...(extractedJ===0?{reason:cooling.heatJ===0?'cold':'precision'}:{}),key,id,tick,inputJ,retainedJ:0,extractedJ,rejectedJ,dissipatedJ:cooling.dissipatedJ,storedBeforeJ:before,storedAfterJ:after,temperatureRiseK:after/r.profile.heatCapacityJPerK})
  }
  const room=Math.max(0,cap(r.profile)-cooling.heatJ)
  const retainedJ=Math.min(inputJ,room),after=Math.min(cap(r.profile),cooling.heatJ+retainedJ)
  if(!(after>cooling.heatJ))return deny(room>0?'precision':'capacity')
  const rejectedJ=inputJ-retainedJ,tolerance=8*Number.EPSILON*Math.max(1,before,inputJ,after)
  check(Math.abs(before+inputJ-after-cooling.dissipatedJ-rejectedJ)<=tolerance&&
    Math.abs(inputJ-retainedJ-rejectedJ)<=tolerance,'energy balance')
  // Energy bookkeeping: before + input = after + dissipated + rejected.
  // Retained is the packet contribution, not total stored energy.
  const next=state(id,r.profile,after,tick,r.coolingScale)
  receivers.set(id,next);seen.add(key)
  return Object.freeze({status:'committed',key,id,tick,inputJ,retainedJ,rejectedJ,dissipatedJ:cooling.dissipatedJ,
    storedBeforeJ:before,storedAfterJ:after,temperatureRiseK:next.temperatureRiseK})
 }
 return Object.freeze({
  register,advance,receive,restore,sample:id=>receivers.get(id),
  checkpoint(){
   check(!busy,'checkpoint during advance')
   return {version:1,tick,receivers:[...receivers.values()].sort(ordered).map(({id,profile,heatJ,updatedTick,coolingScale})=>({id,profile:{...profile},heatJ,updatedTick,coolingScale})),seen:[...seen].sort()}
  },
  get tick(){return tick},
  get stats(){return Object.freeze({receivers:receivers.size,receipts:seen.size,receiverLimit,receiptLimit})},
 })
}

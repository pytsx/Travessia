// Explicit research host adapter: finite water in the shallow active root
// reservoir, never a second weather field. Ordinary moisture still belongs
// to farming.js; this contributes only metered water physically retained.
import {nativeDryFootprint} from './dry-footprint.js'
import {riverWetAt} from './land.js'
import {pilotBounds} from './conserved-basin-runtime.js'
import {createCropWeatherCache} from './farming.js'

// Reuse the native historical climate sampler. The cache is nondurable,
// shared by the same game's bounded domains and never rewinds live weather.
const evaporationWeather=new WeakMap()

const HALF_ROOT=.20,ROOT_DEPTH=.05
const profiles=Object.freeze({
 'dry-loam':Object.freeze({availableFraction:.15,permeability:.0018,capillaryReach:1.0}),
 'river-sand':Object.freeze({availableFraction:.10,permeability:.0045,capillaryReach:.30}),
})
export const bedWaterId=b=>'bed:'+b.x+':'+b.z
export const bedWaterCapacity=b=>{const p=profiles[b.material];return p?4*HALF_ROOT**2*ROOT_DEPTH*p.availableFraction:0}
const inDomain=(b,bounds,halfOpen)=>b.x>=bounds[0]&&(halfOpen?b.x<bounds[1]:b.x<=bounds[1])&&b.z>=bounds[2]&&(halfOpen?b.z<bounds[3]:b.z<=bounds[3])
const receiverFor=(b,local,bounds,halfOpen)=>{
 const p=profiles[b.material],capacityM3=bedWaterCapacity(b)
 if(!p||!capacityM3||!inDomain(b,bounds,halfOpen))return null
 const roomM3=capacityM3*(1-b.moisture)
 // Catchment includes the bed's actual 1.24 m footprint plus a narrow
 // lateral capillary margin; water below the material's lift limit is
 // not admitted. Shallow focused root storage is 0.4 × 0.4 × 0.05 m.
 const catchment=.62+.27
 return {id:bedWaterId(b),capacityM3,roomM3,minTransferM3:1e-6,
  bounds:[b.x-catchment,b.x+catchment,b.z-catchment,b.z+catchment],
  minWaterSurfaceY:b.y-p.capillaryReach,rootSurfaceY:b.y,
  infiltrationMPerSecond:p.permeability,
  // In the accelerated game clock these are explicit metered outputs,
  // independent of the normalized humidity/rainfall climate source.
  evaporationM3PerSecond:.00000012*(1-local.humidity)*(1-local.rain)*(.5+local.temperature),
  drainageM3PerSecond:0,
  uptakeM3PerSecond:b.planted&&b.growth<1?.00000016:0}
}
export function createBedWaterPort(game,{bounds=pilotBounds,halfOpen=false}={}){
 const {world:w}=game
 const known=new Map()
 let lastRevision=-1
 function eligible(b){
  // The bed was admitted by the native dry-footprint authority. Recheck
  // on terrain revisions, not every simulation frame. The receiver must
  // remain actual, resident, and supported at its original elevation.
  if(!inDomain(b,bounds,halfOpen)||!w.editable(b.x,b.z)||!bedWaterCapacity(b))return false
  if(lastRevision!==w.changed){known.clear();lastRevision=w.changed}
  if(!known.has(b)){
   const p=w.surface(b.x,b.z)
   known.set(b,!!p&&Math.abs(p.y-b.y)<=.025&&w.top(b.x,b.z)?.material===b.material&&
      nativeDryFootprint(w,{x:b.x,z:b.z,halfX:.62,halfZ:.62},.04))
  }
  return known.get(b)
 }
 const liveBeds=()=>game.residentBeds().filter(eligible)
 function receiver(b){
  if(!w.data.beds.includes(b)||!eligible(b))return null
  const sky=game.weather()
  if(riverWetAt(w.land,b.x,b.z,b.y,sky.state))return null
  // Only an explicit, atomic irrigation action catches this bed up here.
  // The passive receivers() path must remain a read-only climate/soil view.
  game.prepareIrrigation(b)
  return receiverFor(b,sky.source.sampleAt(b.x,b.z),bounds,halfOpen)
 }
 function receivers(tick){
  if(!w.data.beds.length)return []
  const sky=game.weather(),localAt=tick===undefined?(x,z)=>sky.source.sampleAt(x,z):evaporationWeatherAt(tick,true)
  // Current native eligibility, pore room and cultivation custody remain
  // authoritative. Only atmospheric evaporation belongs to the hydraulic
  // tick. Use the same aligned historical field even on-time, so a delayed
  // receiver cannot accumulate different rounding from the live grid.
  return liveBeds().filter(b=>!riverWetAt(w.land,b.x,b.z,b.y,sky.state)).map(b=>receiverFor(b,localAt(b.x,b.z),bounds,halfOpen))
 }
 function validate(rows){
  if(!Array.isArray(rows))return false
  const expected=new Map(w.data.beds.filter(b=>inDomain(b,bounds,halfOpen)&&bedWaterCapacity(b)>0).map(b=>[bedWaterId(b),bedWaterCapacity(b)]))
  return rows.every(row=>expected.get(row[0])===row[1])
 }
 function nearest(x,z){
  return liveBeds().map(b=>({b,d:Math.hypot(x-b.x,z-b.z)})).filter(row=>row.d<.60).sort((a,b)=>a.d-b.d)[0]?.b??null
 }
 // Both metered evaporation receivers use the same native local climate
 // authority at the solver's committed hydraulic tick.
 function evaporationWeatherAt(tick,historical=false){
  if(!Number.isSafeInteger(tick)||tick<0||tick>w.data.tick)throw RangeError('Relógio de evaporação inválido')
  // Retain exact live sampling at the same hydraulic and world tick.
  // Round-robin service and catch-up may otherwise run an earlier step.
  let sourceAt
  if(!historical&&tick===w.data.tick){
   const source=game.weather().source
   sourceAt=()=>source
  }else{
   const recipe=w.land.climatology?.recipe??null
   let cache=evaporationWeather.get(game)
   if(!cache||cache.seed!==w.data.seed||cache.climatology!==recipe){
    cache=createCropWeatherCache(w.data.seed,recipe)
    evaporationWeather.set(game,cache)
   }
   sourceAt=(x,z)=>cache.sourceAt(x,z,tick)
  }
  return (x,z)=>{
   const source=sourceAt(x,z)
   if(source.tick!==tick)throw RangeError('Relógio de evaporação incompatível')
   return source.sampleAt(x,z)
  }
 }
 // Atmosphere owns local rain/humidity/temperature; rain is not a
 // newly fabricated basin source. Evaporation removes measured free
 // surface water using the actually wetted polygon.
 function surfaceEvaporation(tick){
  const localAt=evaporationWeatherAt(tick)
  return (x,z)=>{
   const local=localAt(x,z)
   return .000001*(1-local.humidity)*(1-local.rain)*(.5+local.temperature)
  }
 }
 return Object.freeze({receiver,receivers,validate,nearest,liveBeds,surfaceEvaporation})
}

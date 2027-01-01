// Slow, resident-only memory of climate on the existing moss habitat. This
// is visual colonization, not a second soil/water inventory or PBR recipe.
import {createEnvironmentalScheduler} from '@travessia/engine/environment-scheduler'
import {habitualSubstrateMoisture,surfaceColonizationWetness,advanceSurfaceColonization,publishSurfaceColonization,relaxSurfaceColonization} from '@travessia/engine/surface-colonization'
export const mossGrid=Object.freeze({min:-80,cell:10,size:16})
const {min,cell,size}=mossGrid
export function mossCell(x,z){
 const i=Math.floor((x-min)/cell),j=Math.floor((z-min)/cell)
 return Number.isFinite(i)&&Number.isFinite(j)&&i>=0&&j>=0&&i<size&&j<size?j*size+i:-1
}
export function mossCellCenter(k){return {x:min+(k%size+.5)*cell,z:min+(Math.floor(k/size)+.5)*cell}}
export const relaxColonization=(value,target,elapsedTicks)=>relaxSurfaceColonization(value,target,elapsedTicks/60)
const clock=g=>Math.round((g.weatherEpoch+g.time)*60)
// The regional material authority reports these exact observation errors
// when a covering field is not current or changes during the read. They are
// an unknown weather interval, not corrupted moss state. Other failures
// remain somebody's responsibility and are quarantined by the scheduler.
const unavailableWeather=new Set([
 'Invalid regional material state: weather coverage/clock',
 'Invalid regional material state: weather backing clock',
 'Invalid regional material state: weather changed during sample',
])
export function createCampaignMossEvolution(game,manifest,{enabled=false}={}){
 if(!enabled||![0,5].includes(game.i)||!game.materialRegion||game.data.free||game.voxelMode)return null
 const region=game.materialRegion,climate=region.climate??game.climate,baseline=climate?.field?.climatology??climate?.field?.baseline
 const habitat=typeof baseline?.sampleAt==='function'?(x,z)=>baseline.sampleAt(x,z):typeof climate?.field?.habitatHumidity==='function'?(x,z)=>{const humidity=climate.field.habitatHumidity(x,z);return {humidity,precipitation:humidity}}:null
 if(!habitat||typeof game.field?.bank!=='function')return null
 const start=clock(game),rows=new Map(),factors=new Float32Array(size*size).fill(1)
 // Stable canonical cell center, admitted only when an actual tree owns
 // this cell. Mouth reauthoring may remove one owner without changing
 // the identity or climate sample of surviving cells.
 for(const {source} of manifest.trees){
  const k=mossCell(source.x,source.z);if(k<0||rows.has(k))continue
  const {x,z}=mossCellCenter(k),h=habitat(x,z),soil=habitualSubstrateMoisture(h.humidity,h.precipitation,Math.max(0,1-Math.max(0,game.field.bank(x,z))/12))
  const site=game.field.genesis?.sampleAt(x,z)
  const base=surfaceColonizationWetness(h.humidity,h.precipitation,site?.moisture??soil)
  const initial=site ? .75+.58*site.moss : 1
  factors[k]=initial
  rows.set(k,{k,x,z,base,last:start,value:initial,display:initial,dormantUntil:0})
 }
 const saved=game.i===0?game.data.mossEvolution:game.level?.mossEvolution
 // A cell ID alone does not identify a Gênese habitat or the weather
 // history it observed. New generated owners bind both. Accepted v1
 // records keep their former semantics and format: an old checkpoint does
 // not become evidence of a formation identity merely by being reopened.
 const weatherSeed=game.data.seeds?.[0]??game.seed
 const owner=game.field.genesis&&typeof game.formation==='string'&&
  [game.seed,weatherSeed].every(n=>Number.isInteger(n)&&n>=0&&n<=0xffffffff)?
  {chapter:game.i,formation:game.formation,weatherSeed}:null
 const legacy=saved?.version===1
 const sameOwner=owner&&saved?.version===2&&
  Object.keys(saved).sort().join(',')==='at,chapter,formation,rows,schedule,seed,version,weatherSeed'&&
  Object.entries(owner).every(([k,v])=>saved[k]===v)
 const validRows=(legacy||sameOwner)&&saved.seed===game.seed&&Number.isSafeInteger(saved.at)&&saved.at>=0&&saved.at<=start&&Array.isArray(saved.rows)&&saved.rows.length<=size*size&&new Set(saved.rows.map(r=>r?.[0])).size===saved.rows.length&&saved.rows.every(r=>Array.isArray(r)&&r.length===5&&Number.isInteger(r[0])&&r[0]>=0&&r[0]<size*size&&Number.isSafeInteger(r[1])&&r[1]>=0&&r[1]<=saved.at&&Number.isFinite(r[2])&&r[2]>=.65&&r[2]<=1.35&&Number.isSafeInteger(r[3])&&r[3]>=0&&r[3]<=saved.at&&Number.isFinite(r[4])&&r[4]>=.65&&r[4]<=1.35)
 let checkpoint=null
 const restoreRows=()=>{
  for(const [k,last,value,dormantUntil,display] of saved.rows){const row=rows.get(k);if(!row)continue;row.last=last;row.value=value;row.dormantUntil=start>saved.at?start:dormantUntil;row.display=display;factors[k]=display}
 }
 if(legacy&&validRows){
  restoreRows()
  if(start===saved.at&&saved.schedule?.epoch<=Math.floor(start/60))checkpoint=saved.schedule
 }
 let receipt=null,lastEpoch=-1,updates=0,pauseUntil=0,weatherGaps=0,lastWeatherGap=null
 const configuration={seed:game.seed,budget:10,intervalTicks:60,residentLimit:size*size,catchUpTicks:Number.MAX_SAFE_INTEGER-1,readTick:r=>r.last,
  advance(r,{fromTick,toTick}){
   const from=Math.max(fromTick,Math.min(toTick,Math.max(r.dormantUntil,pauseUntil)))
   // No historical regional weather exists yet. Unloaded, bridge-paused
   // and missing observations consume time without changing either gain.
   // Do not replay a later wet/dry observation through the unknown gap.
   if(toTick<=from){r.last=toTick;updates++;return}
   let weather
   try{weather=region.weatherAt(r)}catch(error){
    if(!(error instanceof RangeError)||!unavailableWeather.has(error.message))throw error
    weatherGaps++;lastWeatherGap={id:r.k,tick:toTick,reason:error.message}
   }
   const soil=region.coordinator?.moisture.moistureAt(r.x+region.originX,r.z+region.originZ)
   if(!weather||!Number.isFinite(weather.humidity)||!Number.isFinite(weather.rain)||!Number.isFinite(soil)){r.last=toTick;updates++;return}
   const value=advanceSurfaceColonization(r.value,r.base,surfaceColonizationWetness(weather.humidity,weather.rain,soil),(toTick-from)/60)
   r.value=value;r.last=toTick
   // Presentation approaches the analytic state in bounded increments.
   r.display=publishSurfaceColonization(r.display,value)
   factors[r.k]=r.display;updates++
  }}
 let scheduler
 if(sameOwner&&validRows&&saved.schedule&&saved.schedule.epoch<=Math.floor(saved.at/60)){
  // Validate the complete v2 schedule before publishing any saved row.
  // A changed resident roster may still intersect a valid prior receipt.
  // A legitimately reauthored mouth may save before its first scheduler
  // step has pruned retired cells. Check canonical ID bounds, not current
  // row membership; the existing scheduler performs that intersection.
  const canonical=id=>typeof id==='string'&&/^(0|[1-9][0-9]{0,2})$/.test(id)&&Number(id)<size*size
  if(Array.isArray(saved.schedule.pending)&&Array.isArray(saved.schedule.failed)&&
     [...saved.schedule.pending,...saved.schedule.failed].every(canonical)){
   try{
    const prior=createEnvironmentalScheduler({...configuration,checkpoint:saved.schedule})
    restoreRows()
    if(start===saved.at)scheduler=prior
   }catch{/* malformed optional checkpoint: retain the native baseline */}
  }
 }
 if(!scheduler)try{scheduler=createEnvironmentalScheduler({...configuration,checkpoint})}catch{scheduler=createEnvironmentalScheduler(configuration)}
 scheduler.replaceChunk('forest:'+game.seed,[...rows.values()].map(value=>({id:String(value.k),value})))
 return {field:{factors,min,cell,size},roster:[...rows.keys()].sort((a,b)=>a-b).join(','),
  step(now=clock(game)){const epoch=Math.floor(now/60);if(epoch===lastEpoch||now%60!==0)return null;lastEpoch=epoch;receipt=scheduler.step(now);if(receipt.failures.length)console.warn('Environmental colonization owner quarantined',receipt.failures);return receipt},
  // A bridge may return to the same borrowed visit. Mark its unknown
  // interval in O(1), with no owner callbacks or buffer publication.
  pause(now=clock(game)){if(!Number.isSafeInteger(now)||now<start)throw RangeError('Invalid colonization pause clock');pauseUntil=Math.max(pauseUntil,now)},
  checkpoint(now=clock(game)){return {version:owner&&!(legacy&&validRows)?2:1,seed:game.seed,...(owner&&!(legacy&&validRows)?owner:{}),at:now,rows:[...rows.values()].map(r=>[r.k,r.last,r.value,Math.max(r.dormantUntil,pauseUntil),r.display]),schedule:scheduler.checkpoint()}},
  get stats(){return {resident:scheduler.resident,updates,last:receipt,...(weatherGaps?{transientWeatherGaps:weatherGaps,lastWeatherGap:{...lastWeatherGap}}:{})}}
 }
}

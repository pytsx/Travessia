import { climate,spatialClimate,worldClimate,fixedStep } from '@travessia/engine'
import {livingCover} from './genesis.js'
import {createEnvironmentalScheduler} from '@travessia/engine/environment-scheduler'
import { regionalClimateSource } from '@travessia/engine/regional-material-state'
import { defineCropGrowthProfile,advanceCropBed } from '@travessia/engine/crop-growth'
import { gameSpec } from '../game.js'
import { edition } from './edition.js'
import { check,uint } from './world.js'
import { play } from './play.js'
import {bindVeredasWoodContact} from './tree-wood-contact.js'
import { riverHalfWidth,riverWetAt,distance,region,size } from './land.js'
import {nativeDryFootprint,savedDryElevation} from './dry-footprint.js'

export const wheat={name:'Trigo',seconds:edition?.mission.seconds??9,waterMin:.17,waterIdeal:.6,
  temperature:.56,soil:{'dry-loam':1,'river-sand':.38,'fractured-scree':0},
  stages:['Semeado','Broto','Espiga','Maduro']}
const growthProfile=defineCropGrowthProfile({version:1,...wheat})
const boundary=tick=>Math.floor(tick/60)*60
const unit=n=>Number.isFinite(n)&&n>=0&&n<=1

// The same globally aligned Climatempo grid for map, contact and crop
// history. The automatic envelope is a pure function of seed + world time.
export function weatherGrid(seed,x,z,size=8,climatology=null) {
  return alignedWeatherGrid(seed,x,z,size,climatology)
}
function alignedWeatherGrid(seed,x,z,size,climatology,previous,retainPhase=false) {
  const originX=Math.round(x/10)*10,originZ=Math.round(z/10)*10
  // Rebuilding the disposable spatial grid does not start another weather
  // visit. Carry the *native* clock and its integrated wind phase, then
  // admit the next absolute tick exactly once at the new aligned origin.
  const saved=previous?.handoff(),offset=saved?.fieldTime??0
  const spatial={seed,originX,originZ,size,cell:10,interval:.25,frontProfile:'coherent-v1',
    ...(saved?{checkpoint:saved.checkpoint,phaseTime:offset}:{})}
  const clock=climatology?worldClimate({...gameSpec.world,seed,climatology:{...climatology,originX,originZ}},{spatial}):
    spatialClimate(climate({...gameSpec.world,seed,...(saved?{checkpoint:saved.checkpoint.base}:{})}),spatial)
  if(!saved&&edition&&edition.terrain.weather!=='auto')clock.set(edition.terrain.weather)
  // Native validation must not silently fall back to a different clock.
  if(saved)check(JSON.stringify(clock.checkpoint())===JSON.stringify(saved.checkpoint),'Relógio climático incompatível')
  const source=regionalClimateSource(clock)
  return {originX,originZ,source,state:clock.state,
    ...(retainPhase?{handoff:()=>({fieldTime:clock.fieldTime,checkpoint:clock.checkpoint()})}:{}),
    update(tick,px=x,pz=z){
      const time=tick*fixedStep
      if(saved)clock.update(time-offset,px-originX,pz-originZ,time)
      else clock.update(time,px-originX,pz-originZ)
      return source
    }}
}

// A farm can own many separate beds in one aligned weather origin. Keep a
// bounded cache of meteorological grids, never their soil/irrigation state.
// Requests that rewind that origin create a fresh copy; the live observer
// clock and unrelated farms are not shared or modified.
export function createCropWeatherCache(seed,climatology=null,limit=32){
  check(Number.isInteger(limit)&&limit>=1&&limit<=32,'Cache climático inválido')
  const entries=new Map()
  let created=0,reused=0,updates=0,rewinds=0,evicted=0
  function sourceAt(x,z,tick){
    check(Number.isFinite(x)&&Number.isFinite(z)&&Number.isSafeInteger(tick)&&tick>=0,'Relógio climático inválido')
    const key=Math.round(x/10)+','+Math.round(z/10)
    let entry=entries.get(key)
    if(!entry||tick<entry.tick){
      if(entry)rewinds++
      entry={grid:weatherGrid(seed,x,z,4,climatology),tick:-1}
      created++
    }else reused++
    if(entry.tick!==tick){
      entry.grid.update(tick,x,z)
      entry.tick=tick
      updates++
    }
    entries.delete(key);entries.set(key,entry)
    if(entries.size>limit){entries.delete(entries.keys().next().value);evicted++}
    return entry.grid.source
  }
  return Object.freeze({seed,climatology,sourceAt,get stats(){return {created,reused,updates,rewinds,evicted,resident:entries.size,limit}}})
}

// Forecast only the bounded native axe action. A fresh copy of the same
// aligned weather grid advances monotonically; trial sweeps can then query
// their future ticks in any order without rewinding the live clock.
export function woodWindForecast({seed,climatology,originX,originZ,x,z,tick}){
  check(Number.isSafeInteger(tick)&&tick>=0&&tick<=Number.MAX_SAFE_INTEGER-108&&
    [originX,originZ,x,z].every(Number.isFinite),'Previsão de vento inválida')
  const grid=weatherGrid(seed,originX,originZ,16,climatology),samples=new Float64Array(109)
  for(let i=0;i<samples.length;i++){
    grid.update(tick+i,x,z)
    const wind=grid.state.wind
    check(Number.isFinite(wind)&&wind>=0&&wind<=2.54,'Previsão de vento inválida')
    samples[i]=wind
  }
  return requested=>{
    check(Number.isSafeInteger(requested)&&requested>=tick&&requested<=tick+108,'Previsão de vento fora do golpe')
    return samples[requested-tick]
  }
}

export function bedAt(seed,x,y,z,material,tick,climatology=null) {
  check(wheat.soil[material]>0,'Rocha não sustenta o cultivo')
  const last=boundary(tick)
  const b={x,y,z,material,last:Math.max(0,last-900),moisture:.12,
    planted:false,growth:0,quality:0,age:0}
  advanceBed(seed,b,tick,climatology)
  return b
}
export const stage=b=>!b.planted?'Canteiro':wheat.stages[Math.floor(b.growth*3)]
export const yieldOf=b=>b.growth<1?0:Math.max(1,Math.round(5*b.quality/b.age))
export function advanceBed(seed,b,tick,climatology=null,soilHydrationAt=null,weatherCache=null) {
  const until=boundary(tick)
  if(until<=b.last)return
  if(weatherCache)check(weatherCache.seed===seed&&weatherCache.climatology===climatology,'Cache climático incompatível')
  let grid
  advanceCropBed(growthProfile,b,tick,{soilHydrationAt,sourceAt(x,z,next){
    if(weatherCache)return weatherCache.sourceAt(x,z,next)
    grid??=weatherGrid(seed,x,z,4,climatology)
    return grid.update(next)
  }})
}
const bedBox=(x,z)=>({x,z,halfX:.62,halfZ:.62})
function validateBeds(data,land) {
  check(uint(data.flask??0) && (data.flask??0)<=3)
  const positions=new Set()
  for(const b of data.beds) {
    const k=b.x+','+b.z
    check(!positions.has(k) && [b.x,b.y,b.z].every(Number.isFinite) && savedDryElevation(land,bedBox(b.x,b.z),b.y) && b.y<7 &&
      Math.max(Math.abs(b.x),Math.abs(b.z))<=50005 && wheat.soil[b.material]>0 &&
      uint(b.last) && b.last%60===0 && b.last<=data.tick && typeof b.planted==='boolean' &&
      unit(b.moisture) && unit(b.growth) && uint(b.age) && b.age<6000 &&
      Number.isFinite(b.quality) && b.quality>=0 && b.quality<=b.age &&
      (!b.growth||b.age>0) && (b.planted||!b.age))
    positions.add(k)
  }
}

export async function farm(save,options) {
  const g=await play(save,options), {world}=g, {data,player}=world
  const climatology=world.land.climatology?.recipe??null
  const soilHydrationAt=options?.soilHydrationAt??null
  const cropWeather=createCropWeatherCache(data.seed,climatology)
  const advance=(b,tick)=>{
    // The optional physical reservoir may reject after the legacy crop
    // kernel has advanced its moisture clock. Keep that partial state out
    // of a native bed; its scheduler can retain the existing quarantine.
    if(!soilHydrationAt||boundary(tick)<=b.last)return advanceBed(data.seed,b,tick,climatology,soilHydrationAt,cropWeather)
    const before={...b}
    try{return advanceBed(data.seed,b,tick,climatology,soilHydrationAt,cropWeather)}
    catch(error){Object.assign(b,before);throw error}
  }
  const physicalMoisture=soilHydrationAt?b=>Math.min(1,b.moisture+soilHydrationAt(b,boundary(data.tick),'presentation')):null
  try{validateBeds(data,world.land)}catch(e){world.dispose();throw e}
  // Pilot is explicit (test-host switch or an already opted-in save).
  // The ordinary campaign retains its existing crop cadence by default.
  let cover
  try{
    check(world.land.history||!Object.hasOwn(data,'coverPresentation'),'Apresentação da cobertura requer Gênese')
    cover=world.land.history?livingCover(world,groundMoistureAt,size):null
  }catch(e){world.dispose();throw e}
  const scheduled=!!cover||options?.environmentalSchedule===true||data.environmentalSchedule!=null
  let scheduler,environmentReceipt=null,processedEpoch=-1
  const environmentalInterval=6
  if(scheduled)try{
    scheduler=createEnvironmentalScheduler({seed:data.seed,budget:10,intervalTicks:environmentalInterval,residentLimit:4096,catchUpTicks:600,
      checkpoint:data.environmentalSchedule??null,readTick:b=>b.last,
      advance:(b,clock)=>advance(b,clock.toTick)})
    processedEpoch=scheduler.checkpoint().epoch
    check(processedEpoch<=Math.floor(data.tick/environmentalInterval),'Relógio ambiental incompatível')
    const nativeSnapshot=world.snapshot
    world.snapshot=()=>{
      const snapshot={...nativeSnapshot(),environmentalSchedule:scheduler.checkpoint()}
      const presentation=cover?.checkpoint()
      if(presentation)snapshot.coverPresentation=presentation
      return snapshot
    }
  }catch(e){world.dispose();throw e}
  const byRegion=new Map()
  let rosterDirty=true
  function index(b) {
    const k=region(b.x,b.z)
    if(!byRegion.has(k))byRegion.set(k,[])
    byRegion.get(k).push(b)
    rosterDirty=true
  }
  let indexed
  function reindex(){byRegion.clear(); data.beds.forEach(index);indexed=data.beds}
  reindex()
  let live,updated=-1,revision=-1
  const registered=new Map()
  let rosterRevision=-1
  function weather() {
    if(!live||Math.abs(player.x-live.originX)>28||Math.abs(player.z-live.originZ)>28)
      live=alignedWeatherGrid(data.seed,player.x,player.z,16,climatology,live,true)
    live.update(data.tick,player.x,player.z)
    return live
  }
  // The browser host explicitly binds the shared visible-wood authority.
  // Headless callers can construct a world without the render-matched port.
  let woodForecast
  function woodWindAt(requestedTick){
    if(requestedTick===data.tick)return weather().state.wind
    if(!woodForecast||woodForecast.tick!==data.tick||woodForecast.x!==player.x||woodForecast.z!==player.z){
      const sky=weather(),{x,z}=player,tick=data.tick
      woodForecast={x,z,tick,sample:woodWindForecast({seed:data.seed,climatology,
        originX:sky.originX,originZ:sky.originZ,x,z,tick})}
    }
    return woodForecast.sample(requestedTick)
  }
  if(options?.posedWoodContact===true)bindVeredasWoodContact(world,woodWindAt)
  function residentBeds() {
    if(indexed!==data.beds)reindex()
    return [...world.active.keys()].flatMap(k=>byRegion.get(k)??[])
  }
  function stepEnvironment(){
    if(!scheduler)return
    const coverStep=cover?.step()
    if(indexed!==data.beds)reindex()
    if(rosterDirty||rosterRevision!==world.changed){
      for(const k of registered.keys())if(!world.active.has(k)||!byRegion.get(k)?.length){scheduler.removeChunk(k);registered.delete(k)}
      for(const k of world.active.keys()){
        const items=byRegion.get(k)
        if(!items?.length)continue
        const prior=registered.get(k)
        if(prior?.length===items.length&&prior.every((b,i)=>b===items[i]))continue
        scheduler.replaceChunk(k,items.map(b=>({id:'bed/'+b.x+','+b.z,value:b})))
        registered.set(k,items.slice())
      }
      rosterRevision=world.changed;rosterDirty=false
    }
    const epoch=Math.floor(data.tick/environmentalInterval)
    if(processedEpoch!==epoch){environmentReceipt=scheduler.step(data.tick)
      if(coverStep){
        environmentReceipt.cover=coverStep
        environmentReceipt.failures.push(...coverStep.failures)
      }
      processedEpoch=epoch;return environmentReceipt}
  }
  function update() {
    g.update()
    if(scheduler)return stepEnvironment()
    if(updated!==boundary(data.tick)||revision!==world.changed) {
      updated=boundary(data.tick)
      revision=world.changed
      for(const b of residentBeds()) advance(b,data.tick)
    }
  }
  function till(x,z) {
    check(data.bag.hoe,'Fabrique a pá / enxada')
    const p=g.target(x,z),item=world.top(x,z)
    g.clear(p,.62)
    check(savedDryElevation(world.land,bedBox(x,z),p.y)&&nativeDryFootprint(world,bedBox(x,z),.04) && distance(p,player)>.68,'Escolha uma margem seca e livre')
    const b=bedAt(data.seed,x,p.y,z,item.material,data.tick,climatology)
    data.beds.push(b)
    index(b)
    return b
  }
  function tend(b,action) {
    check(data.beds.includes(b),'Canteiro desconhecido')
    g.target(b.x,b.z)
    // The selected target always catches up exactly before deciding whether
    // to sow, water or harvest; its display's passive schedule cannot deny
    // or produce a different paid action at this same native tick.
    advance(b,data.tick)
    const auto=action===undefined
    if(auto)action=b.growth===1?'harvest':!b.planted?'sow':'water'
    if(action==='sow') {
      check(!b.planted && data.bag.seed,'Colete sementes ou escolha um canteiro vazio')
      if(!--data.bag.seed)delete data.bag.seed
      b.planted=true
    } else if(action==='water') {
      check(data.flask>0 && b.growth<1,'Encha o cantil no rio')
      // Moisture is normalized, not litres. A saturated bed cannot gain
      // anything from a second charge until its real climate tick drains it.
      check(b.moisture<1,'Solo já está totalmente irrigado')
      data.flask--
      b.moisture=1
    } else {
      const n=yieldOf(b)
      check(action==='harvest' && b.planted && n,'Aguarde o amadurecimento')
      data.bag.grain=(data.bag.grain??0)+n
      data.bag.seed=(data.bag.seed??0)+2
      data.harvests=(data.harvests??0)+1
      data.grain=(data.grain??0)+n
      Object.assign(b,{planted:false,growth:0,quality:0,age:0})
      return auto?{action,yield:n}:n
    }
    if(auto)return {action}
  }
  function refill(x,z) {
    const sky=weather().state
    const wetTarget=(px,pz)=>{
      const p=g.target(px,pz)
      check(riverWetAt(world.land,px,pz,p.y,sky),'Aproxime-se da água do rio')
    }
    const denied=e=>e instanceof RangeError&&['Chegue mais perto','Caminho obstruído','Aproxime-se da água do rio'].includes(e.message)
    if(x!==undefined||z!==undefined){
      // An explicitly selected point must never be retargeted.
      wetTarget(x,z)
    }else{
      z=player.z
      const river=world.land.river(z)
      // Keep the original vertical ray and fast path. Using a sphere's
      // contact as a new ray origin moves it up the live waterline.
      x=Array.from({length:13},(_,i)=>river-2.4+i*.4)
        .sort((a,b)=>Math.abs(a-player.x)-Math.abs(b-player.x))
        .find(at=>riverWetAt(world.land,at,z,world.surface(at,z)?.y,sky))
      let failure
      if(x===undefined)failure=new RangeError('Aproxime-se da margem do rio')
      else try{wetTarget(x,z)}catch(e){if(!denied(e))throw e;failure=e}
      if(failure){
        // Keyboard R is not an explicit aim. The former single bank ray
        // can miss a nearer off-axis water point or be blocked by a solid.
        // Search a bounded local lattice only on failure; use the native
        // reach and the same vertical ray, water clock and LOS authority.
        const stride=.4,reach=gameSpec.rules.reach,rows=Math.ceil(reach/stride),columns=Math.floor(riverHalfWidth/stride),candidates=[]
        for(let j=-rows;j<=rows;j++){
          const pz=player.z+j*stride,center=world.land.river(pz)
          for(let k=-columns;k<=columns;k++){
            const px=center+k*stride,d=Math.hypot(px-player.x,pz-player.z)
            if(d<=reach&&(px!==x||pz!==z))candidates.push({x:px,z:pz,d})
          }
        }
        candidates.sort((a,b)=>a.d-b.d||a.z-b.z||a.x-b.x)
        let accepted=false
        for(const q of candidates){
          if(!riverWetAt(world.land,q.x,q.z,world.surface(q.x,q.z)?.y,sky))continue
          try{wetTarget(q.x,q.z);accepted=true;break}catch(e){if(!denied(e))throw e}
        }
        if(!accepted)throw failure
      }
    }
    data.flask=3
  }
  function dig(x,z,tool) {
    const soil=bedAt(data.seed,x,0,z,'dry-loam',data.tick,climatology)
    return g.dig(x,z,tool,soil.moisture)
  }
  const samples=new Map()
  let sampled=-1
  function groundMoistureAt(x,z,tick=boundary(data.tick)) {
    const now=boundary(data.tick)
    check(Number.isSafeInteger(tick)&&tick>=0&&tick<=now&&tick%60===0,'Relógio de umidade incompatível')
    // The optical projection reads the same physical soil oracle at its
    // captured publication tick. This does not create a new moisture
    // inventory, alter crop saves or replay a separate climate history.
    if(tick!==now)return bedAt(data.seed,x,0,z,'dry-loam',tick,climatology).moisture
    if(now!==sampled){sampled=now;samples.clear()}
    const k=x+','+z
    if(!samples.has(k))samples.set(k,bedAt(data.seed,x,0,z,'dry-loam',now,climatology).moisture)
    return samples.get(k)
  }
  // The legacy resolver supplies material ID as its third argument;
  // it always reads current physical moisture, never a projection tick.
  const moistureAt=(x,z)=>groundMoistureAt(x,z)
  const preview=(hit,tool,ticket,brush,turn)=>g.select(hit,tool,ticket,brush,turn,moistureAt)
  const sculpt=(shown,current)=>g.sculpt(shown,current,moistureAt)
  return {...g,cover,preview,sculpt,update,weather,till,tend,refill,dig,residentBeds,groundMoistureAt,cropWeatherStats:()=>cropWeather.stats,
    async settle(){await g.settle();cover?.restore()},
    ...(soilHydrationAt?{bedMoisture:physicalMoisture,prepareIrrigation(b){
      // The explicit metered-water action owns the selected bed's current
      // climatic pore room, not its last passive scheduler visit. Admission
      // must be in the same world.atomic transaction as the water exchange.
      check(data.beds.includes(b),'Canteiro desconhecido')
      const before={...b}
      world.onRollback(()=>Object.assign(b,before))
      advance(b,data.tick)
    },stepWaterCultivation(beds){
      // Coupled fixed-clock boundary for physically wetted beds. The
      // generic environmental scheduler may still advance other beds.
      if(data.tick%60===0){
        let quarantined
        for(const b of beds)if(data.beds.includes(b)&&world.editable(b.x,b.z)){
          const before=b.last
          advance(b,data.tick)
          // Explicit native basin servicing proved this exact resident bed
          // could consume previously failed time. Do not resume a different
          // owner, a no-op or an owner whose repair itself rejected.
          if(scheduler&&environmentReceipt?.quarantined!==0&&b.last>before&&registered.get(region(b.x,b.z))?.includes(b)){
            quarantined??=new Set(scheduler.checkpoint().failed)
            const id='bed/'+b.x+','+b.z
            if(quarantined.has(id)){scheduler.resume(id);quarantined.delete(id)}
          }
        }
      }
    }}:{}),
    ...(scheduler?{stepEnvironment,environmentReceipt:()=>environmentReceipt&&structuredClone(environmentReceipt)}:{})}
}

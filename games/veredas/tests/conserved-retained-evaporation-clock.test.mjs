import test from 'node:test'
import assert from 'node:assert/strict'
import {farm,createCropWeatherCache,weatherGrid} from '../src/farming.js'
import {veredasClimatology} from '../src/climatology.js'
import {prepareEnvironmentalGarden} from './environment-reference.mjs'
import {createWaterNetworkPilot} from '../src/conserved-basin-network.js'
import {createVesselPilot} from '../src/conserved-basin-vessel.js'
import {createBedWaterPort} from '../src/conserved-basin-soil.js'
import {riverWetAt,riverSurfaceAt} from '../src/land.js'

async function open(version,save,water=null){
 let network
 const game=await farm(save,{environmentalSchedule:true,afterTerrainEdit:tx=>network.edited(tx),
  soilHydrationAt:(b,t,mode)=>network?.hydrationAt(b,t,mode)??0})
 await game.settle()
 network=version===4?createWaterNetworkPilot(game,water):createVesselPilot(game,water,{cultivation:true})
 return {game,network,w:game.world}
}
function step(h,dx=0,dz=0,service=true){assert(h.w.step(dx,dz));if(service)h.network.tick()}
function walk(h,x,z){
 for(let i=0;i<900;i++){
  const dx=x-h.w.player.x,dz=z-h.w.player.z,d=Math.hypot(dx,dz);if(d<.025)break
  step(h,dx/d*Math.min(.035,d),dz/d*Math.min(.035,d))
 }
 assert(Math.hypot(h.w.player.x-x,h.w.player.z-z)<.07)
 for(let i=0;i<30;i++)step(h)
}
function source(h){
 const {w,game}=h,z=w.player.z,centre=w.land.river(z),options=[]
 for(let x=centre-3.4;x<centre+3.4;x+=.1){
  const p=w.surface(x,z);if(!p||!riverWetAt(w.land,x,z,p.y,game.weather().state))continue
  try{game.target(x,z);options.push({x,z,depth:riverSurfaceAt(w.land,x,z,game.weather().state)-p.y})}catch{}
 }
 options.sort((a,b)=>b.depth-a.depth);assert(options[0]?.depth>.1)
 return options[0]
}
const copy=structuredClone
const snapshot=h=>({world:h.w.snapshot(),water:h.network.snapshot()})
const basin=(version,water)=>version===4?water.basins[0][2]:water.water
const conserved=(version,h)=>{
 const water=h.network.snapshot(),b=basin(version,water),s=h.network.balance(),cargo=version===4?water.cargoM3:b.cargoM3
 assert(b.soil.length===1&&b.soil[0][0]==='bed:2.25:1.5')
 assert(Math.abs(s.freeM3+s.retainedM3+s.evaporatedM3+s.drainedM3+s.uptakeM3+cargo-.001)<1e-12)
}

for(const version of [3,4])test('retained irrigation evaporation uses the exact native hydraulic weather tick, v'+version,async()=>{
 const h=await open(version,await prepareEnvironmentalGarden({single:true}));let initial
 try{
  walk(h,5.7,3.2);const src=source(h)
  assert.equal(h.w.atomic(()=>h.network.transfer('collect',src.x,src.z)).amountM3,.001)
  walk(h,3.1,2.3)
  while(h.w.data.tick<10440)step(h)
  const b=h.w.data.beds[0]
  const predecessor=copy(snapshot(h))
  assert.throws(()=>h.w.atomic(()=>h.network.transfer('deposit',b.x,b.z,b),()=>{throw Error('storage unavailable')}),/storage unavailable/)
  assert.deepEqual(snapshot(h),predecessor)
  const committed=h.w.atomic(()=>h.network.transfer('deposit',b.x,b.z,b))
  assert.equal(committed.kind,'irrigate');assert(committed.amountM3>.0001)
  assert.equal(b.growth,1,'the mature bed isolates atmospheric output; no uptake')
  const receiverPort=createBedWaterPort(h.game),beforeRead=copy(snapshot(h))
  const legacy=receiverPort.receivers(),live=h.game.weather().source.sampleAt(b.x,b.z)
  assert.equal(legacy[0].evaporationM3PerSecond,.00000012*(1-live.humidity)*(1-live.rain)*(.5+live.temperature),'omitted tick retains the exact former live API')
  const now=receiverPort.receivers(h.w.data.tick)
  assert.deepEqual(legacy.map(({evaporationM3PerSecond,...r})=>r),now.map(({evaporationM3PerSecond,...r})=>r))
  assert.deepEqual(snapshot(h),beforeRead,'passive observation never rewinds or mutates cultivation or custody')
  initial=copy(snapshot(h));conserved(version,h)
 }finally{h.w.dispose()}
 const rows=[]
 for(const delay of [0,6,60]){
  const k=await open(version,copy(initial.world),copy(initial.water))
  let cold,secondCold
  try{
   // Reacquire the saved native domain before varying service delay. A
   // genuinely parked domain intentionally freezes historical water time;
   // that separate policy must not contaminate the active-clock A/B.
   k.network.tick();step(k)
   assert.equal(k.network.paused,false)
   const first=copy(basin(version,k.network.snapshot()))
   // Same fixed native world ticks, same mature resident bed and water
   // custody. Deliberately defer hydraulic servicing only; no changed
   // crop state, new inflow, synthetic weather or terrain mutation.
   for(let i=0;i<180;i++)step(k,0,0,i>=delay)
   const saved=copy(snapshot(k)),cp=basin(version,saved.water),b=k.w.data.beds[0]
   assert.equal(saved.world.tick,10621);assert.equal(cp.soil.length,1);assert.equal(cp.surfaceEvaporatedM3,0)
   assert(cp.volumes.every(v=>v===0));assert.equal(cp.soil[0][5],0);assert.equal(cp.soil[0][6],0)
   assert.deepEqual(saved.world.beds,initial.world.beds)
   // Independent native historical source already used by crops and
   // surface evaporation; same profile and exact committed hydraulic
   // sequence. No host's later service tick is consulted in this oracle.
   const cache=createCropWeatherCache(k.w.data.seed,k.w.land.climatology.recipe)
   let stored=first.soil[0][2],evaporated=first.soil[0][4]
   for(let t=first.tick+6;t<=cp.tick;t+=6){
    const src=cache.sourceAt(b.x,b.z,t);assert.equal(src.tick,t)
    const local=src.sampleAt(b.x,b.z),rate=.00000012*(1-local.humidity)*(1-local.rain)*(.5+local.temperature),amount=Math.min(stored,rate*.1)
    stored-=amount;evaporated+=amount
   }
   assert(evaporated>0)
   conserved(version,k)
   cold=await open(version,copy(saved.world),copy(saved.water))
   assert.deepEqual(snapshot(cold),saved)
   secondCold=await open(version,copy(saved.world),copy(saved.water))
   assert.deepEqual(snapshot(secondCold),saved)
   for(let i=0;i<60;i++){step(secondCold);step(cold)}
   assert.deepEqual(snapshot(cold),snapshot(secondCold))
   conserved(version,cold)
   rows.push({delay,start:first.tick,tick:cp.tick,soil:cp.soil,volumes:cp.volumes,world:saved.world,water:saved.water,continued:copy(snapshot(cold)),stored,evaporated})
  }finally{k.w.dispose();cold?.w.dispose();secondCold?.w.dispose()}
 }
 console.log('Actual retained rows',JSON.stringify({version,rows:rows.map(({delay,start,tick,soil,stored,evaporated})=>({delay,start,tick,soil,stored,evaporated}))}))
 for(const row of rows.slice(1))for(const key of ['start','tick','soil','volumes','world','water','continued'])assert.deepEqual(row[key],rows[0][key],key+' must not depend on service delay')
 for(const row of rows){assert.equal(row.soil[0][2],row.stored);assert.equal(row.soil[0][4],row.evaporated)}
 console.log('Retained native irrigation evaporation',JSON.stringify({version,hydraulic:rows[0].tick,retained:rows[0].soil[0][2],evaporated:rows[0].soil[0][4],sameAllDelays:true,coldReplay:true}))
})


test('the existing aligned historical climate has the same native soil evaporation observation as the live grid',()=>{
 const rate=v=>.00000012*(1-v.humidity)*(1-v.rain)*(.5+v.temperature),report=[]
 for(const key of [null,'regional-v1','dry-v1','wet-v1']){
  let count=0,exact=0;const max={rain:0,temperature:0,humidity:0,rate:0}
  for(const seed of [41,4172,234890,234891]){
   const recipe=key?veredasClimatology(seed,key):null
   for(const [x,z,dx,dz] of [[2.25,1.5,0,0],[17.3,-8.4,20,-20],[-150.2,301.75,-30,20],[6.761,-16.639,40,-30],[-500.125,1500.875,20,30]]){
    const live=weatherGrid(seed,x+dx,z+dz,16,recipe),historical=createCropWeatherCache(seed,recipe)
    for(const tick of [0,1,6,59,240,720,1800,3720,10440,10621,37800,54000]){
     const a=live.update(tick,x+dx,z+dz).sampleAt(x,z),b=historical.sourceAt(x,z,tick).sampleAt(x,z)
     const delta={rain:Math.abs(a.rain-b.rain),temperature:Math.abs(a.temperature-b.temperature),humidity:Math.abs(a.humidity-b.humidity),rate:Math.abs(rate(a)-rate(b))}
     count++;if(Object.values(delta).every(v=>v===0))exact++
     for(const k of Object.keys(max))max[k]=Math.max(max[k],delta[k])
     // Aligned grid interpolation permits only floating-point roundoff.
     // The actual hydraulic ledger test above still requires exact bytes.
     for(const k of ['rain','temperature','humidity'])assert(delta[k]<=4*Number.EPSILON,k)
     assert(delta.rate<=8*Number.EPSILON*.00000012*1.5)
    }
   }
  }
  assert.equal(count,240);report.push({key,count,exact,max})
 }
 console.log('Same native climate authority: live vs aligned historic',JSON.stringify(report))
})

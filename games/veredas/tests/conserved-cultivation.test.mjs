import test from 'node:test'
import assert from 'node:assert/strict'
import {farm,advanceBed} from '../src/farming.js'
import {generate} from '../src/world.js'
import {riverWetAt,riverSurfaceAt} from '../src/land.js'
import {createSurfaceWaterBed,triangleLevelAt} from '@travessia/engine/surface-basin'
import {createVesselPilot} from '../src/conserved-basin-vessel.js'
import {bedWaterId,bedWaterCapacity} from '../src/conserved-basin-soil.js'

const near=(a,b,e=1e-10)=>assert(Math.abs(a-b)<=e,`${a} != ${b}`)
const state=p=>p.receipt().stats
const account=p=>{const s=state(p);near(s.volumeM3+s.cargoM3+s.soilM3+s.evaporatedM3+s.surfaceEvaporatedM3+s.drainedM3+s.uptakeM3,s.sourceM3);near(s.totalM3,s.sourceM3)}
async function step(g,p,dx=0,dz=0){
 const w=g.world;g.update();if(w.backlog)await g.settle()
 if(!w.step(dx,dz)){await g.settle();assert(w.step(dx,dz))}
 p.tick();if(w.data.tick%60===0)g.stepWaterCultivation(p.cultivatedBeds())
 g.stepEnvironment?.()
}
async function walk(g,p,x,z){
 const w=g.world
 for(let i=0;i<1400;i++){
  const dx=x-w.player.x,dz=z-w.player.z,d=Math.hypot(dx,dz)
  if(d<.025)break
  await step(g,p,dx/d*Math.min(.035,d),dz/d*Math.min(.035,d))
 }
 assert(Math.hypot(w.player.x-x,w.player.z-z)<.06,JSON.stringify({x,z,player:w.player}))
 for(let i=0;i<30;i++)await step(g,p)
}
const riverTarget=g=>{
 const w=g.world,z=w.player.z,centre=w.land.river(z),candidates=[]
 for(let x=centre-3.4;x<centre+3.4;x+=.1){
  const ground=w.surface(x,z)
  if(Math.abs(x-w.player.x)>2.5||!ground||!riverWetAt(w.land,x,z,ground.y,g.weather().state))continue
  try{g.target(x,z);candidates.push({x,z,depth:riverSurfaceAt(w.land,x,z,g.weather().state)-ground.y})}catch{}
 }
 candidates.sort((a,b)=>b.depth-a.depth);assert(candidates.length&&candidates[0].depth>.1);return candidates[0]
}
function wetPoint(g,p){
 const w=g.world,bed=createSurfaceWaterBed({bounds:[1,5,1,6],revision:w.pages.revision,meshes:[...w.active.values()].filter(p=>!p.lod).map(p=>p.mesh)}),cp=p.snapshot().water,possible=[]
 for(let i=0;i<bed.cells.length;i++)if(cp.volumes[i]>0){
  const c=bed.cells[i],level=triangleLevelAt(c,cp.volumes[i])
  for(const a of [.025,.05,.1,.2,.4,.6,.8,.9,.95])for(const b of [.025,.05,.1,.2,.4,.6,.8,.9,.95])if(a+b<.99){
   const pt=c.points.reduce((q,r,j)=>q.map((v,k)=>v+r[k]*[a,b,1-a-b][j]),[0,0,0])
   if(level-pt[1]>.003)try{g.target(pt[0],pt[2],level-pt[1]+.04);possible.push({x:pt[0],z:pt[2],depth:level-pt[1]})}catch{}
  }
 }
 possible.sort((a,b)=>b.depth-a.depth);assert(possible.length,'no actual free wet point');return possible[0]
}
async function create(save=generate(4172,{climatologyKey:'regional-v1'}),record=null,scheduler=false){
 let pilot
 const g=await farm(save,{afterTerrainEdit:tx=>pilot.edited(tx),soilHydrationAt:(b,tick,mode)=>pilot?.hydrationAt(b,tick,mode)??0,environmentalSchedule:scheduler})
 await g.settle();pilot=createVesselPilot(g,record,{cultivation:true});pilot.tick()
 return {g,pilot}
}
test('native pit water irrigates real adjacent soil, increases actual crop growth, conserves output/custody, persists and rejects saturation',async()=>{
 const {g,pilot}=await create(),w=g.world
 let restored
 try{
  for(let i=0;i<60;i++)await step(g,pilot)
  for(const i of [0,1,2,4,5])g.gather('0:0:'+i)
  g.craft('hoe')
  // Native collider and paid-material fixture; the browser proof drives
  // the actual physical hoe animation and pointer contact instead.
  w.edit({center:w.top(3,4.5).center,mode:'dig',revision:0,workBudget:1e6});pilot.tick()
  await walk(g,pilot,3.75,3.3)
  const b=w.atomic(()=>g.till(3,3.725))
  await walk(g,pilot,5.7,3.2)
  const src=riverTarget(g),inlet=w.atomic(()=>pilot.transfer('collect',src.x,src.z));near(inlet.amountM3,.001);account(pilot)
  await walk(g,pilot,3.75,3.46)
  w.atomic(()=>g.tend(b,'sow'))
  const dryOracle=structuredClone(b)
  const dryMoisture=g.bedMoisture(b);near(dryMoisture,b.moisture)
  const point={x:3.4912500381469727,z:4.508749961853027}
  const dep=w.atomic(()=>pilot.transfer('deposit',point.x,point.z))
  assert.equal(dep.kind,'deposit');near(dep.amountM3,.001);near(state(pilot).soilM3,0);near(state(pilot).volumeM3,.001)
  assert.throws(()=>w.atomic(()=>pilot.transfer('deposit',point.x,point.z)),/Recipiente vazio/)
  for(let i=0;i<120;i++)await step(g,pilot)
  let s=state(pilot);console.log('Real crop infiltration',JSON.stringify({crop:b,baseline:dryMoisture,effective:g.bedMoisture(b),s}))
  assert(s.infiltratedM3>0);assert(s.soilM3>0);assert(s.volumeM3>0);account(pilot)
  advanceBed(w.data.seed,dryOracle,w.data.tick,w.land.climatology.recipe)
  assert(b.growth>dryOracle.growth,`growth ${b.growth} vs ${dryOracle.growth}`)
  assert(g.bedMoisture(b)>b.moisture);near(b.moisture,dryOracle.moisture)
  const wet=wetPoint(g,pilot),recap=w.atomic(()=>pilot.transfer('collect',wet.x,wet.z))
  assert.equal(recap.kind,'collect');assert(recap.amountM3>0&&recap.amountM3<.001);account(pilot)
  assert.equal(pilot.snapshot().water.receipts.length,1)
  await walk(g,pilot,5.7,3.2)
  const src2=riverTarget(g),inlet2=w.atomic(()=>pilot.transfer('collect',src2.x,src2.z))
  near(inlet2.amountM3,.001-recap.amountM3);near(pilot.cargoM3,.001)
  await walk(g,pilot,3.75,3.46)
  // Soil storage is part of the same transaction as vessel custody.
  const before=pilot.snapshot(),wBefore=w.snapshot()
  assert.throws(()=>w.atomic(()=>pilot.transfer('deposit',b.x,b.z,b),()=>{throw Error('save failed')}),/save failed/)
  assert.deepEqual(pilot.snapshot(),before);assert.deepEqual(w.snapshot(),wBefore)
  const live=w.data.beds[0]
  const direct=w.atomic(()=>pilot.transfer('deposit',live.x,live.z,live))
  assert.equal(direct.kind,'irrigate');assert(direct.amountM3>0&&direct.amountM3<=.001)
  assert(g.bedMoisture(live)>.999)
  const saturated=pilot.snapshot()
  assert.throws(()=>w.atomic(()=>pilot.transfer('deposit',live.x,live.z,live)),/Solo já está totalmente irrigado/)
  assert.deepEqual(pilot.snapshot(),saturated);account(pilot)
  const oldFlask=w.data.flask
  // Stable checkpoint without replaying any source or growing offline.
  await walk(g,pilot,18.6,3)
  assert(pilot.paused)
  const saved=w.snapshot(),water=pilot.snapshot()
  restored=await create(saved,water,true)
  assert(restored.pilot.paused);assert.deepEqual(restored.pilot.snapshot(),water)
  await walk(restored.g,restored.pilot,3.75,3.46)
  assert.equal(restored.g.world.data.flask,oldFlask)
  assert.equal(restored.pilot.snapshot().water.receipts.length,2)
  account(restored.pilot)
  // The retained soil receiver must be a valid actual bed from this save.
  const tampered=structuredClone(restored.pilot.snapshot());tampered.water.soil[0][0]='not-a-bed'
  assert.throws(()=>createVesselPilot(restored.g,tampered,{cultivation:true}),/save/)
  console.log('Native metered cultivation final',JSON.stringify({dryOracle:dryOracle.growth,plantedGrowth:b.growth,recap,inlet2,direct,water:restored.pilot.receipt().stats,bed:restored.g.world.data.beds[0],rootCapacity:bedWaterCapacity(b),id:bedWaterId(b)}))
 }finally{w.dispose();restored?.g.world.dispose()}
})

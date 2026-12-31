import test from 'node:test'
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {farm,advanceBed} from '../src/farming.js'
import {generate} from '../src/world.js'
import {createWaterNetworkPilot} from '../src/conserved-basin-network.js'
import {bedWaterCapacity} from '../src/conserved-basin-soil.js'
import {riverWetAt,riverSurfaceAt} from '../src/land.js'
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,`${a} != ${b}`)
async function open(save,record=null){
 let n
 const g=await farm(save,{environmentalSchedule:true,afterTerrainEdit:tx=>n.edited(tx),soilHydrationAt:(b,t,mode)=>n?.hydrationAt(b,t,mode)??0})
 await g.settle();n=createWaterNetworkPilot(g,record)
 return {g,n,w:g.world}
}
async function step({g,n,w},dx=0,dz=0,passive=true){
 if(passive)g.update();else w.update()
 if(w.backlog)await g.settle()
 if(!w.step(dx,dz)){await g.settle();assert(w.step(dx,dz))}
 n.tick();if(passive){if(w.data.tick%60===0)g.stepWaterCultivation(n.cultivatedBeds());g.stepEnvironment?.()}
}
async function walk(c,x,z,passive=true){
 for(let i=0;i<1500;i++){
  const dx=x-c.w.player.x,dz=z-c.w.player.z,d=Math.hypot(dx,dz)
  if(d<.025)break
  await step(c,dx/d*Math.min(.035,d),dz/d*Math.min(.035,d),passive)
 }
 for(let i=0;i<30;i++)await step(c,0,0,passive)
 assert(Math.hypot(c.w.player.x-x,c.w.player.z-z)<.08)
}
function sourcePoint(g,w){
 const z=w.player.z,centre=w.land.river(z),options=[]
 for(let x=centre-3.4;x<centre+3.4;x+=.1){
  const p=w.surface(x,z)
  if(!p||!riverWetAt(w.land,x,z,p.y,g.weather().state))continue
  try{g.target(x,z);options.push({x,z,depth:riverSurfaceAt(w.land,x,z,g.weather().state)-p.y})}catch{}
 }
 options.sort((a,b)=>b.depth-a.depth);assert(options.length);return options[0]
}
const save=c=>JSON.parse(JSON.stringify({...c.w.snapshot(),waterNetwork:c.n.snapshot()}))
function conserved(n){const s=n.balance();near(s.freeM3+s.retainedM3+s.evaporatedM3+s.drainedM3+s.uptakeM3+s.cargoM3,s.sourceM3);near(s.totalM3,s.sourceM3)}

test('measured irrigation resolves selected bed pore room at action tick, not stale passive state; denial and reopen preserve water and crop',async()=>{
 const a=await open(generate(4172,{climatologyKey:'regional-v1'}));let b,reopened
 try{
  for(let i=0;i<60;i++)await step(a)
  for(const i of [0,1,2])a.g.gather('0:0:'+i)
  a.g.craft('hoe');await walk(a,3.75,3.3)
  const bed=a.w.atomic(()=>a.g.till(3,3.725))
  await walk(a,5.7,3.2);const inlet=sourcePoint(a.g,a.w)
  near(a.w.atomic(()=>a.n.transfer('collect',inlet.x,inlet.z)).amountM3,.001)
  await walk(a,18.6,3.2);assert(!a.w.editable(bed.x,bed.z))
  const last=bed.last,departed=a.w.data.tick
  // Real native fixed ticks elapse while the bed is not resident. There
  // is no basin yet, only a carried litre; no crop is stepped offline.
  while(a.w.data.tick<10800)assert(a.w.step(0,0))
  a.n.tick();assert.equal(bed.last,last);near(a.n.cargoM3,.001)
  // Upon return the selected bed is still pending in the optional passive
  // scheduler. Deliberately defer passive service; native streaming and
  // player motion continue. The persisted state is valid, without forging
  // inventory, volume, position, geometry, or the fixed clock.
  await walk(a,3.75,3.46,false);assert(a.w.editable(bed.x,bed.z));assert.equal(bed.last,last)
  const archived=save(a)
  if(process.env.VEREDAS_STALE_IRRIGATION_FIXTURE)writeFileSync(process.env.VEREDAS_STALE_IRRIGATION_FIXTURE,JSON.stringify(archived))
  b=await open(archived,archived.waterNetwork)
  const live=b.w.data.beds[0],oracle=structuredClone(live)
  advanceBed(b.w.data.seed,oracle,b.w.data.tick,b.w.land.climatology.recipe)
  const staleRoom=bedWaterCapacity(live)*(1-live.moisture),room=bedWaterCapacity(live)*(1-oracle.moisture)
  assert(live.last<oracle.last&&staleRoom>room+.0001&&room>.000001)
  const before=save(b),oldBag=structuredClone(b.w.data.bag),oldFlask=b.w.data.flask
  // Calling outside the required atomic host cannot mutate the selected
  // bed before the guarded transfer detects the missing transaction.
  assert.throws(()=>b.n.transfer('deposit',live.x,live.z,live));assert.deepEqual(save(b),before)
  assert.throws(()=>b.w.atomic(()=>b.n.transfer('deposit',live.x,live.z,live),()=>{throw Error('storage failed')}),/storage failed/)
  assert.deepEqual(save(b),before,'failed durable write restores both selected bed clock and entire ledger')
  let stored
  const receipt=b.w.atomic(()=>b.n.transfer('deposit',live.x,live.z,live),()=>{stored=save(b)})
  assert.equal(receipt.kind,'irrigate');near(receipt.amountM3,room);near(b.n.cargoM3,.001-room);assert.deepEqual(live,oracle)
  assert.deepEqual(b.w.data.bag,oldBag);assert.equal(b.w.data.flask,oldFlask);near(b.g.bedMoisture(live),1);conserved(b.n)
  assert.deepEqual(save(b),stored)
  // A second attempt at the same fixed tick cannot consume remaining cargo
  // or add a receipt. The fully saturated target remains unchanged.
  const saturated=save(b)
  assert.throws(()=>b.w.atomic(()=>b.n.transfer('deposit',live.x,live.z,live)),/Solo já está totalmente irrigado/)
  assert.deepEqual(save(b),saturated);conserved(b.n)
  reopened=await open(stored,stored.waterNetwork)
  assert.deepEqual(reopened.n.snapshot(),stored.waterNetwork);assert.deepEqual(reopened.w.data.beds,stored.beds);assert.deepEqual(reopened.w.data.bag,stored.bag);near(reopened.n.cargoM3,.001-room);conserved(reopened.n)
  const rb=reopened.w.data.beds[0],reopenBefore=save(reopened)
  assert.throws(()=>reopened.w.atomic(()=>reopened.n.transfer('deposit',rb.x,rb.z,rb)),/Solo já está totalmente irrigado/)
  assert.deepEqual(save(reopened),reopenBefore)
  console.log('Measured irrigation clock',JSON.stringify({seed:archived.seed,departed,archivedTick:archived.tick,staleLast:last,staleMoisture:archived.beds[0].moisture,staleRoomM3:staleRoom,currentLast:oracle.last,currentMoisture:oracle.moisture,currentRoomM3:room,committedM3:receipt.amountM3,remainingCargoM3:reopened.n.cargoM3,sourceM3:reopened.n.balance().sourceM3,retainedM3:reopened.n.balance().retainedM3,reopenExact:true,storageRollbackExact:true,saturationDenied:true}))
 }finally{a.w.dispose();b?.w.dispose();reopened?.w.dispose()}
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {farm} from '../src/farming.js'
import {prepareEnvironmentalGarden} from './environment-reference.mjs'
import {createWaterNetworkPilot} from '../src/conserved-basin-network.js'
import {riverWetAt,riverSurfaceAt} from '../src/land.js'

async function open(save,water=null,{failAt=null,invalid=false}={}){
 let network,failed=false
 const reads=[]
 const game=await farm(save,{environmentalSchedule:true,afterTerrainEdit:tx=>network.edited(tx),
  soilHydrationAt(b,t,mode){
   const value=network?.hydrationAt(b,t,mode)??0
   if(mode!=='presentation'){
    reads.push({tick:t,value,last:b.last,age:b.age})
    if(!failed&&t===failAt){failed=true;if(invalid)return NaN;throw Error('temporary reservoir observation failure')}
   }
   return value
  }})
 await game.settle();network=createWaterNetworkPilot(game,water)
 return {game,network,reads,w:game.world}
}
function tick(h,dx=0,dz=0,{service=true}={}){
 assert(h.w.step(dx,dz))
 h.network.tick()
 if(service&&h.w.data.tick%60===0)h.game.stepWaterCultivation(h.network.cultivatedBeds())
 return h.game.stepEnvironment()
}
function walk(h,x,z){
 for(let i=0;i<900;i++){
  const dx=x-h.w.player.x,dz=z-h.w.player.z,d=Math.hypot(dx,dz)
  if(d<.025)break
  tick(h,dx/d*Math.min(.035,d),dz/d*Math.min(.035,d))
 }
 assert(Math.hypot(h.w.player.x-x,h.w.player.z-z)<.07)
 for(let i=0;i<30;i++)tick(h)
}
function source(h){
 const {w,game}=h,z=w.player.z,centre=w.land.river(z),options=[]
 for(let x=centre-3.4;x<centre+3.4;x+=.1){
  const p=w.surface(x,z)
  if(!p||!riverWetAt(w.land,x,z,p.y,game.weather().state))continue
  try{game.target(x,z);options.push({x,z,depth:riverSurfaceAt(w.land,x,z,game.weather().state)-p.y})}catch{}
 }
 options.sort((a,b)=>b.depth-a.depth)
 assert(options[0]?.depth>.1)
 return options[0]
}
const id=b=>'bed/'+b.x+','+b.z
const saved=h=>({world:h.w.snapshot(),water:h.network.snapshot()})
const bed=h=>h.w.data.beds[0]
const sameBed=(a,b)=>assert.equal(JSON.stringify(a),JSON.stringify(b))

test('passive failure preserves owner clock through save/reopen; explicit native catch-up resumes same owner without recreating water history',async()=>{
 const initial=await prepareEnvironmentalGarden({single:true}),good=await open(initial),faulty=await open(initial,null,{failAt:120,invalid:true})
 let restored
 try{
  // Actual empty network returns zero: this is not a synthetic historical
  // hydration source, only a fault injected at the existing observation port.
  for(let i=0;i<60;i++){tick(good);tick(faulty)}
  assert.equal(bed(faulty).last,60)
  assert.equal(bed(faulty).age,0)
  assert.equal(faulty.game.environmentReceipt().failures.length,1)
  const cp=saved(faulty)
  assert.deepEqual(cp.world.environmentalSchedule.failed,[id(bed(faulty))])
  restored=await open(JSON.parse(JSON.stringify(cp.world)),cp.water)
  assert.equal(JSON.stringify(restored.w.snapshot()),JSON.stringify(cp.world))
  restored.game.stepEnvironment() // register existing resident owner
  assert.deepEqual(restored.w.snapshot().environmentalSchedule.failed,[id(bed(restored))])
  for(let i=0;i<120;i++){tick(good);tick(restored)}
  assert.equal(bed(restored).last,60,'quarantine is not automatically retried')
  restored.game.stepWaterCultivation([bed(restored)])
  sameBed(bed(good),bed(restored))
  assert.deepEqual(restored.w.snapshot().environmentalSchedule.failed,[])
  for(let i=0;i<60;i++){tick(good);tick(restored)}
  sameBed(bed(good),bed(restored))
  assert.equal(bed(restored).age,4)
  assert.equal(restored.network.snapshot(),null)
  console.log('Native empty reservoir recovery',JSON.stringify({age:bed(restored).age,last:bed(restored).last,growth:bed(restored).growth}))
 }finally{good.w.dispose();faulty.w.dispose();restored?.w.dispose()}
})

test('actual retained river water: failed observation at current native tick can retry without losing growth or spending a second litre',async()=>{
 const initial=await prepareEnvironmentalGarden({single:true}),setup=await open(initial)
 let good,bad
 try{
  walk(setup,5.7,3.2)
  const src=source(setup),water=setup.w.atomic(()=>setup.network.transfer('collect',src.x,src.z))
  assert.equal(water.amountM3,.001)
  walk(setup,3.1,2.3)
  const b=bed(setup)
  assert(b.planted&&b.growth<1)
  const irrigation=setup.w.atomic(()=>setup.network.transfer('deposit',b.x,b.z,b))
  assert.equal(irrigation.kind,'irrigate');assert(irrigation.amountM3>0)
  const cp=saved(setup),target=Math.floor(cp.world.tick/60)*60+60
  good=await open(cp.world,cp.water);bad=await open(cp.world,cp.water,{failAt:target})
  while(good.w.data.tick<target-1){tick(good);tick(bad)}
  // Current native service deliberately uses the passive path first on both
  // arms to isolate its owner admission. Real soil and weather stay intact.
  const before=structuredClone(bed(bad))
  tick(good,0,0,{service:false});tick(bad,0,0,{service:false})
  assert.equal(good.w.data.tick,target);assert.equal(bad.w.data.tick,target)
  const observation=bad.reads.find(r=>r.tick===target)
  assert(observation?.value>0,'native retained water must be an actual positive observation at the rejected tick')
  sameBed(bed(bad),before)
  assert.deepEqual(bad.w.snapshot().environmentalSchedule.failed,[id(bed(bad))])
  const conserved=bad.network.snapshot()
  bad.game.stepWaterCultivation(bad.network.cultivatedBeds())
  sameBed(bed(good),bed(bad))
  assert.deepEqual(bad.network.snapshot(),conserved)
  assert.deepEqual(bad.w.snapshot().environmentalSchedule.failed,[])
  assert.equal(bad.network.balance().sourceM3,.001)
  for(let i=0;i<60;i++){tick(good);tick(bad)}
  sameBed(bed(good),bed(bad))
  assert.deepEqual(bad.network.snapshot(),good.network.snapshot())
  console.log('Native measured hydration recovery',JSON.stringify({target,retained:observation.value,growth:bed(bad).growth,age:bed(bad).age,sourceM3:bad.network.balance().sourceM3}))
 }finally{setup.w.dispose();good?.w.dispose();bad?.w.dispose()}
})

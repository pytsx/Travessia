import test from 'node:test'
import assert from 'node:assert/strict'
import {farm} from '../src/farming.js'
import {generate} from '../src/world.js'
import {landscape,water} from '../src/land.js'
import {veredasGenesis} from '../src/genesis.js'
import {nativeDryFootprint} from '../src/dry-footprint.js'
import {regionalGenesis} from '@travessia/engine/world-genesis'

const seed=1,climatologyKey='regional-v1',at={x:14.25,z:0}
const json=x=>JSON.parse(JSON.stringify(x))
const near=(a,b,tolerance=1e-12)=>assert(Math.abs(a-b)<tolerance,JSON.stringify({a,b,tolerance}))
async function step(g,dx=0,dz=0){
 const w=g.world
 g.update()
 if(w.backlog)await g.settle()
 if(!w.step(dx,dz)){await g.settle();assert(w.step(dx,dz),'Native step unavailable')}
 g.weather()
}
async function go(g,x,z){
 const w=g.world
 let last=Infinity,stuck=0
 for(let k=0;k<1000;k++){
  const dx=x-w.player.x,dz=z-w.player.z,d=Math.hypot(dx,dz)
  if(d<.065){await g.settle();return}
  const f=Math.min(.052,d)/d
  await step(g,dx*f,dz*f)
  stuck=d>=last-.002?stuck+1:0;last=d
  assert(stuck<=60,'Actual native route blocked')
 }
 assert.fail('Actual native route not completed')
}
function footprint(w){
 const {x,z}=at,p=w.surface(x,z),top=w.top(x,z)
 assert(p&&top)
 assert.deepEqual(top.center,[19,4,0])
 assert(nativeDryFootprint(w,{x,z,halfX:.62,halfZ:.62},.04))
 assert(!w.entities().some(q=>Math.hypot(q.x-x,q.z-z)<.62+(q.kind==='tree'?.25:.09)))
 const ys=[]
 for(let i=0;i<=10;i++)for(let j=0;j<=10;j++){
  const hit=w.surface(x-.62+1.24*i/10,z-.62+1.24*j/10)
  assert(hit,'native crop support absent')
  ys.push(hit.y)
 }
 const gap=Math.max(...ys.map(v=>Math.abs(v-p.y)))
 assert(gap<.10,'fixture must not reproduce unsupported crop defect')
 assert(Math.min(...ys)>water+.12,'no wet footprint')
 return {top:top.material,center:top.center,y:p.y,samples:ys.length,gap,range:Math.max(...ys)-Math.min(...ys)}
}
test('native historical sediment changes an actual supported Veredas crop substrate and growth, same climate and fixed tick, exact reopen',async()=>{
 const plain=landscape(seed,climatologyKey,false),aged=landscape(seed,climatologyKey,true),{x,z}=at
 assert.deepEqual(plain.climatology.recipe,aged.climatology.recipe)
 assert.equal(plain.materialAt(x,z),1)
 assert.equal(aged.materialAt(x,z),0)
 const native=aged.history.sampleAt(x,z)
 // Exact same settings as the admitted v4 valleyHistory implementation.
 // This erosion-only engine oracle is deliberately not a modified game
 // recipe, save migration, or pretend third playable world.
 const common={seed,climate:plain.climatology,heightAt:plain.heightAt,cells:64,step:1.5,
   protectedAt:(x,z)=>Math.hypot(x-3,z-3)<7,
   waterAt:(x,z)=>plain.margin(x,z)<1&&plain.heightAt(x,z)<water?1:0}
 const reproduced=regionalGenesis({...common,recipe:veredasGenesis}).sampleAt(x,z)
 const noErosion=regionalGenesis({...common,recipe:{...veredasGenesis,erosion:0}}).sampleAt(x,z)
 assert.deepEqual(reproduced,native)
 assert.equal(native.rock,noErosion.rock)
 assert(native.sediment>.045&&plain.margin(x,z)<5&&plain.margin(x,z)>=1.14)
 assert.equal(noErosion.sediment,0);assert.equal(noErosion.wear,0);assert.equal(noErosion.delta,0)
 assert(native.wear>0&&native.delta>0&&native.soil>noErosion.soil)
 assert(plain.heightAt(x,z)>water+.06&&aged.heightAt(x,z)>water+.06,'not the altitude/riparian default sand branch')
 assert(native.rock+native.wear<.68,'not the scree branch')
 let games=[await farm(generate(seed,{climatologyKey})),await farm(generate(seed,{genesis:true}))]
 try{
  for(const g of games){
   await g.settle()
   for(const i of [0,1,2,4,5])g.gather('0:0:'+i)
   g.craft('hoe')
   // The native KCC actually crosses the region/river from the ordinary
   // starter position; no teleport or synthetic inventory injection.
   await go(g,3,0);await go(g,13,0)
   assert(g.world.player.grounded&&g.world.player.x>12.9)
  }
  const start=Math.ceil(Math.max(...games.map(g=>g.world.data.tick))/60)*60+60,receipts=[],beds=[]
  for(const g of games){
   while(g.world.data.tick<start)await step(g)
   g.update()
   const f=footprint(g.world);receipts.push(f)
   const seeds=g.world.data.bag.seed,bed=g.world.atomic(()=>g.till(x,z))
   g.world.atomic(()=>g.tend(bed,'sow'))
   assert.equal(g.world.data.bag.seed,seeds-1)
   assert.equal(bed.material,f.top)
   beds.push(bed)
  }
  assert.deepEqual(receipts.map(q=>q.top),['dry-loam','river-sand'])
  assert.equal(beds[0].last,start);assert.equal(beds[1].last,start)
  assert.equal(beds[0].moisture,beds[1].moisture)
  for(let i=0;i<360;i++)for(const g of games)await step(g)
  for(const g of games)g.update()
  const before=games.map(g=>g.world.snapshot())
  const [a,b]=before.map(s=>s.beds[0])
  assert.equal(a.last,b.last);assert.equal(a.age,6);assert.equal(b.age,6)
  assert.equal(a.moisture,b.moisture)
  assert(a.growth>0&&b.growth>0&&a.growth<1&&b.growth<1)
  near(b.growth/a.growth,.38)
  near(b.quality/a.quality,.38)
  const continuous=[]
  for(let i=0;i<180;i++)for(const g of games)await step(g)
  for(const g of games){g.update();continuous.push(g.world.snapshot())}
  for(const g of games)g.world.dispose()
  games=[]
  for(const snapshot of before)games.push(await farm(json(snapshot)))
  for(const [i,g] of games.entries()){
   await g.settle()
   const snapshot=g.world.snapshot()
   for(const key of ['beds','bag','matter','removed','recipe','climatology','tick'])assert.deepEqual(snapshot[key],before[i][key],key)
   const f=footprint(g.world);assert.deepEqual(f,receipts[i])
  }
  for(let i=0;i<180;i++)for(const g of games)await step(g)
  for(const [i,g] of games.entries()){
   g.update();const snapshot=g.world.snapshot()
   for(const key of ['beds','bag','matter','removed','recipe','climatology','tick'])assert.deepEqual(snapshot[key],continuous[i][key],key)
  }
  console.log('GE53_NATIVE_EROSION_FARM',JSON.stringify({
   seed,x,z,erosionOracle:{actual:{wear:native.wear,sediment:native.sediment,delta:native.delta,soil:native.soil},off:{wear:noErosion.wear,sediment:noErosion.sediment,delta:noErosion.delta,soil:noErosion.soil},constantRock:native.rock},
   receipts,start,comparison:{tick:before[0].tick,moisture:a.moisture,age:a.age,loamGrowth:a.growth,sandGrowth:b.growth,ratio:b.growth/a.growth,loamQuality:a.quality,sandQuality:b.quality},
   reopenReplayExact:true,replayTick:continuous[0].tick
  }))
 }finally{for(const g of games)g.world.dispose()}
})

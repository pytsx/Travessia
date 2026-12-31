import test from 'node:test'
import assert from 'node:assert/strict'
import {farm,advanceBed} from '../src/farming.js'
import {prepareEnvironmentalGarden,environmentSeed as seed} from './environment-reference.mjs'
import {expectedCropMaturity} from './crop-timing.mjs'
const strip=save=>{const {environmentalSchedule,...state}=save;return state}
test('real Veredas opt-in garden batches 15 existing physical beds, exact owner climate and save/reload',async()=>{
 const initial=await prepareEnvironmentalGarden(),baseline=await farm(initial),pilot=await farm(initial,{environmentalSchedule:true})
 let restored
 try{
  await baseline.settle();await pilot.settle();baseline.update();pilot.update()
  const receipts=[]
  let stale
  for(let n=0;n<120;n++){
   assert(baseline.world.step(0,0));assert(pilot.world.step(0,0))
   baseline.update();pilot.stepEnvironment()
   const r=pilot.environmentReceipt()
   if(r&&receipts.at(-1)?.epoch!==r.epoch)receipts.push(r)
   assert(r?.visited<=10)
   // On one boundary at least one of the 15 remains pending. Select its
   // true world identity and verify immediate, paid native interaction.
   if(n===59){
    const a=baseline.world.data.beds,b=pilot.world.data.beds
    stale=b.findIndex((v,i)=>v.last<a[i].last)
    assert(stale>=0,'at least one physical crop is waiting for its own batch')
    const rb=baseline.world.atomic(()=>baseline.tend(a[stale],'sow'))
    const rp=pilot.world.atomic(()=>pilot.tend(b[stale]))
    assert.equal(rb,undefined);assert.deepEqual(rp,{action:'sow'})
    assert.deepEqual(a[stale],b[stale]);assert.deepEqual(baseline.world.data.bag,pilot.world.data.bag)
   }
  }
  assert(receipts.some(r=>r.visited===10)&&receipts.some(r=>r.visited===5))
  for(const r of receipts)assert(r.ids.every(id=>id.startsWith('bed/')))
  const checkpoint=pilot.world.snapshot()
  for(const b of checkpoint.beds){
   const replay=structuredClone(baseline.world.data.beds.find(v=>v.x===b.x&&v.z===b.z))
   // Compare at a shared tick by reading the actual climate history, not
   // by expecting all passive owners to visually update on the same frame.
   const actual=structuredClone(b);advanceBed(seed,actual,checkpoint.tick,checkpoint.climatology)
   assert.deepEqual(actual,replay)
  }
  restored=await farm(JSON.parse(JSON.stringify(checkpoint)))
  await restored.settle()
  assert.deepEqual(restored.world.snapshot(),checkpoint)
  for(let i=0;i<60;i++){
   assert(pilot.world.step(0,0));assert(restored.world.step(0,0))
   pilot.stepEnvironment();restored.stepEnvironment()
   if(i%6===0&&pilot.environmentReceipt()&&restored.environmentReceipt())assert.deepEqual(pilot.environmentReceipt(),restored.environmentReceipt())
  }
  assert.deepEqual(restored.world.snapshot(),pilot.world.snapshot())
  assert.deepEqual(strip(pilot.world.snapshot()).matter,initial.matter)
 }finally{restored?.world.dispose();baseline.world.dispose();pilot.world.dispose()}
})
test('stale passively displayed plant cannot delay or duplicate actual harvest at the same native simulation tick',async()=>{
 const initial=await prepareEnvironmentalGarden({single:true}),baseline=await farm(initial),pilot=await farm(initial,{environmentalSchedule:true})
 try{
  await baseline.settle();await pilot.settle();baseline.update();pilot.update()
  const forecast=expectedCropMaturity(seed,initial.beds[0],initial.climatology)
  // Exercise the native KCC clock to exactly the predicted rate. The
  // second host deliberately misses passive updates, simulating backlog;
  // it must still use exact existing history on the chosen active target.
  while(baseline.world.data.tick<forecast.tick){
   assert(baseline.world.step(0,0));assert(pilot.world.step(0,0))
   baseline.update()
  }
  const a=baseline.world.data.beds[0],b=pilot.world.data.beds[0]
  assert.equal(a.growth,1);assert(b.growth<1)
  const expected=baseline.world.atomic(()=>baseline.tend(a,'harvest'))
  const actual=pilot.world.atomic(()=>pilot.tend(b))
  assert.deepEqual(actual,{action:'harvest',yield:expected})
  assert.deepEqual(a,b);assert.deepEqual(baseline.world.data.bag,pilot.world.data.bag)
  assert.equal(pilot.world.data.harvests,1)
  assert.equal(pilot.world.data.grain,expected)
 }finally{baseline.world.dispose();pilot.world.dispose()}
})

// A browser frame advances native fixed ticks after its passive garden update.
// The click at the exact maturity boundary must use the live bed, not the
// operation implied by its previous rendered growth. No scheduler is needed.
test('ordinary garden click catches up before choosing harvest and preserves paid state on reopen',async()=>{
 const initial=await prepareEnvironmentalGarden({single:true}),g=await farm(initial),w=g.world
 try{
  await g.settle();g.update()
  const b=w.data.beds[0],forecast=expectedCropMaturity(seed,b,initial.climatology)
  while(w.data.tick<forecast.tick-1){assert(w.step(0,0));g.update()}
  assert(b.growth<1&&forecast.bed.growth===1)
  // No presentation update between this tick and the click.
  assert(w.step(0,0));assert.equal(w.data.tick,forecast.tick)
  const before=w.snapshot();assert.equal(b.last,forecast.tick-60)
  assert.throws(()=>w.atomic(()=>g.tend(b),()=>{throw Error('disk failure')}),/disk failure/)
  assert.deepEqual(w.snapshot(),before)
  const result=w.atomic(()=>g.tend(b))
  assert.equal(result.action,'harvest');assert(result.yield>0)
  assert.equal(w.data.bag.seed,before.bag.seed+2)
  assert.equal(w.data.bag.grain,result.yield);assert.equal(w.data.harvests,1)
  const after=w.snapshot()
  assert.throws(()=>w.atomic(()=>g.tend(b,'harvest')),/Aguarde/)
  assert.deepEqual(w.snapshot(),after)
  const fresh=await farm(after)
  try{
   await fresh.settle();assert.deepEqual(fresh.world.snapshot(),after)
   assert.deepEqual(fresh.world.atomic(()=>fresh.tend(fresh.world.data.beds[0])),{action:'sow'})
   assert.equal(fresh.world.data.bag.seed,before.bag.seed+1)
   assert.equal(fresh.world.data.harvests,1)
  }finally{fresh.world.dispose()}
 }finally{w.dispose()}
})

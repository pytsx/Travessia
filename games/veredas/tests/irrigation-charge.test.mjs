import test from 'node:test'
import assert from 'node:assert/strict'
import {farm} from '../src/farming.js'
import {generate} from '../src/world.js'
test('actual river charge cannot be spent twice on a saturated crop; natural drying permits rewatering and save rollback',async()=>{
 const game=await farm(generate(4172,{climatologyKey:'regional-v1'})),w=game.world
 try{
  await game.settle()
  for(const i of [0,1,2,4,5])game.gather('0:0:'+i)
  game.craft('hoe')
  const bed=game.till(3,1.5);game.tend(bed,'sow')
  for(let i=0;i<80&&w.player.x<4.85;i++)assert(w.step(.04,0))
  await game.settle();w.atomic(()=>game.refill());assert.equal(w.data.flask,3)
  for(let i=0;i<80&&w.player.x>3.4;i++)assert(w.step(-.04,0))
  await game.settle()
  const before=w.snapshot();assert(bed.moisture<1&&bed.planted)
  // First real irrigation uses exactly one charge. Same crop tick replay
  // would previously spend another charge with a byte-identical bed.
  w.atomic(()=>game.tend(bed,'water'))
  assert.equal(bed.moisture,1);assert.equal(w.data.flask,2)
  const saturated=w.snapshot()
  assert.throws(()=>w.atomic(()=>game.tend(bed,'water')),/totalmente irrigado/)
  assert.deepEqual(w.snapshot(),saturated)
  const fresh=await farm(JSON.parse(JSON.stringify(saturated)))
  try{
   await fresh.settle();assert.deepEqual(fresh.world.snapshot(),saturated)
   assert.throws(()=>fresh.world.atomic(()=>fresh.tend(fresh.world.data.beds[0],'water')),/totalmente irrigado/)
   assert.deepEqual(fresh.world.snapshot(),saturated)
  }finally{fresh.world.dispose()}
  // Actual fixed world ticks + resident climate update. No forced state,
  // synthetic drying, crop material or flask-capacity changes.
  const boundary=Math.floor(w.data.tick/60)*60+60
  while(w.data.tick<boundary){assert(w.step(0,0));game.update()}
  assert(bed.moisture<1&&bed.growth<1)
  const drained=w.snapshot()
  assert.throws(()=>w.atomic(()=>game.tend(bed,'water'),()=>{throw Error('disk failure')}),/disk failure/)
  assert.deepEqual(w.snapshot(),drained)
  w.atomic(()=>game.tend(bed,'water'))
  assert.equal(bed.moisture,1);assert.equal(w.data.flask,1)
  console.log(JSON.stringify({first:{tick:saturated.tick,prior:before.beds[0].moisture,after:saturated.beds[0].moisture,flask:saturated.flask},
    rejectedUnchanged:true,reopened:true,drained:{tick:drained.tick,moisture:drained.beds[0].moisture,growth:drained.beds[0].growth},after:{flask:w.data.flask,moisture:bed.moisture}}))
 }finally{w.dispose()}
})

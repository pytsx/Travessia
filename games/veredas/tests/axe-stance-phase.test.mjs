import test from 'node:test'
import assert from 'node:assert/strict'
import {farm} from '../src/farming.js'
import {generate} from '../src/world.js'
import {groundToolAuthority} from '../src/ground-tool-action.js'

// The first pose is the actual CI journey's measured player snapshot at
// tick2709. Replay it with the same seed/resources and live KCC/wood solver
// from that recorded save origin; no assigned pose during simulation.
const bad={x:1.5063297696613793,y:3.616828120702557,z:1.2407909466480938}
const lateral={x:1.65,y:3.612,z:1.265}
const clock=2709
async function trial(save,origin,tick){
 const work=groundToolAuthority(),g=await farm({...save,tick:clock,player:{...origin,vy:0,grounded:true}},{posedWoodContact:true,authorizeToolFor:(tool,s)=>tool==='axe'||s&&work.supports(tool,s)?work.authorizeTool:undefined}),w=g.world
 try{
  await g.settle()
  for(let i=clock;i<tick;i++)assert(w.step(0,0))
  const before=w.snapshot(),tree=w.entities().find(q=>q.id==='0:0:3')
  assert(work.previewTree(g,tree.id).ok)
  let paid=0
  assert(work.startTree(g,tree,id=>{paid++;return w.atomic(()=>g.gather(id,'axe'))}))
  for(let i=0;i<108;i++){
   assert(w.step(0,0));work.advance('axe')
   if(!work.record.committed){assert.deepEqual(w.data.bag,before.bag);assert(!w.removed.has(tree.id))}
  }
  const record=work.record
  assert.equal(record.finishReason,'complete');assert.equal(record.finishTick-record.startTick,108)
  assert.deepEqual(w.pages.snapshot(),before.matter)
  if(record.committed){
   assert.equal(paid,1);assert.equal(w.data.bag.wood,4);assert(w.removed.has(tree.id))
   assert.equal(record.contact.event.id,tree.id);assert.deepEqual(record.contact.target,record.contact.event.contactPoint)
   assert(record.contact.tick-record.startTick>=44&&record.contact.tick-record.startTick<=81)
  }else{
   assert.equal(paid,0);assert.equal(record.contact,null);assert.equal(work.impact,null)
   assert.deepEqual(w.data.bag,before.bag);assert.deepEqual(w.snapshot().removed,before.removed)
  }
  return {tick,committed:record.committed,contact:record.contact?.tick}
 }finally{w.dispose()}
}

test('recorded near-trunk stance can physically miss after positive preview; lateral fixture stance stays paid across phase samples',async()=>{
 const g=await farm(generate(4172,{climatologyKey:'regional-v1'})),w=g.world
 let save
 try{
  await g.settle();for(let i=0;i<60;i++)assert(w.step(0,0))
  for(const i of [0,1,2,4,5])g.gather('0:0:'+i)
  for(const tool of ['axe','hoe','pick'])g.craft(tool)
  save=w.snapshot()
 }finally{w.dispose()}
 // Control: same legal anatomy, authentic native contact gate must refuse
 // a genuinely missed moving trunk, not invent a receipt after planning.
 const miss=await trial(save,bad,2826)
 assert(!miss.committed)
 const rows=[]
 for(const tick of [2790,2808,2826,2835,2844,2853,2862,2880,2916])rows.push(await trial(save,lateral,tick))
 assert(rows.every(r=>r.committed))
 console.log('AXE PHASE ORACLE',JSON.stringify({miss,rows}))
})

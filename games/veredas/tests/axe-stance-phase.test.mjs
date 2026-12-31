import test from 'node:test'
import assert from 'node:assert/strict'
import {farm,weatherGrid,woodWindForecast} from '../src/farming.js'
import {bindVeredasWoodContact,veredasWoodContact} from '../src/tree-wood-contact.js'
import {generate} from '../src/world.js'
import {groundToolAuthority} from '../src/ground-tool-action.js'

// The first pose is the actual CI journey's measured player snapshot at
// tick2709. Replay it with the same seed/resources and live KCC/wood solver
// from that recorded save origin; no assigned pose during simulation.
const bad={x:1.5063297696613793,y:3.616828120702557,z:1.2407909466480938}
const lateral={x:1.65,y:3.612,z:1.265}
const clock=2709
async function trial(save,origin,tick,{legacy=false,start=clock,id='0:0:3',reopen=false}={}){
 const work=groundToolAuthority(),g=await farm({...save,tick:start,player:{...origin,vy:0,grounded:true}},{posedWoodContact:!legacy,authorizeToolFor:(tool,s)=>tool==='axe'||s&&work.supports(tool,s)?work.authorizeTool:undefined}),w=g.world
 try{
  if(legacy)bindVeredasWoodContact(w,()=>g.weather().state.wind)
  await g.settle()
  for(let i=start;i<tick;i++)assert(w.step(0,0))
  const before=w.snapshot(),tree=w.entities().find(q=>q.id===id)
  assert(tree)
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
   assert.equal(paid,1);assert.equal(w.data.bag.wood,(before.bag.wood??0)+4);assert(w.removed.has(tree.id))
   assert.equal(record.contact.event.id,tree.id);assert.deepEqual(record.contact.target,record.contact.event.contactPoint)
   assert(record.contact.tick-record.startTick>=44&&record.contact.tick-record.startTick<=81)
   if(reopen){
    const paidSave=w.snapshot()
    await w.settle({x:-90,z:58});await w.settle()
    assert(!w.entities().some(q=>q.id===id))
    const resumed=await farm(JSON.parse(JSON.stringify(paidSave)),{posedWoodContact:true})
    try{await resumed.settle();assert.deepEqual(resumed.world.data.bag,paidSave.bag)
      assert(!resumed.world.entities().some(q=>q.id===id));assert.deepEqual(resumed.world.snapshot().matter,paidSave.matter)
    }finally{resumed.world.dispose()}
   }
  }else{
   assert.equal(paid,0);assert.equal(record.contact,null);assert.equal(work.impact,null)
   assert.deepEqual(w.data.bag,before.bag);assert.deepEqual(w.snapshot().removed,before.removed)
  }
  return {tick,committed:record.committed,contact:record.contact?.tick,target:record.target}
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
 const miss=await trial(save,bad,2826,{legacy:true})
 assert(!miss.committed)
 const corrected=await trial(save,bad,2826)
 assert(corrected.committed);assert.equal(corrected.contact,2892)
 const rows=[]
 for(const tick of [2790,2808,2826,2835,2844,2853,2862,2880,2916])rows.push(await trial(save,lateral,tick))
 assert(rows.every(r=>r.committed))
 console.log('AXE PHASE ORACLE',JSON.stringify({miss,corrected,rows}))
})


// Source: real CI #486 journey (last measured stance tick6570, dispatch at
// 6624, full duration unpaid); the original C6 CI paid in the earlier
// temporal phase at receipt 6624. Terrain edits are far from this tree.
// Recreate the actual seed/region and resources without teleport during work.
test('wind forecast removes the exact west-tree phase miss and preserves native receipt and streamed save',async()=>{
 const save={...generate(4172,{climatologyKey:'regional-v1'}),
  removed:['-1:0:2','-1:0:5','0:0:0','0:0:1','0:0:2','0:0:3','0:0:4','0:0:5'],
  bag:{twig:3,stone:8,seed:3,axe:1,hoe:1,pick:1,wood:4}}
 const id='-1:0:0',origin={x:-2.3558252567429037,y:3.7262684176163745,z:2.266857017558616}
 const legacy=await trial(save,origin,6624,{legacy:true,start:6570,id})
 assert(!legacy.committed);assert.deepEqual(legacy.target,{x:-2.759225817603156,y:4.994034500525162,z:2.2402251498910863})
 const corrected=await trial(save,origin,6624,{start:6570,id,reopen:true})
 assert(corrected.committed);assert.equal(corrected.contact,6694)
 const prior=await trial(save,{x:-2.355906509796669,y:3.7263159254777563,z:2.266770862732},6561,{start:6507,id})
 assert(prior.committed);assert.equal(prior.contact,6624)
 console.log('WEST TREE FORECAST',JSON.stringify({legacy,corrected,prior}))
})

test('bounded wood forecast matches the same aligned climate across weather changes, accepts reverse queries and leaves live clock intact',()=>{
 const {climatology}=generate(4172,{climatologyKey:'regional-v1'}),x=-2.35,z=2.27
 for(const tick of [1800,3300,6561,6624]){
  const grid=weatherGrid(4172,0,0,16,climatology)
  grid.update(tick,x,z);const before=structuredClone(grid.state)
  const read=woodWindForecast({seed:4172,climatology,originX:0,originZ:0,x,z,tick})
  assert.deepEqual(grid.state,before,'forecast must not advance live climate')
  const expected=[]
  for(let i=0;i<=108;i++){grid.update(tick+i,x,z);expected.push(grid.state.wind)}
  for(let i=108;i>=0;i--)assert.equal(read(tick+i),expected[i])
  assert.throws(()=>read(tick-1),/fora do golpe/)
  assert.throws(()=>read(tick+109),/fora do golpe/)
 }
 assert.throws(()=>woodWindForecast({seed:4172,climatology,originX:0,originZ:0,x:NaN,z,tick:0}),/inválida/)
})


test('invalid future wind fails closed and a predicted tick never supplies a later live contact',async()=>{
 const save={...generate(4172,{climatologyKey:'regional-v1'}),removed:['0:0:0','0:0:1','0:0:2','0:0:4','0:0:5'],
  bag:{twig:3,stone:2,seed:3,axe:1,hoe:1,pick:1},tick:clock,player:{...lateral,vy:0,grounded:true}}
 const work=groundToolAuthority(),g=await farm(save,{authorizeToolFor:(tool,s)=>tool==='axe'||s&&work.supports(tool,s)?work.authorizeTool:undefined}),w=g.world
 try{
  await g.settle()
  for(let i=0;i<81;i++)assert(w.step(0,0))
  let valid=false,reads=[]
  bindVeredasWoodContact(w,t=>{
   const live=t===w.data.tick;reads.push({tick:t,live})
   return live?g.weather().state.wind:valid?1:NaN
  })
  const tree=w.entities().find(q=>q.id==='0:0:3'),before=w.snapshot()
  assert.equal(work.previewTree(g,tree.id).ok,false)
  assert.throws(()=>work.startTree(g,tree,()=>assert.fail('invalid forecast cannot pay')))
  assert(!work.active);assert.equal(work.record,null);assert.deepEqual(w.snapshot(),before)
  valid=true
  const wood=veredasWoodContact(w),future=w.data.tick+1,from={x:tree.x+.7,y:tree.y+1.35,z:tree.z},to={...from,x:tree.x+.18}
  wood.trace(from,to,.02,future)
  assert.deepEqual(reads.at(-1),{tick:future,live:false})
  assert(w.step(0,0));wood.trace(from,to,.02)
  assert.deepEqual(reads.at(-1),{tick:future,live:true},'fresh authoritative wind at same tick')
 }finally{w.dispose()}
})

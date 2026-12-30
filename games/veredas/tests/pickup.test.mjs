import test from 'node:test'
import assert from 'node:assert/strict'
import {farm} from '../src/farming.js'
import {pickupAuthority} from '../src/pickup-action.js'

async function ready(){
 const pickup=pickupAuthority(),g=await farm(undefined,{authorizePickup:pickup.authorize}),w=g.world
 await g.settle()
 for(let i=0;i<60;i++)w.step(0,0)
 return {g,w,pickup}
}
const item=(w,id)=>w.entities().find(q=>q.id===id)
function tick(w,pickup,tool='hand'){
 const move=pickup.movement()
 assert(w.step(move?.dx??0,move?.dz??0))
 return pickup.advance(tool)
}
function settleAt(w,x,z){
 for(let i=0;i<200;i++){
  const d=Math.hypot(x-w.player.x,z-w.player.z)
  if(d<.004)break
  const n=Math.min(.03,d)
  assert(w.step((x-w.player.x)*n/d,(z-w.player.z)*n/d))
 }
 for(let i=0;i<12;i++)assert(w.step(0,0))
}
function collect(g,w,pickup,id,save=()=>{}){
 let receipts=0
 assert(pickup.start(g,item(w,id),'hand',id=>{receipts++;return w.atomic(()=>g.gather(id,'hand'),save)}))
 assert.equal(pickup.start(g,item(w,id),'hand',()=>assert.fail()),false)
 const before=w.snapshot();let contact=null,frames=0
 for(let i=0;i<300&&pickup.active;i++){
  tick(w,pickup)
  const r=pickup.record
  if(r.startTick!=null)frames++
  if(!r.contact){assert(!w.removed.has(id));assert.deepEqual(w.data.bag,before.bag)}
  else if(!contact){contact=r.contact;assert(r.committed);assert(w.removed.has(id))}
 }
 assert.equal(pickup.active,false)
 assert.equal(pickup.record.finishReason,'complete')
 assert(contact&&contact.event.id===id&&contact.event.contactPoint)
 assert(contact.phase>=.12&&contact.phase<=.8)
 assert.equal(pickup.record.finishTick-pickup.record.startTick,108)
 assert.equal(receipts,1);assert(frames>0)
 assert.deepEqual(w.pages.snapshot(),before.matter)
 return pickup.record
}
test('real Veredas pickup uses the KCC, authored palm and one paid receipt on two consecutive items',async()=>{
 const {g,w,pickup}=await ready()
 try{
  const before=w.snapshot()
  assert.throws(()=>g.gather('0:0:0','hand'),/não autorizada/)
  const a=collect(g,w,pickup,'0:0:0'),b=collect(g,w,pickup,'0:0:1')
  assert(a.startTick>a.requestedTick&&b.startTick>b.requestedTick)
  assert(Math.hypot(w.player.x-before.player.x,w.player.z-before.player.z)>.3)
  assert.deepEqual(w.data.bag,{twig:3,stone:3})
  assert.deepEqual(w.snapshot().removed,['0:0:0','0:0:1'])
  assert.throws(()=>g.gather('0:0:0','hand'),/Fora de alcance/)
  const next=await farm(w.snapshot());try{await next.settle();assert.deepEqual(next.world.data.bag,w.data.bag);assert(!item(next.world,'0:0:0')&&!item(next.world,'0:0:1'))}finally{next.world.dispose()}
 }finally{w.dispose()}
})
test('all five starting pickups reach actual resources with no terrain or inventory cheat',async()=>{
 const {g,w,pickup}=await ready()
 try{
  for(const i of [0,1,2,4,5]){
   settleAt(w,3,3)
   const r=collect(g,w,pickup,'0:0:'+i)
   assert(r.reach<.42)
  }
  assert.deepEqual(w.data.bag,{twig:6,stone:6,seed:3})
 }finally{w.dispose()}
})
test('cancel before marker, tool change, native obstruction, and failed storage do not pay',async()=>{
 for(const reason of ['cancel','tool','blocked','save']){
  const {g,w,pickup}=await ready()
  try{
   const id='0:0:1',before=w.snapshot()
   let called=0
   assert(pickup.start(g,item(w,id),'hand',id=>{called++;return w.atomic(()=>g.gather(id,'hand'),()=>{if(reason==='save')throw Error('storage denied')})}))
   for(let i=0;i<180&&pickup.record.startTick===null;i++)tick(w,pickup)
   assert(pickup.frame)
   if(reason==='cancel')pickup.cancel()
   if(reason==='tool')tick(w,pickup,'hoe')
   if(reason==='blocked'){
    const q=item(w,id)
    w.sync([...w.obstacles,{id:'cover',x:pickup.record.target.x,z:pickup.record.target.z,r:.18,bottom:q.y+.17,top:q.y+.84}])
   }
   for(let i=0;i<170&&pickup.active;i++)tick(w,pickup)
   assert.equal(pickup.active,false)
   assert(!w.removed.has(id));assert.deepEqual(w.data.bag,before.bag)
   assert.deepEqual(w.pages.snapshot(),before.matter)
   assert.equal(called,reason==='save'?1:0,reason+' '+JSON.stringify(pickup.record))
   assert.equal(pickup.record.committed,false)
  }finally{w.dispose()}
 }
})

test('an equipped tool does not bypass or prevent a normal hand pickup',async()=>{
 const {g,w,pickup}=await ready()
 try{
  const id='0:0:0'
  assert(pickup.start(g,item(w,id),'hoe',id=>w.atomic(()=>g.gather(id,'hoe'))))
  assert.throws(()=>g.gather(id,'hoe'),/não autorizada/)
  for(let i=0;i<300&&pickup.active;i++)tick(w,pickup,'hoe')
  assert(pickup.record.committed);assert.equal(w.data.bag.twig,3)
 }finally{w.dispose()}
})

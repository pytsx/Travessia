import test from 'node:test'
import assert from 'node:assert/strict'
import {farm} from '../src/farming.js'
import {pickupAuthority} from '../src/pickup-action.js'
import {generate} from '../src/world.js'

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
 assert.equal(pickup.record.finishTick-pickup.record.contact.tick,24)
 assert.equal(receipts,1);assert(frames>0)
 assert.deepEqual(w.pages.snapshot(),before.matter)
 console.log("PICKUP",id,pickup.record.contact.tick-pickup.record.startTick,pickup.record.finishTick-pickup.record.contact.tick,pickup.record.targetMode);return pickup.record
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
   assert(r.reach<.42);assert.equal(r.targetMode,'nominal')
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


async function westernStone(){
 const pickup=pickupAuthority(),g=await farm(generate(4172,{climatologyKey:'regional-v1'}),{authorizePickup:pickup.authorize}),w=g.world
 await g.settle();for(let i=0;i<60;i++)assert(w.step(0,0))
 // Recreate the failed journey's western approach by real native walking,
 // not by assigning a player transform, granting resources or moving stone.
 const x=-.48463096556750446,z=3.190746009155897
 settleAt(w,x,z)
 assert(Math.hypot(w.player.x-x,w.player.z-z)<.01)
 collect(g,w,pickup,'-1:0:2')
 settleAt(w,x,z)
 assert(Math.hypot(w.player.x-x,w.player.z-z)<.01)
 return {g,w,pickup}
}

test('sloped western stone uses reachable interior palm target; same receipts under fixed-tick frame grouping',async()=>{
 const receipts=[]
 // Different render scheduling groupings still execute every fixed tick.
 // This is a CPU fixed-clock oracle, not a measured GPU frame-rate claim.
 for(const grouping of [[1],[2],[0,1],[0,3,1,2]]){
  const {g,w,pickup}=await westernStone()
  try{
   const id='-1:0:5',q=item(w,id),before=w.snapshot(),start=w.data.tick;let paid=0
   assert(pickup.start(g,q,'hand',id=>{paid++;return w.atomic(()=>g.gather(id,'hand'))}))
   for(let frame=0;frame<500&&pickup.active;frame++){
    for(let i=0;i<grouping[frame%grouping.length]&&pickup.active;i++){
     tick(w,pickup)
     if(!pickup.record.contact){assert(!w.removed.has(id));assert.deepEqual(w.data.bag,before.bag)}
    }
   }
   const r=pickup.record
   assert.equal(r.targetMode,'volume','reproduce rejected nominal above-volume target')
   assert.equal(r.finishReason,'complete');assert(r.committed);assert.equal(paid,1)
   assert.equal(r.finishTick-r.contact.tick,24);assert(r.reach<=.397)
   assert(r.target.y>=q.y+.06&&r.target.y<=q.y+.19)
   assert.equal(r.contact.event.id,id)
   const hit=r.contact.event.contactPoint,center={x:q.x+.07*Math.sin(q.yaw),z:q.z+.07*Math.cos(q.yaw)}
   assert(Math.hypot(hit.x-center.x,hit.z-center.z)<=.080001)
   assert(hit.y>=q.y+.06-1e-6&&hit.y<=q.y+.19+1e-6)
   assert.equal(w.data.bag.stone,before.bag.stone+3);assert.deepEqual(w.pages.snapshot(),before.matter)
   receipts.push({request:r.requestedTick-start,pose:r.startTick-start,contact:r.contact.tick-start,finish:r.finishTick-start,target:r.target,point:hit,origin:r.origin})
   console.log('WESTERN STONE',grouping,receipts.at(-1))
  }finally{w.dispose()}
 }
 for(const r of receipts.slice(1))assert.deepEqual(r,receipts[0])
})

test('obstructed slope fallback cannot mint a receipt or remove the selected resource',async()=>{
 const {g,w,pickup}=await westernStone()
 try{
  const id='-1:0:5',q=item(w,id),before=w.snapshot()
  assert(pickup.start(g,q,'hand',()=>assert.fail('blocked fallback must not pay')))
  let blocked=false
  for(let i=0;i<300&&pickup.active;i++){
   const m=pickup.movement()
   if(!blocked&&m&&m.dx===0&&m.dz===0&&!pickup.record.startTick){
    w.sync([...w.obstacles,{id:'cover-west',x:q.x+.07*Math.sin(q.yaw),z:q.z+.07*Math.cos(q.yaw),r:.10,bottom:q.y+.04,top:q.y+.27}])
    blocked=true
   }
   tick(w,pickup)
  }
  assert(blocked);assert(!pickup.active);assert.equal(pickup.record.committed,false)
  assert(!w.removed.has(id));assert.deepEqual(w.data.bag,before.bag);assert.deepEqual(w.pages.snapshot(),before.matter)
 }finally{w.dispose()}
})

// Verify actual recovery after the paid receipt: no second payment and no
// repeated kneeling loop. The exact solved palm pose is the first recovery
// frame; pelvis rises using the native authored standing trajectory.
test('paid pickup immediately enters one short rising recovery and can be cancelled without a second receipt',async()=>{
 for(const id of ['0:0:0','0:0:1','0:0:2']){
  const {g,w,pickup}=await ready()
  try{
   const before=w.snapshot();let paid=0,first=null,last=null,steps=0
   assert(pickup.start(g,item(w,id),'hand',id=>{paid++;return w.atomic(()=>g.gather(id,'hand'))}))
   for(let i=0;i<300&&pickup.active;i++){
    tick(w,pickup)
    const rec=pickup.record,frame=pickup.frame
    if(!rec.contact){assert.equal(paid,0);assert(!w.removed.has(id));continue}
    assert.equal(paid,1);assert(w.removed.has(id))
    if(!frame)continue
    const h=frame.pose.sampleLocal(frame.phase).joints[1][2]
    if(first===null){first=h;assert.equal(frame.phase,rec.contact.phase);assert(h<.65)}
    else {assert(h>=last-.018,'no repeated crouch after contact');assert(Math.abs(h-last)<.15,'bounded rise per fixed tick')}
    last=h;steps++
    if(id==='0:0:2'&&steps===4){pickup.cancel();break}
   }
   assert.equal(paid,1);assert.deepEqual(w.pages.snapshot(),before.matter)
   assert.equal(pickup.record.finishReason,id==='0:0:2'?'cancelled':'complete')
   if(id!=='0:0:2'){assert.equal(steps,24);assert(last>.84);assert(pickup.record.finishTick-pickup.record.startTick<=60)}
  }finally{w.dispose()}
 }
})
test('sloped native pickup finds a nearby witnessed stance without repeating the crouch',async()=>{
 for(const c of [
  {seed:4174,id:'-1:0:4',x:-4.814657583497662,z:3.767613203877617},
  {seed:4175,id:'-1:-1:2',x:-1.7912541677119076,z:-.21592370945275663}
 ]){
  const pickup=pickupAuthority(),g=await farm(generate(c.seed,{climatologyKey:'regional-v1'}),{authorizePickup:pickup.authorize}),w=g.world
  try{
   await g.settle();for(let i=0;i<60;i++)assert(w.step(0,0))
   for(let i=0;i<4;i++)settleAt(w,c.x,c.z)
   assert(Math.hypot(w.player.x-c.x,w.player.z-c.z)<.012)
   const q=item(w,c.id),before=w.snapshot();let paid=0,starts=0,previous=null
   assert(pickup.start(g,q,'hand',id=>{paid++;return w.atomic(()=>g.gather(id,'hand'))}))
   for(let i=0;i<300&&pickup.active;i++){
    const pos={...w.player};tick(w,pickup)
    assert(Math.hypot(w.player.x-pos.x,w.player.z-pos.z)<.07,'native bounded walking')
    const r=pickup.record
    if(r.startTick!=null&&r.startTick!==previous){starts++;previous=r.startTick}
    if(!r.contact){assert.equal(paid,0);assert(!w.removed.has(c.id))}
   }
   const r=pickup.record
   console.log('SLOPE',c,r.stanceAttempts,r.targetMode,r.contact?.tick-r.startTick,r.finishReason)
   assert(r.stanceAttempts>0&&r.stanceAttempts<=4);assert.equal(starts,1);assert.equal(paid,1)
   assert(r.committed&&r.finishReason==='complete'&&r.contact.event.id===c.id)
   assert.equal(r.finishTick-r.contact.tick,24)
   assert(Math.hypot(r.origin.x-r.target.x,r.origin.z-r.target.z)<=.397)
   assert.deepEqual(w.pages.snapshot(),before.matter)
  }finally{w.dispose()}
 }
})

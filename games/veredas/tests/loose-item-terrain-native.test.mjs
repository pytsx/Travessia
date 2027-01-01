import test from 'node:test'
import assert from 'node:assert/strict'
import {Mesh,MeshBasicMaterial,DoubleSide,Raycaster,Vector3,Box3} from 'three'
import {voxelGeometry,raycastVoxel} from '@travessia/engine/voxel-world'
import {play} from '../src/play.js'
import {generate} from '../src/world.js'
import {loose} from '../src/item-models.js'
import {pickupAuthority} from '../src/pickup-action.js'
import {looseSupport} from '../src/loose-support.js'
const id='0:0:0',coords=[[1.5,2.25],[1.5,2.25],[2.25,3.75],[2.25,3.75],[3,3],[3,3],[1.5,3.75],[1.5,3.75],[3,2.25],[3,2.25]]
const item=w=>w.entities().find(q=>q.id===id)
const presented=w=>w.itemPose(w.active.get('0,0').items.find(q=>q.id===id))
const near=(a,b,e=1e-6)=>assert(Math.abs(a-b)<e,JSON.stringify({a,b,e}))
function clip(poly,axis,bound,sign){
 const out=[]
 for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length],u=(a[axis]-bound)*sign,v=(b[axis]-bound)*sign
  if(u>=0)out.push(a)
  if((u>=0)!==(v>=0))out.push(a.map((x,j)=>x+u/(u-v)*(b[j]-x)))
 }
 return out
}
// Independent conservative witness: entire native mesh, including sidewalls
// and underside, below the exact original host item AABB in RED.
function boxSupport(w,q){
 const model=loose(q);model.position.set(q.x,q.y,q.z);model.rotation.y=q.yaw;model.updateMatrixWorld(true)
 const b=new Box3().setFromObject(model),ys=[]
 for(const page of w.active.values())if(!page.lod){
  const {vertices:v,indices:idx}=page.mesh
  for(let i=0;i<idx.length;i+=3){
   const t=[0,1,2].map(j=>Array.from(v.subarray(3*idx[i+j],3*idx[i+j]+3)))
   const p=clip(clip(clip(clip(t,0,b.min.x,1),0,b.max.x,-1),2,b.min.z,1),2,b.max.z,-1)
   ys.push(...p.map(q=>q[1]))
  }
 }
 return {bottom:b.min.y,highest:Math.max(...ys),gap:b.min.y-Math.max(...ys)}
}
function nativeSelection(g,x,z,mat){
 const w=g.world,c=w.top(x,z),tool=c.material==='fractured-scree'?'pick':'hoe'
 const models=[...w.active.values()].filter(q=>!q.lod).map(q=>new Mesh(voxelGeometry(q.mesh),mat))
 try{return g.select(raycastVoxel(new Raycaster(new Vector3(x,8,z),new Vector3(0,-1,0)),models),tool,null,'cell',0,()=>.12)}
 finally{models.forEach(m=>m.geometry.dispose())}
}
async function walk(w,x,z){
 for(let i=0;i<160;i++){const dx=x-w.player.x,dz=z-w.player.z,d=Math.hypot(dx,dz);if(d<.03)break
  assert(w.step(dx*Math.min(d,.04)/d,dz*Math.min(d,.04)/d))}
 for(let i=0;i<20;i++)assert(w.step(0,0))
 assert(Math.hypot(x-w.player.x,z-w.player.z)<.04&&w.player.grounded)
}
test('paid native edits reseat the same loose item, cancel stale pickup, and restore/reopen without changing matter or identity',async()=>{
 const g=await play(generate(8007)),w=g.world,mat=new MeshBasicMaterial({side:DoubleSide}),pickup=pickupAuthority()
 let reopened,collectSave
 try{
  await g.settle()
  for(const i of [1,2,4,5])g.gather('0:0:'+i)
  g.craft('hoe');g.craft('pick')
  const virgin={...item(w)},original=boxSupport(w,virgin),lots=[]
  assert.deepEqual(virgin,w.land.entities(0,0).find(q=>q.id===id))
  assert.strictEqual(presented(w),item(w))
  for(let i=0;i<20;i++)assert(w.step(0,0))
  let paid=0
  assert(pickup.start(g,item(w),'hand',()=>{paid++;assert.fail('stale gesture must not pay')}))
  for(const [i,[x,z]] of coords.entries()){
   if(i===4)await walk(w,4.1,3)
   const s=nativeSelection(g,x,z,mat);assert(s.allowed,s.reason)
   const before=w.snapshot(),previous=item(w),nativeMeshes=[...w.active.values()].map(p=>p.mesh)
   if(i===2){
    let staged
    assert.throws(()=>w.atomic(()=>{
     g.sculpt(s,nativeSelection(g,x,z,mat),()=>.12)
     staged=item(w);assert.notEqual(staged.y,previous.y)
    },()=>{throw Error('save denied')}),/save denied/)
    assert.deepEqual(w.snapshot(),before)
    assert.strictEqual(item(w),previous)
    assert.deepEqual([...w.active.values()].map(p=>p.mesh),nativeMeshes)
   }
   const accepted=w.atomic(()=>g.sculpt(s,nativeSelection(g,x,z,mat),()=>.12))
   lots.push(...accepted)
   assert.strictEqual(item(w),presented(w))
   assert.deepEqual({...item(w),y:virgin.y},virgin)
   if(i===2)collectSave=w.snapshot()
   if(i===0){
    assert.notEqual(item(w).y,virgin.y)
    assert(w.step(0,0));pickup.advance('hand')
    assert(!pickup.active);assert.equal(paid,0);assert.equal(pickup.record.finishReason,'stale')
   }
  }
  const after=item(w),red=boxSupport(w,virgin),green=boxSupport(w,after)
  near(after.y,3.381624593493792)
  assert(red.gap>.17)
  assert(green.gap<0&&green.gap>-.06)
  assert.equal(w.pages.revision,10)
  near(w.pages.carried().reduce((s,l)=>s+l.massKg,0),8184.375)
  const save=w.snapshot()
  // Real native palm pickup on the changed position, not the legacy
  // procedural anchor. Reopen a separate copy so custody is isolated.
  const hand=pickupAuthority(),collection=await play(collectSave,{authorizePickup:hand.authorize}),cw=collection.world
  try{
   await collection.settle();for(let i=0;i<30;i++)assert(cw.step(0,0))
   const current=item(cw),prior=cw.snapshot()
   assert.throws(()=>hand.start(collection,virgin,'hand',()=>assert.fail()),/Fora de alcance/)
   let receipts=0
   assert(hand.start(collection,current,'hand',key=>cw.atomic(()=>{receipts++;return collection.gather(key,'hand')})))
   for(let i=0;i<300&&hand.active;i++){const m=hand.movement();assert(cw.step(m?.dx??0,m?.dz??0));hand.advance('hand')}
   assert.equal(hand.record.finishReason,'complete');assert.equal(receipts,1)
   near(hand.record.target.y,current.y+.19)
   assert.equal(hand.record.contact.event.id,id)
   assert.equal(cw.data.bag.twig,(prior.bag.twig??0)+3)
   assert(cw.removed.has(id));assert(!item(cw))
   assert.deepEqual(cw.pages.snapshot(),prior.matter)
  }finally{cw.dispose()}
  // Fresh and cached native support preparation; no item query can
  // rebuild a mesh, and the same geometry references reuse exact rows.
  let baselineBuilds=0
  const resolver=looseSupport({mesh(...arg){baselineBuilds++;return w.pages.mesh(...arg)}})
  const state=w.pages.snapshot(),t0=performance.now(),fresh=resolver.prepare(w.active,new Map(),state,w.active),t1=performance.now(),built=baselineBuilds
  const cached=resolver.prepare(w.active,fresh,state,w.active),t2=performance.now()
  assert.equal(baselineBuilds,built);assert(built>0&&built<=24)
  for(const [key,row] of fresh)if(row.ready)assert.strictEqual(cached.get(key),row)
  console.log('GE62_LOOSE_PREP',JSON.stringify({ms:t1-t0,cachedMs:t2-t1,baselineBuilds:built,affectedItems:fresh.size}))
  reopened=await play(JSON.parse(JSON.stringify(save)));await reopened.settle()
  assert.deepEqual(reopened.world.snapshot(),save)
  assert.deepEqual(item(reopened.world),after)
  assert.strictEqual(item(reopened.world),presented(reopened.world))
  // Away from this native chunk loose objects are not published.
  await w.settle({x:32,z:3});assert(!item(w))
  await w.settle();assert.deepEqual(item(w),after)
  // Original custody and geometry, not a new item, return original support.
  for(const l of lots.reverse())w.edit({mode:'fill',center:l.origin,revision:w.pages.revision,ticket:l.ticket,workBudget:1e5})
  assert.deepEqual(item(w),virgin)
  assert.deepEqual(boxSupport(w,item(w)),original)
  assert.equal(w.pages.carried().length,0);assert.equal(w.pages.snapshot().deltas.length,0)
  console.log('GE62_NATIVE_LOOSE',JSON.stringify({virgin:virgin.y,edited:after.y,red,green,restored:true,reopened:true,stalePickup:pickup.record.finishReason}))
 }finally{mat.dispose();reopened?.world.dispose();w.dispose()}
})

test('partial native residency preserves last presentation, true absent ground never yields a collectible item, original lots restore',async()=>{
 const g=await play(generate(8007)),w=g.world,stone='0:0:5'
 const raw=world=>world.active.get('0,0').items.find(q=>q.id===stone)
 const live=world=>world.entities().find(q=>q.id===stone)
 const shown=world=>world.itemPose(raw(world))
 let back
 try{
  await g.settle();const virgin={...live(w)},lots=[]
  // Native authored/legacy terrain edit fixture, not a claim this exact
  // direct removal below a resource is admitted by the ordinary UI.
  function dig(x,z){while(w.top(x*.75,z*.75)){const c=w.top(x*.75,z*.75);lots.push(w.edit({mode:'dig',center:c.center,revision:w.pages.revision,workBudget:1e5}))}}
  dig(0,3)
  assert(live(w));const placed={...shown(w)}
  await w.settle({x:8,z:3})
  assert(w.editable(virgin.x,virgin.z))
  assert.deepEqual(shown(w),placed,'retained visible pose, not a fabricated new height')
  assert.equal(live(w),undefined,'partial support is not an interaction witness')
  await w.settle();assert.deepEqual(live(w),placed)
  for(let x=0;x<=2&&shown(w);x++)for(let z=3;z<=6&&shown(w);z++)dig(x,z)
  assert(lots.length>4&&lots.length<=40)
  assert.equal(shown(w),null);assert.equal(live(w),undefined)
  assert(!w.removed.has(stone));assert.throws(()=>g.gather(stone,'hand'),/Fora de alcance/)
  const save=w.snapshot();back=await play(save);await back.settle()
  assert.deepEqual(back.world.snapshot(),save)
  assert.equal(shown(back.world),null);assert.equal(live(back.world),undefined)
  for(const l of lots.reverse())w.edit({mode:'fill',center:l.origin,revision:w.pages.revision,ticket:l.ticket,workBudget:1e5})
  assert.deepEqual(live(w),virgin);assert.strictEqual(live(w),shown(w))
  assert.equal(w.pages.carried().length,0);assert.equal(w.pages.snapshot().deltas.length,0)
 }finally{back?.world.dispose();w.dispose()}
})

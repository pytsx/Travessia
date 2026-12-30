import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {voxelGeometry,raycastVoxel} from '@travessia/engine/voxel-world'
import {farm} from '../src/farming.js'
import {groundToolAuthority} from '../src/ground-tool-action.js'

async function ready(){
 const work=groundToolAuthority(),g=await farm(undefined,{authorizeToolFor:(tool,s)=>s&&work.supports(tool,s)?work.authorizeTool:undefined}),w=g.world
 await g.settle();for(let i=0;i<60;i++)assert(w.step(0,0))
 for(const i of [0,1,2,4,5])g.gather('0:0:'+i)
 for(const tool of ['hoe','pick'])g.craft(tool)
 return {work,g,w}
}
function ray(w,x,z){
 const m=new T.MeshBasicMaterial({side:T.DoubleSide}),ms=[...w.active.values()].filter(t=>!t.lod).map(t=>new T.Mesh(voxelGeometry(t.mesh),m))
 try{return raycastVoxel(new T.Raycaster(new T.Vector3(x,8,z),new T.Vector3(0,-1,0)),ms)}
 finally{ms.forEach(a=>a.geometry.dispose());m.dispose()}
}
const rest=(w,n)=>{for(let i=0;i<n;i++)assert(w.step(0,0))}
function action(g,w,work,tool,x,z,commit){
 const h=ray(w,x,z),select=()=>g.preview(h,tool,null,'cell',0),s=select(),old=w.snapshot()
 assert(s.allowed,s.reason);assert(work.preview(g,s,select()).ok)
 assert.deepEqual(w.snapshot(),old)
 assert.throws(()=>g.sculpt(s,select()),/autorizada/)
 const revision=w.pages.revision,receipts=[]
 assert(work.start(g,s,select(),select,(a,b)=>{
  const lots=commit?commit(a,b):w.atomic(()=>g.sculpt(a,b))
  receipts.push({lots,tick:w.data.tick,grounded:w.player.grounded,support:w.player.support,braced:w.bracedSupport()})
 }))
 for(let i=1;i<=150;i++){
  assert(w.step(0,0));work.advance(tool)
  if(i<44)assert.equal(w.pages.revision,revision)
 }
 return {s,receipts,record:work.record}
}
for(const [tool,rock] of [['hoe',false],['pick',false],['pick',true]])test('physical self-excavation and braced escape '+tool+(rock?' stone':' soil'),async()=>{
 const {g,w,work}=await ready()
 try{
  if(rock){
   for(let i=0;i<60;i++)assert(w.step(-.025,.025));rest(w,30)
   assert(!g.preview(ray(w,w.player.x,w.player.z),'hoe',null,'cell',0).allowed)
  }
  const origin={...w.player},first=action(g,w,work,tool,origin.x,origin.z)
  assert.equal(first.record.finishReason,'complete')
  assert.equal(first.record.recoveryReason,'support-lost');assert(first.record.finishTick-first.record.startTick<108)
  assert.equal(first.receipts.length,1);assert.equal(first.receipts[0].lots[0].volumeM3,.75**3)
  assert.equal(first.receipts[0].lots[0].massKg,rock?928.125:653.90625)
  assert.equal(first.receipts[0].grounded,false);assert.equal(first.receipts[0].support,0)
  assert.equal(first.receipts[0].braced,null)
  assert(origin.y-w.player.y>.5);assert(!w.player.grounded);assert.equal(w.player.support,0)
  rest(w,80)
  const braced=w.bracedSupport();assert(braced);assert(braced.blockedTicks>=4)
  const lower=g.preview(ray(w,w.player.x,w.player.z),tool,null,'cell',0)
  assert(!lower.allowed,'cannot deepen a braced pit')
  const fill=g.preview(ray(w,w.player.x,w.player.z),'place',first.receipts[0].lots[0].ticket,'cell',0)
  assert(!fill.allowed,'placement cannot interpenetrate actor')
  const second=action(g,w,work,tool,w.player.x+(rock?-.55:0),w.player.z+(rock?0:.904))
  assert(second.record.bracedEscape);if(!rock)assert(Math.abs(second.record.target.z-second.record.selectedPoint.z)>.1);assert.equal(second.record.finishReason,'complete')
  assert.equal(second.receipts.length,1);assert.equal(second.receipts[0].lots[0].massKg,rock?928.125:653.90625)
  assert.equal(w.pages.revision,2);assert.equal(w.pages.carried().length,2)
  rest(w,60);assert(w.player.grounded);assert(w.player.support>0);assert.equal(w.bracedSupport(),null)
  assert(w.step(rock?-.052:0,rock?0:.052,true))
  for(let i=0;i<35;i++)assert(w.step(rock?-.052:0,rock?0:.052));rest(w,60)
  assert(w.player.grounded);assert(w.player.y>origin.y-.03);assert(Math.hypot(w.player.x-origin.x,w.player.z-origin.z)>1.5)
  const saved=w.snapshot(),reopened=await farm(saved)
  try{await reopened.settle();assert.deepEqual(reopened.world.pages.carried(),w.pages.carried());assert.deepEqual(reopened.world.pages.snapshot(),saved.matter)}
  finally{reopened.world.dispose()}
  console.log('ESCAPED',tool,rock,{origin,braced,end:w.player,revision:w.pages.revision})
 }finally{w.dispose()}
})
test('support invalidation rolls back atomically if save rejects',async()=>{
 const {g,w,work}=await ready()
 try{
  let failed=false
  const res=action(g,w,work,'hoe',w.player.x,w.player.z,(a,b)=>{
   const old=w.snapshot(),support=w.player.support
   assert.throws(()=>w.atomic(()=>g.sculpt(a,b),()=>{assert(!w.player.grounded);assert.equal(w.player.support,0);throw Error('quota')}),/quota/)
   assert.deepEqual(w.snapshot(),old);assert.equal(w.player.support,support)
   failed=true;throw Error('quota')
  })
  assert(failed);assert(!res.record.committed);assert.equal(w.pages.revision,0);assert.equal(w.pages.carried().length,0)
 }finally{w.dispose()}
})
test('free airborne player cannot acquire braced terrain permission',async()=>{
 const {g,w}=await ready()
 try{
  assert(w.step(0,0,true));assert(!w.player.grounded)
  for(let i=0;i<8;i++){assert(w.step(0,0));assert.equal(w.bracedSupport(),null)}
  const s=g.preview(ray(w,w.player.x,w.player.z),'hoe',null,'cell',0);assert(!s.allowed)
  assert.equal(w.pages.revision,0)
 }finally{w.dispose()}
})

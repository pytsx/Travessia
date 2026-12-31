import test from 'node:test'
import assert from 'node:assert/strict'
import {createSurfaceWaterBed,createSurfaceBasin,triangleLevelAt,triangleVolumeAt} from '@travessia/engine/surface-basin'
import {farm} from '../src/farming.js'
import {generate} from '../src/world.js'
const near=(a,b,e=1e-8)=>assert(Math.abs(a-b)<=e,`${a} != ${b}`)
const ready=async()=>{const g=await farm(generate(4172,{climatologyKey:'regional-v1'}));await g.settle();for(let i=0;i<60;i++)assert(g.world.step(0,0));return g}
const build=(w,bounds)=>createSurfaceWaterBed({bounds,revision:w.pages.revision,meshes:[...w.active.values()].filter(p=>!p.lod).map(p=>p.mesh)})
function run(b,end,measure=null){for(let t=b.stats.tick+6;t<=end;t+=6){const start=performance.now(),r=b.step(t);if(measure)measure.push(performance.now()-start);near(r.volumeM3,b.checkpoint().poured)}}
function nativeWitness(w,b,x,z){const hit=w.surface(x,z),s=b.sample(hit.x,hit.z);assert(s);near(s.ground,hit.y,.015);return hit}
function edit(w,b,bounds,request,fail=false){
 return w.atomic(()=>{
  const lot=w.edit(request),next=build(w,bounds),plan=b.stageRebase(next,{revision:request.revision})
  w.onRollback(()=>plan.rollback());const receipt=plan.commit();return {lot,next,receipt}
 },fail?()=>{throw Error('save denied')}:undefined)
}
const q=a=>{a.sort((a,b)=>a-b);return {n:a.length,p50:a[Math.floor(a.length*.5)],p95:a[Math.floor(a.length*.95)],max:a.at(-1)}}
test('actual native Veredas terrain dig, rollback, restore lot and water displacement conserve 80 L; exact reopen and stable native ground',async()=>{
 const g=await ready(),w=g.world,bounds=[1,5,1,5];let reopened
 try{
  const bed=build(w,bounds),b=createSurfaceBasin({bed}),cost=[]
  const hit=nativeWitness(w,b,3,4.5),target=w.top(3,4.5),initialMatter=w.pages.snapshot()
  assert.equal(b.pour({id:'physical-source-fixture',revision:0,atTick:0,x:3,z:4.5,volumeM3:.08}).status,'committed')
  run(b,1200,cost);const before=b.checkpoint(),native=w.snapshot()
  const request={center:target.center,mode:'dig',revision:0,workBudget:1e6}
  assert.throws(()=>edit(w,b,bounds,request,true),/save denied/)
  assert.deepEqual(b.checkpoint(),before);assert.deepEqual(w.snapshot(),native);near(nativeWitness(w,b,3,4.5).y,hit.y)
  let t=performance.now();const dig=edit(w,b,bounds,request);const digMs=performance.now()-t
  const dug=nativeWitness(w,b,3,4.5);assert(dug.y<hit.y-.5);near(dig.receipt.volumeM3,.08)
  const shallow=b.sample(3,4.5).depth;run(b,4800,cost);const pooled=b.sample(3,4.5).depth
  assert(pooled>shallow+.2);near(b.stats.volumeM3,.08)
  const save=w.snapshot(),water=b.checkpoint();reopened=await farm(structuredClone(save));await reopened.settle()
  const restored=createSurfaceBasin({bed:build(reopened.world,bounds),checkpoint:water});assert.deepEqual(restored.checkpoint(),water)
  assert.equal(restored.pour({id:'physical-source-fixture',revision:1,atTick:4800,x:3,z:4.5,volumeM3:.08}).status,'duplicate')
  t=performance.now();const fill=edit(w,b,bounds,{center:target.center,mode:'fill',ticket:dig.lot.ticket,revision:1,workBudget:1e6});const fillMs=performance.now()-t
  near(nativeWitness(w,b,3,4.5).y,hit.y);assert.equal(w.pages.snapshot().carried.length,0);assert.deepEqual(w.pages.snapshot().deltas,initialMatter.deltas)
  near(fill.receipt.volumeM3,.08);const displaced=b.sample(3,4.5).depth;assert(displaced>.08)
  run(b,7200,cost);const spread=b.sample(3,4.5).depth;assert(spread<displaced*.3);near(b.stats.volumeM3,.08)
  console.log('NATIVE BASIN',JSON.stringify({cells:[bed.cells.length,dig.next.cells.length,fill.next.cells.length],height:[hit.y,dug.y],volumeM3:b.stats.volumeM3,depth:{shallow,pooled,displaced,spread},digMs,fillMs,step:q(cost),roundoff:[dig.receipt.roundoffM3,fill.receipt.roundoffM3]}))
 }finally{w.dispose();reopened?.world.dispose()}
})
function maxBoundaryDepth(b,bed){
 const s=b.checkpoint(),bounds=bed.bounds
 let max=0;for(let i=0;i<bed.cells.length;i++)for(const p of bed.cells[i].points)if(bounds.some((v,k)=>Math.abs(p[k<2?0:2]-v)<1e-6))max=Math.max(max,triangleLevelAt(bed.cells[i],s.volumes[i])-p[1])
 return max
}
test('native adjacent excavation opens actual connected pit, vertical side T-junctions certified, transfers 40 L with DRY outer boundary',async()=>{
 const g=await ready(),w=g.world,bounds=[1,5,1,6]
 try{
  w.edit({center:w.top(3,4.5).center,mode:'dig',revision:0,workBudget:1e6})
  const first=build(w,bounds),b=createSurfaceBasin({bed:first})
  const chosen=first.cells.filter(c=>c.y[0]<2.85).map(c=>({c,cap:triangleVolumeAt(c,c.y[0]+.62)})).sort((a,b)=>b.cap-a.cap)[0]
  const [x,_,z]=chosen.c.points.reduce((s,p)=>p.map((v,i)=>s[i]+v/3),[0,0,0])
  assert.equal(b.pour({id:'pit-source',revision:1,atTick:0,x,z,volumeM3:.04}).status,'committed')
  run(b,2400);assert(b.sample(3,4.5).depth>.25);assert.equal(b.sample(3.75,4.5).depth,0)
  near(maxBoundaryDepth(b,first),0,1e-6)
  const next=edit(w,b,bounds,{center:w.top(3.75,4.5).center,mode:'dig',revision:1,workBudget:1e6})
  assert(next.next.wallSegments>0);near(next.receipt.volumeM3,.04);near(b.sample(3.75,4.5).depth,0)
  run(b,4800);const a=b.sample(3,4.5),c=b.sample(3.75,4.5)
  assert(c.depth>.035);near(a.surface,c.surface,1e-5);near(maxBoundaryDepth(b,next.next),0,1e-6);near(b.stats.volumeM3,.04)
  console.log('NATIVE CONNECTED PITS',JSON.stringify({wallSegments:next.next.wallSegments,depth:[a.depth,c.depth],boundary:maxBoundaryDepth(b,next.next),volumeM3:b.stats.volumeM3}))
 }finally{w.dispose()}
})

test('native cave layer rejects before commit; unloaded domain cannot resume until exact resident terrain returns',async()=>{
 const g=await ready(),w=g.world,bounds=[1,5,1,5];let reopened
 async function walk(game,x){
  const w=game.world
  for(let i=0;i<1200;i++){
   const delta=x-w.player.x;if(Math.abs(delta)<.055){await game.settle();game.update();return}
   game.update();if(w.backlog)await game.settle()
   const dx=Math.sign(delta)*Math.min(.052,Math.abs(delta))
   if(!w.step(dx,0)){await game.settle();assert(w.step(dx,0))}
   game.weather()
  }
  assert.fail('native streaming walk blocked')
 }
 try{
  const bed=build(w,bounds),b=createSurfaceBasin({bed});assert(b.resume(w.data.tick,bed))
  b.pour({id:'paused-source',revision:0,atTick:w.data.tick,x:3,z:4.5,volumeM3:.04})
  const s=b.checkpoint(),native=w.snapshot(),top=w.top(3,4.5).center
  assert.throws(()=>edit(w,b,bounds,{center:[top[0],top[1]-1,top[2]],mode:'dig',revision:0,workBudget:1e6}),/overlapping upward surface/)
  assert.deepEqual(b.checkpoint(),s);assert.deepEqual(w.snapshot(),native)
  const x=w.player.x;await walk(g,18.6);assert(!w.editable(3,4.5));assert.throws(()=>build(w,bounds),/missing terrain|coverage/)
  const far=w.snapshot();reopened=await farm(structuredClone(far));await reopened.settle();assert(!reopened.world.editable(3,4.5));assert.throws(()=>build(reopened.world,bounds),/missing terrain|coverage/)
  await walk(reopened,x)
  const returned=build(reopened.world,bounds),restored=createSurfaceBasin({bed:returned,checkpoint:s})
  assert.deepEqual(restored.checkpoint(),s);assert(restored.resume(reopened.world.data.tick,returned))
  const resumed=restored.checkpoint();assert.deepEqual(resumed.volumes,s.volumes);assert.equal(resumed.poured,s.poured)
  const r=restored.step(resumed.tick+6);near(r.volumeM3,.04);assert(r.movedM3>0)
  console.log('NATIVE WATER SUSPENSION',JSON.stringify({from:s.tick,to:resumed.tick,volumeM3:r.volumeM3,historyReplayed:false}))
 }finally{w.dispose();reopened?.world.dispose()}
})

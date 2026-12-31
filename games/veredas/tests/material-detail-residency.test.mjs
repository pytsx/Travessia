import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {surfacePool,surfaceBytes,surfaceDetailResidency,surfaceRecipe,surfaceBakeCache} from '@travessia/engine/pbr-surfaces'
import {materialCatalogue} from '@travessia/engine/material-catalogue'
import {farm} from '../src/farming.js'
import {constructionView} from '../src/construction.js'
import {architectureCutaway} from '@travessia/engine/architecture'
const recipe=materialCatalogue['polished-walnut'].recipe,alt=surfaceRecipe({...recipe,seed:713})
const sleep=()=>new Promise(resolve=>setTimeout(resolve,5))
async function until(step,ok){const stop=performance.now()+30000;while(!ok()){assert(performance.now()<stop,'material detail preparation deadline');step();await sleep()}}
test('bounded recipe residency: exact no-op, one shared lease, hysteresis, cancel and fail closed',async()=>{
 const pool=surfacePool({budgetBytes:surfaceBytes(2),cooperativeFallback:true}),detail=surfaceDetailResidency(pool)
 let rows=[],key=null,mat=null,binds=0
 const bind=(k,m)=>{key=k;mat=m;binds++},step=()=>detail.update(.25,()=>rows,bind)
 try{
  step();assert.equal(detail.receipt.requested,0)
  rows=[{recipe,distance:2},{recipe,distance:1},{recipe:alt,distance:4}]
  step();assert.equal(detail.receipt.requested,1)
  await until(step,()=>detail.receipt.committed===1)
  assert.equal(key,JSON.stringify(recipe));assert.equal(mat.map.image.width,512);assert.equal(pool.stats.bytes,surfaceBytes(2));assert.equal(binds,1)
  rows=[{recipe,distance:3.8},{recipe:alt,distance:3.4}];step();assert.equal(detail.receipt.key,key)
  // A nearer competitor outside the admission envelope must not evict a viable incumbent.
  rows=[{recipe,distance:4.8},{recipe:alt,distance:4}];step();assert.equal(detail.receipt.key,key);assert.equal(binds,1);assert.equal(detail.receipt.evicted,0)
  rows=[{recipe,distance:5.6},{recipe:alt,distance:4}];step();assert.equal(key,null);assert.equal(pool.stats.bytes,0)
  rows=[{recipe:alt,distance:1}];step();assert.equal(detail.receipt.pending,JSON.stringify(alt))
  rows=[];step();assert.equal(detail.receipt.cancelled,1)
  await until(step,()=>pool.preparationStats.pending===0);assert.equal(pool.stats.materials,0)
  rows=[{recipe,distance:1}];await until(step,()=>detail.receipt.committed===2)
  assert.equal(detail.receipt.requested,3)
 }finally{detail.dispose(bind);await sleep();pool.dispose()}
 assert.equal(key,null);assert.equal(pool.stats.bytes,0)
 const rejectedPool=surfacePool({budgetBytes:surfaceBytes(1)}),rejected=surfaceDetailResidency(rejectedPool)
 try{const run=()=>rejected.update(.25,()=>[{recipe,distance:1}],()=>assert.fail('unaffordable promotion'));run();await until(run,()=>rejected.receipt.rejected===1);run();assert.equal(rejected.receipt.requested,1)}
 finally{rejected.dispose();rejectedPool.dispose()}
})
test('real painted Veredas floor: variation of resolution never changes recipe, geometry, terrain, physical inventory or save',async()=>{
 const g=await farm(),w=g.world,scene=new T.Scene(),cache=surfaceBakeCache(),view=constructionView(g,scene,architectureCutaway(),{adaptiveDetail:true,bakeCache:cache})
 try{
  await g.settle();for(const i of [0,1,2,4,5])g.gather('0:0:'+i)
  g.craft('axe');g.gather('0:0:3','axe');for(let i=0;i<4;i++)g.craft('board')
  const room=g.previewPlan({kind:'room',from:{x:.75,z:2.25}});assert.equal(room.reason,null);g.construct(room)
  const floor=g.pieces().find(p=>p.kind==='floor'),paint=materialCatalogue['split-oak'].recipe,r=g.previewPlan({kind:'finish',key:floor.key,level:floor.level,slot:'wood',recipe:paint})
  assert.equal(r.reason,null);g.construct(r);view.reconcile()
  const root=scene.children.find(o=>o.isGroup&&o.position.distanceTo(new T.Vector3(floor.x,floor.y,floor.z))<1e-8&&o.children.some(m=>m.name==='wood')),mesh=root.children.find(m=>m.name==='wood'),base=mesh.material,geo=mesh.geometry,snapshot=w.snapshot(),revision=w.changed,structure=g.structureRevision(),colliders=w.physics.terrainCount
  const camera=new T.PerspectiveCamera();camera.position.set(floor.x,floor.y+.5,floor.z)
  assert.equal(base.map.image.width,128)
  const step=()=>view.updateMaterialDetail(camera,.25)
  step();await until(step,()=>mesh.material!==base)
  const high=mesh.material;assert.equal(high.map.image.width,512);assert.equal(high.normalMap.image.width,512);assert.equal(mesh.geometry,geo)
  assert.equal(high.map.repeat.x,base.map.repeat.x);assert.equal(high.map.rotation,base.map.rotation);assert.equal(high.map.colorSpace,base.map.colorSpace)
  camera.position.set(floor.x+20,floor.y+20,floor.z+20);step();assert.equal(mesh.material,base)
  camera.position.set(floor.x,floor.y+.5,floor.z);step();await until(step,()=>mesh.material!==base)
  assert.equal(cache.stats.writes,2);assert.equal(cache.stats.hits,1);assert.notEqual(mesh.material,high)
  camera.position.set(floor.x+20,floor.y+20,floor.z+20);step();assert.equal(mesh.material,base)
  assert.deepEqual(w.snapshot(),snapshot);assert.equal(w.changed,revision);assert.equal(g.structureRevision(),structure);assert.equal(w.physics.terrainCount,colliders)
  const back=await farm(snapshot);try{await back.settle();assert.deepEqual(back.world.data.plan,snapshot.plan)}finally{back.world.dispose()}
 }finally{view.dispose();cache.dispose();w.dispose()}
})

test('fast movement and obsolete ready replies: serialize real high leases even if transport ignores abort',async()=>{
 const raw=surfacePool({budgetBytes:surfaceBytes(1)}),requests=[],bound=[]
 // Deliberately adversarial transport: resolve a real lease even after its
 // abort. The production surfacePool cancellation is tested independently.
 const port={acquireAsync(recipe,quality,{signal}){return new Promise(resolve=>requests.push({recipe,quality,signal,resolve}))}}
 const detail=surfaceDetailResidency(port,{quality:1}),bind=(key,mat)=>bound.push({key,mat})
 let rows=[{recipe,distance:1}]
 const step=(dt=.25)=>detail.update(dt,()=>rows,bind)
 const flush=()=>new Promise(resolve=>setImmediate(resolve))
 try{
  step();assert.equal(requests.length,1)
  rows=[];step();assert.equal(requests[0].signal.aborted,true)
  rows=[{recipe:alt,distance:1}];step();assert.equal(requests.length,1,'retiring request owns admission until settlement')
  let disposed=0
  const stale=raw.acquire(requests[0].recipe,requests[0].quality);stale.material.addEventListener('dispose',()=>disposed++)
  requests[0].resolve(stale);await flush()
  assert.equal(disposed,1);assert.equal(raw.stats.bytes,0);assert.equal(bound.length,0)
  step();assert.equal(requests.length,2)
  const ready=raw.acquire(requests[1].recipe,requests[1].quality);ready.material.addEventListener('dispose',()=>disposed++)
  requests[1].resolve(ready);await flush()
  // Ready reply appears between camera samples. A zero-delta frame must
  // re-evaluate actual visibility before publishing anything.
  rows=[];step(0);assert.equal(disposed,2);assert.equal(bound.length,0);assert.equal(raw.stats.bytes,0)
  rows=[{recipe,distance:1}];step();assert.equal(requests.length,3)
  const live=raw.acquire(requests[2].recipe,requests[2].quality);live.material.addEventListener('dispose',()=>disposed++)
  requests[2].resolve(live);await flush();step(0)
  assert.equal(bound.length,1);assert.equal(bound[0].mat,live.material);assert.equal(raw.stats.bytes,surfaceBytes(1))
  detail.dispose(bind);detail.dispose(bind);assert.equal(disposed,3);assert.equal(raw.stats.bytes,0);assert.equal(bound.at(-1).mat,null)
 }finally{detail.dispose(bind);raw.dispose()}
})
test('actual shared Veredas recipe survives physical piece retirement, undo and redo without stale detail ownership',async()=>{
 const g=await farm(),w=g.world,scene=new T.Scene(),cache=surfaceBakeCache(),view=constructionView(g,scene,architectureCutaway(),{adaptiveDetail:true,bakeCache:cache})
 try{
  await g.settle();for(const i of [0,1,2,4,5])g.gather('0:0:'+i)
  g.craft('axe');g.gather('0:0:3','axe');for(let i=0;i<4;i++)g.craft('board')
  const room=g.previewPlan({kind:'room',from:{x:.75,z:2.25}});assert.equal(room.reason,null);g.construct(room);view.reconcile()
  const floor=g.pieces().find(p=>p.kind==='floor'),wall=g.pieces().find(p=>p.kind==='wall'),paint=materialCatalogue['split-oak'].recipe
  const find=(p,slot)=>scene.children.find(o=>o.isGroup&&o.position.distanceTo(new T.Vector3(p.x,p.y,p.z))<1e-8&&o.children.some(m=>m.name===slot))?.children.find(m=>m.name===slot)
  const floorMesh=find(floor,'wood'),wallMesh=find(wall,'wall'),floorFallback=floorMesh.material,wallFallback=wallMesh.material
  for(const [p,slot] of [[floor,'wood'],[wall,'wall']]){
   const proposal=g.previewPlan({kind:'finish',key:p.key,level:p.level,slot,recipe:paint});assert.equal(proposal.reason,null);g.construct(proposal);view.reconcile()
  }
  const base=floorMesh.material;assert(wallMesh.material===base,'one base lease');assert.equal(base.map.image.width,128)
  const camera=new T.PerspectiveCamera();camera.position.set(floor.x,floor.y+.5,floor.z)
  const step=()=>view.updateMaterialDetail(camera,.25)
  step();await until(step,()=>floorMesh.material!==base)
  const high=floorMesh.material;assert(wallMesh.material===high,'one high lease');let retired=0;high.addEventListener('dispose',()=>retired++)
  const erase=g.previewPlan({kind:'erase',key:wall.key,level:wall.level,from:{x:wall.x,z:wall.z}});assert.equal(erase.reason,null);g.construct(erase);view.reconcile();step()
  assert(!find(wall,'wall'),'erased wall root must leave scene');const recompiledFloor=find(floor,'wood');assert(recompiledFloor&&recompiledFloor!==floorMesh,'structural plan re-instantiates surviving pieces');assert(recompiledFloor.material===high,'recompiled painted floor keeps same high lease');assert.equal(retired,0)
  g.construct(g.previewPlan({kind:'undo'}));view.reconcile();step()
  const returned=find(wall,'wall'),returnedFloor=find(floor,'wood');assert(returned&&returned!==wallMesh&&returnedFloor&&returnedFloor!==recompiledFloor);assert(returned.material===high&&returnedFloor.material===high,'restored pieces share existing high lease')
  g.construct(g.previewPlan({kind:'undo'}));view.reconcile();step()
  assert(returned.material.map===wallFallback.map,'undo restores original finish');assert(returnedFloor.material===high,'floor still high');assert.equal(retired,0)
  g.construct(g.previewPlan({kind:'redo'}));view.reconcile();step();assert.equal(returned.material,high)
  g.construct(g.previewPlan({kind:'undo'}));view.reconcile()
  g.construct(g.previewPlan({kind:'undo'}));view.reconcile();assert(returnedFloor.material!==high&&returnedFloor.material!==base&&returnedFloor.material.map===floorFallback.map,'floor original finish restored')
  step();assert.equal(retired,1,'last painted user returned to original before high disposal')
  assert.equal(cache.stats.writes,2,'one base and one high texture bake shared by both objects')
 }finally{view.dispose();cache.dispose();w.dispose()}
})

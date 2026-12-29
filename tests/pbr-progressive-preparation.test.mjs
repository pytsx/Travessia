import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {surfacePool,surfaceBytes} from '../engine/src/pbr-surfaces.js'
import {proceduralTerrainMaterial,proceduralTerrainMaterialSteps} from '../engine/src/terrain-procedural.js'
import {regionalTerrainProfile} from '../games/divina-comedia/src/terrain-regional-profiles.js'
import {sceneTaskQueue} from '../engine/src/scene-transition.js'
const finish=iterator=>{let r;do{r=iterator.next()}while(!r.done);return r.value}
const hash=maps=>{const h=createHash('sha256');for(const map of maps)h.update(map.image.data);return h.digest('hex')}
const empty=pool=>{assert.deepEqual(pool.preparationStats,{pending:0,reservedBytes:0});assert.equal(pool.stats.materials,0);assert.equal(pool.stats.bytes,0)}
const wood={version:1,preset:'wood',seed:17},stone={version:1,preset:'stone',seed:18}
test('exact pre-change packed terrain bytes across qualities, sync and progressive, optional deposit',()=>{
  for(const [seed,quality,expected] of [
    [234892,2,'42f23503974ee0169cade1a8261e92a1c0828956dc13fb5af5937d37e68ddde7'],
    [234890,1,'640811660523bc514d728aa1aa43f85509324e1380fc6e2183759fbffab9c381'],
    [234895,0,'ec21679ce249bb4796972f953563286313634b0a936477ce50b50b7b967d1bb0']]){
    const options={...regionalTerrainProfile(seed-234890,seed),quality},a=finish(proceduralTerrainMaterialSteps(options)),b=proceduralTerrainMaterial(options)
    assert.equal(hash(a.maps),expected);assert.equal(hash(b.maps),expected);assert.equal(a.bytes,3*surfaceBytes(quality));assert.equal(a.material.customProgramCacheKey(),b.material.customProgramCacheKey())
    a.release();b.release()
  }
  const opts={recipe:{seed:81},quality:0,depositMaterial:'river-sand'},a=finish(proceduralTerrainMaterialSteps(opts)),b=proceduralTerrainMaterial(opts)
  assert.equal(a.maps.length,12);assert.equal(hash(a.maps),hash(b.maps));a.release();b.release()
})
test('one pending reservation, shared builder and waiter pin across synchronous join',()=>{
  const cost=surfaceBytes(0),pool=surfacePool({budgetBytes:cost}),a=pool.acquireSteps(wood,0),b=pool.acquireSteps(wood,0)
  assert.equal(a.next().done,false);assert.equal(b.next().done,false)
  assert.deepEqual(pool.preparationStats,{pending:1,reservedBytes:cost});assert.equal(pool.stats.materials,0)
  assert.throws(()=>pool.acquire(stone,0),/Orçamento/)
  const ready=pool.acquire(wood,0),released=[]
  for(const map of [ready.material,ready.material.map,ready.material.normalMap,ready.material.roughnessMap])map.addEventListener('dispose',()=>released.push(map))
  ready.release();assert.equal(released.length,0)
  const first=a.next();assert.equal(first.done,true);assert.equal(first.value.material,ready.material);first.value.release()
  assert.equal(released.length,0)
  const second=b.next();assert.equal(second.done,true);assert.equal(second.value.material,ready.material);second.value.release();second.value.release()
  assert.equal(released.length,4);empty(pool);pool.dispose()
})
test('cancel, close and rapid preset reacquisition do not retain reservations or published textures',()=>{
  const pool=surfacePool(),a=pool.acquireSteps(wood,0),b=pool.acquireSteps(wood,0)
  a.next();b.next();a.return();assert.equal(pool.preparationStats.pending,1);b.return();empty(pool)
  for(const recipe of [stone,wood,stone]){const job=pool.acquireSteps(recipe,0);job.next();job.next();job.return();empty(pool)}
  const job=pool.acquireSteps(wood,0);job.next();pool.dispose();empty(pool);assert.throws(()=>job.next(),/Pool encerrado/)
  const next=surfacePool(),c=next.acquireSteps(wood,0);c.next();const lease=next.acquire(wood,0);let disposed=0;lease.material.addEventListener('dispose',()=>disposed++)
  next.dispose();lease.release();assert.throws(()=>c.next(),/Pool encerrado/);assert.equal(disposed,1);empty(next)
})
test('cancel after layer ownership transfers releases both live and partial maps; diagnostic failure also releases',()=>{
  const pool=surfacePool(),job=proceduralTerrainMaterialSteps({recipe:{seed:71},quality:0,pool})
  while(pool.stats.materials<1||pool.preparationStats.pending<1)assert.equal(job.next().done,false)
  job.return();empty(pool)
  assert.throws(()=>proceduralTerrainMaterial({recipe:{seed:71},quality:0,pool,preparationMark(label){if(label==='pbr-soil')throw Error('observer')}}),/observer/)
  empty(pool)
  const resumed=finish(proceduralTerrainMaterialSteps({recipe:{seed:71},quality:0,pool}));assert.equal(resumed.maps.length,9);resumed.release();empty(pool);pool.dispose()
})
test('production queue runs several bounded material blocks per frame; cancellation closes a partial destination',()=>{
  let time=0,material
  const pool=surfacePool(),queue=sceneTaskQueue({budget:3,maxSteps:8,now:()=>time})
  function* build(){const job=proceduralTerrainMaterialSteps({recipe:{seed:71},quality:0,pool});try{while(true){const r=job.next();time+=.5;if(r.done){material=r.value;return}yield}}finally{job.return()}}
  queue.add('destination',build());assert.equal(queue.step(),6);assert.equal(pool.stats.materials,0)
  queue.cancel('destination');empty(pool)
  queue.add('destination',build());while(queue.pending.length){const count=queue.step();assert.ok(count<=8)}
  assert.equal(queue.metrics.completed,1);assert.equal(queue.metrics.cancelled,1);assert.equal(queue.metrics.maxSliceMs,3);assert.equal(material.maps.length,9)
  material.release();empty(pool);queue.dispose();pool.dispose()
})

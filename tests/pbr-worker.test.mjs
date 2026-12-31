import test from 'node:test'
import assert from 'node:assert/strict'
import {Worker} from 'node:worker_threads'
import {createHash} from 'node:crypto'
import {createBrowserPbrWorkerFactory} from '../engine/src/pbr-worker-browser.js'
import {proceduralTerrainMaterial,proceduralTerrainMaterialSteps} from '../engine/src/terrain-procedural.js'
import {surfacePool,surfaceBytes} from '../engine/src/pbr-surfaces.js'
import {regionalTerrainProfile,forestMaterialProfile,forestMaterialFormation} from '../games/divina-comedia/src/terrain-regional-profiles.js'
import {meteorology} from '../engine/src/spatial-climate.js'
const hash=maps=>{const h=createHash('sha256');for(const m of maps)h.update(m.image.data);return h.digest('hex')}
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))
function environment(){
 const resources={created:0,revoked:0,workers:0,terminated:0},live=new Set()
 class BrowserWorker{
  constructor(){this.worker=new Worker(new URL('./pbr-worker-node-fixture.mjs',import.meta.url),{type:'module'});this.handlers=new Map();resources.workers++;live.add(this)}
  addEventListener(name,handler){const cb=name==='message'?data=>handler({data}):handler;this.handlers.set(handler,[name,cb]);this.worker.on(name,cb)}
  removeEventListener(name,handler){const entry=this.handlers.get(handler);if(entry){this.handlers.delete(handler);this.worker.off(...entry)}}
  postMessage(value){this.worker.postMessage(value)}
  terminate(){if(live.delete(this)){resources.terminated++;this.worker.terminate()}}
 }
 return {resources,live,env:{Blob,Worker:BrowserWorker,URL:{createObjectURL(){resources.created++;return 'blob:local'},revokeObjectURL(){resources.revoked++}},performance,setTimeout,clearTimeout}}
}
async function finish(iterator){for(let i=0;i<5000;i++){const r=iterator.next();if(r.done)return r.value;await sleep(2)}throw Error('worker timeout')}
test('exact q2 authored Vendaval texture bytes produced by real worker thread and main leases',async()=>{
 const {resources,live,env}=environment(),factory=createBrowserPbrWorkerFactory('embedded',env)
 const opts={...regionalTerrainProfile(2,234892),quality:2},job=proceduralTerrainMaterialSteps({...opts,workerFactory:factory})
 assert.equal(job.next().done,false);assert.equal(factory.stats.pending,1)
 const result=await finish(job)
 assert.equal(hash(result.maps),'42f23503974ee0169cade1a8261e92a1c0828956dc13fb5af5937d37e68ddde7')
 const stats=factory.stats;assert.equal(stats.started,3);assert.equal(stats.completed,3);assert.equal(stats.pending,0);assert.equal(stats.transferredBytes,9*512*512*4);assert.ok(stats.workerPaintMs>0&&stats.workerWallMs>=stats.workerPaintMs)
 assert.equal(resources.created,resources.revoked);assert.equal(resources.workers,resources.terminated);assert.equal(live.size,0)
 assert.equal(resources.workers,1);assert.equal(stats.workersCreated,1);assert.equal(stats.workersReused,2);assert.equal(stats.workersTerminated,1)
 result.release()
})
test('cancel partially active worker, no pending reservation, new generation cannot adopt stale maps',async()=>{
 const {resources,live,env}=environment(),factory=createBrowserPbrWorkerFactory('embedded',env),pool=surfacePool({workerFactory:factory})
 const recipe={version:1,preset:'wood',seed:8},a=pool.acquireSteps(recipe,0)
 a.next();assert.equal(pool.preparationStats.pending,1);assert.equal(factory.stats.pending,1)
 assert.throws(()=>pool.acquire(recipe,0),/assíncrona/)
 a.return();assert.equal(pool.stats.bytes,0);assert.equal(pool.preparationStats.pending,0);assert.equal(factory.stats.cancelled,1);assert.equal(live.size,0)
 const b=pool.acquireSteps({...recipe,seed:9},0),lease=await finish(b);assert.equal(lease.recipe.seed,9);lease.release();assert.equal(pool.stats.bytes,0)
 const c=pool.acquireSteps(recipe,0);c.next();pool.dispose();assert.equal(factory.stats.pending,0);assert.equal(live.size,0);assert.throws(()=>c.next(),/Pool encerrado/)
 assert.equal(resources.created,resources.revoked);assert.equal(resources.workers,resources.terminated)
 assert.equal(resources.workers,3);assert.equal(factory.stats.workersReused,0);assert.equal(factory.stats.workersTerminated,3)
})
test('missing or failing browser worker retains exact former blocking material behavior once, no retry storm',()=>{
 assert.equal(createBrowserPbrWorkerFactory('embedded',{}),null)
 const env={Blob,Worker:class{constructor(){throw Error('blocked')}},URL:{createObjectURL(){return 'blob:local'},revokeObjectURL(){}},performance,setTimeout,clearTimeout}
 const factory=createBrowserPbrWorkerFactory('embedded',env),opts={recipe:{seed:81},quality:0},job=proceduralTerrainMaterialSteps({...opts,workerFactory:factory})
 const got=job.next();assert.equal(got.done,true);assert.equal(factory.stats.started,1);assert.equal(factory.stats.failures,1);assert.equal(factory.stats.pending,0)
 const baseline=proceduralTerrainMaterial(opts);assert.equal(hash(got.value.maps),hash(baseline.maps));got.value.release();baseline.release()
})
test('malformed or stale worker ticket fails closed and cannot publish transferred data',async()=>{
 let terminated=0,revoked=0
 class BadWorker{
  constructor(){this.handlers=new Map()}
  addEventListener(k,f){this.handlers.set(k,f)}
  removeEventListener(k){this.handlers.delete(k)}
  postMessage(r){setTimeout(()=>this.handlers.get('message')?.({data:{version:1,id:r.id+1,paintMs:1,maps:[new Uint8Array(4),new Uint8Array(4),new Uint8Array(4)]}}),1)}
  terminate(){terminated++}
 }
 const env={Blob,Worker:BadWorker,URL:{createObjectURL:()=> 'blob:local',revokeObjectURL(){revoked++}},performance,setTimeout,clearTimeout},factory=createBrowserPbrWorkerFactory('embedded',env)
 const opts={recipe:{seed:81},quality:0},result=await finish(proceduralTerrainMaterialSteps({...opts,workerFactory:factory})),baseline=proceduralTerrainMaterial(opts)
 assert.equal(hash(result.maps),hash(baseline.maps));assert.equal(factory.stats.failures,1);assert.equal(factory.stats.completed,0);assert.equal(factory.stats.pending,0);assert.equal(terminated,1);assert.equal(revoked,1)
 result.release();baseline.release()
})

test('scoped worker is exclusive, released between batches, default requests remain independent',async()=>{
 const {resources,live,env}=environment(),factory=createBrowserPbrWorkerFactory('embedded',env)
 const batch=factory.beginBatch();assert.equal(factory.beginBatch(),null)
 const pool=surfacePool({workerFactory:batch}),recipe={version:1,preset:'wood',seed:8}
 const first=await finish(pool.acquireSteps(recipe,0));first.release()
 assert.equal(live.size,1);assert.equal(factory.stats.pending,0);assert.equal(factory.stats.workersCreated,1)
 assert.equal(factory({recipe,n:128,packed:false,onResult(){throw Error('Unexpected competing result')},onError(){}}),null)
 assert.equal(factory.beginBatch(),null)
 const second=await finish(pool.acquireSteps({...recipe,seed:9},0));second.release()
 assert.equal(factory.stats.workersReused,1);batch.close();batch.close();pool.dispose();assert.equal(live.size,0)
 assert.equal(batch({recipe,n:128,packed:false,onResult(){},onError(){}}),null)
 const next=surfacePool({workerFactory:factory}),third=await finish(next.acquireSteps(recipe,0));third.release();next.dispose()
 assert.equal(resources.workers,2);assert.equal(resources.terminated,2);assert.equal(factory.stats.workersTerminated,2)
 assert.equal(resources.created,resources.revoked);assert.equal(live.size,0)
})
test('cancel terrain batch while active or after first map response cannot retain a worker',async()=>{
 const {resources,live,env}=environment(),factory=createBrowserPbrWorkerFactory('embedded',env),opts={recipe:{seed:81},quality:0}
 const first=proceduralTerrainMaterialSteps({...opts,workerFactory:factory})
 assert.equal(first.next().done,false);assert.equal(factory.stats.pending,1);first.return();assert.equal(factory.stats.pending,0);assert.equal(live.size,0)
 const second=proceduralTerrainMaterialSteps({...opts,workerFactory:factory})
 assert.equal(second.next().done,false)
 while(factory.stats.pending)await sleep(2)
 // Worker has completed first layer, iterator has not resumed to take its
 // lease yet. Returning it must close even this retained idle worker.
 assert.equal(live.size,1);second.return();assert.equal(live.size,0);assert.equal(factory.stats.pending,0)
 const third=await finish(proceduralTerrainMaterialSteps({...opts,workerFactory:factory}));const baseline=proceduralTerrainMaterial(opts)
 assert.equal(hash(third.maps),hash(baseline.maps));third.release();baseline.release()
 assert.equal(resources.workers,3);assert.equal(resources.terminated,3);assert.equal(resources.created,resources.revoked);assert.equal(factory.stats.workersReused,2)
})
test('explicit batch close while request active notifies cancellation once and can start fresh',()=>{
 const {resources,live,env}=environment(),factory=createBrowserPbrWorkerFactory('embedded',env),batch=factory.beginBatch(),errors=[]
 batch({recipe:{version:1,preset:'wood',seed:8},n:128,packed:false,onResult(){throw Error('Cancelled request published')},onError(reason){errors.push(reason)}})
 assert.equal(factory.stats.pending,1);batch.close();batch.close()
 assert.deepEqual(errors,['worker-batch-closed']);assert.equal(factory.stats.cancelled,1);assert.equal(factory.stats.failures,0);assert.equal(factory.stats.pending,0);assert.equal(live.size,0)
 const fresh=factory.beginBatch();assert(fresh);fresh.close();assert.equal(resources.created,resources.revoked);assert.equal(resources.workers,resources.terminated)
})
test('malformed second ticket on retained worker fails closed, byte-identical CPU fallback',async()=>{
 let terminated=0,revoked=0,created=0,requests=0
 const {paintPacked}=await import('../engine/src/pbr-texture.js')
 class StaleWorker{
  constructor(){this.handlers=new Map();created++}
  addEventListener(k,f){this.handlers.set(k,f)}
  removeEventListener(k){this.handlers.delete(k)}
  postMessage(r){requests++;setTimeout(()=>{
   const maps=paintPacked(r.recipe,r.n,r.packed)
   this.handlers.get('message')?.({data:{version:1,id:requests===2?r.id-1:r.id,paintMs:1,maps}})
  },1)}
  terminate(){terminated++}
 }
 const env={Blob,Worker:StaleWorker,URL:{createObjectURL:()=> 'blob:local',revokeObjectURL(){revoked++}},performance,setTimeout,clearTimeout},factory=createBrowserPbrWorkerFactory('embedded',env)
 const opts={recipe:{seed:81},quality:0},result=await finish(proceduralTerrainMaterialSteps({...opts,workerFactory:factory})),baseline=proceduralTerrainMaterial(opts)
 assert.equal(hash(result.maps),hash(baseline.maps));assert.equal(factory.stats.completed,1);assert.equal(factory.stats.failures,1);assert.equal(factory.stats.pending,0);assert.equal(factory.stats.workersReused,1)
 assert.equal(created,1);assert.equal(terminated,1);assert.equal(revoked,1);assert.equal(requests,2)
 result.release();baseline.release()
})

test('one finite batch preserves structural moss and spatial/deposit map bytes across four paints',async()=>{
 const seed=234890,field=meteorology({seed,cell:26,frontProfile:'air-mass-v2'}),game={climate:{field}},bounds={minX:-20,maxX:20,minZ:-20,maxZ:20}
 for(const spatial of [false,true]){
  const {resources,live,env}=environment(),factory=createBrowserPbrWorkerFactory('embedded',env)
  const opts={recipe:{seed,...forestMaterialProfile(game,{spatial})},quality:0,
   regionalWetness:{bounds,...(spatial?{formationAt:forestMaterialFormation({climate:{field}})}:{})},depositMaterial:'river-sand'}
  const actual=await finish(proceduralTerrainMaterialSteps({...opts,workerFactory:factory})),baseline=proceduralTerrainMaterial(opts)
  try{
   assert.equal(hash(actual.maps),hash(baseline.maps));assert.equal(actual.bytes,baseline.bytes);assert.equal(actual.ownedResources.length,baseline.ownedResources.length)
   assert.equal(factory.stats.completed,4);assert.equal(factory.stats.transferredBytes,4*3*128*128*4)
   assert.equal(factory.stats.workersCreated,1);assert.equal(factory.stats.workersReused,3);assert.equal(factory.stats.workersTerminated,1)
   assert.equal(resources.created,resources.revoked);assert.equal(live.size,0)
  }finally{actual.release();baseline.release()}
 }
})

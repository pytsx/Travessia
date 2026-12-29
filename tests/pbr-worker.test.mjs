import test from 'node:test'
import assert from 'node:assert/strict'
import {Worker} from 'node:worker_threads'
import {createHash} from 'node:crypto'
import {createBrowserPbrWorkerFactory} from '../engine/src/pbr-worker-browser.js'
import {proceduralTerrainMaterial,proceduralTerrainMaterialSteps} from '../engine/src/terrain-procedural.js'
import {surfacePool,surfaceBytes} from '../engine/src/pbr-surfaces.js'
import {regionalTerrainProfile} from '../games/divina-comedia/src/terrain-regional-profiles.js'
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

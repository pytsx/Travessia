import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {Worker} from 'node:worker_threads'
import {surfacePool,surfaceBytes,surfaceBakeCache,surfaceRecipe} from '../engine/src/pbr-surfaces.js'
import {materialCatalogue} from '../engine/src/material-catalogue.js'
import {createBrowserPbrWorkerFactory} from '../engine/src/pbr-worker-browser.js'
const recipe=materialCatalogue['split-oak'].recipe,raw=q=>12*(128*2**q)**2
const maps=m=>[m.map,m.normalMap,m.roughnessMap].map(t=>t.image.data)
const hash=m=>createHash('sha256').update(Buffer.concat(maps(m))).digest('hex')
test('exact pooled and detached CPU bytes; independent mutation, LRU, pack and quality keys',()=>{
 const cache=surfaceBakeCache({budgetBytes:3*raw(0)}),a=surfacePool({bakeCache:cache}),b=surfacePool({bakeCache:cache}),packed=surfacePool({bakeCache:cache,packNormalRoughness:true})
 try{
  const first=a.acquire(recipe,0),expected=hash(first.material),same=a.acquire(recipe,0)
  assert.equal(same.material,first.material);assert.equal(cache.stats.writes,1);assert.equal(cache.stats.hits,0)
  maps(first.material)[0][0]^=255;assert.notEqual(hash(first.material),expected);first.release();same.release();assert.equal(a.stats.bytes,0)
  const second=b.acquire(recipe,0);assert.equal(hash(second.material),expected);assert.notEqual(second.material,first.material);second.release();assert.equal(cache.stats.hits,1)
  const pack=packed.acquire(recipe,0);assert.notEqual(hash(pack.material),expected);pack.release();assert.equal(cache.stats.writes,2)
  const r2=surfaceRecipe({...recipe,seed:13}),r3=surfaceRecipe({...recipe,seed:14})
  a.acquire(r2,0).release();b.acquire(recipe,0).release();a.acquire(r3,0).release()
  assert.equal(cache.stats.entries,3);assert.equal(cache.stats.bytes,3*raw(0));assert.equal(cache.stats.evictions,1)
  b.acquire(recipe,0).release();assert.equal(cache.stats.hits,3)
  const before=cache.stats.writes;a.acquire(recipe,1).release();assert.equal(cache.stats.writes,before) // oversize no cache eviction
  assert.equal(cache.stats.bytes,3*raw(0))
  cache.dispose();assert.equal(cache.stats.bytes,0);const fresh=a.acquire(recipe,0);assert.equal(hash(fresh.material),expected);fresh.release();assert.equal(cache.stats.bytes,0)
 }finally{a.dispose();b.dispose();packed.dispose();cache.dispose()}
})
function workerEnvironment(){
 const live=new Set()
 class BrowserWorker{
  constructor(){this.worker=new Worker(new URL('./pbr-worker-node-fixture.mjs',import.meta.url),{type:'module'});this.handlers=new Map();live.add(this)}
  addEventListener(name,handler){const cb=name==='message'?data=>handler({data}):handler;this.handlers.set(handler,[name,cb]);this.worker.on(name,cb)}
  removeEventListener(name,handler){const e=this.handlers.get(handler);if(e){this.handlers.delete(handler);this.worker.off(...e)}}
  postMessage(v){this.worker.postMessage(v)}
  terminate(){live.delete(this);this.worker.terminate()}
 }
 return {live,env:{Blob,Worker:BrowserWorker,URL:{createObjectURL:()=> 'blob:local',revokeObjectURL(){}},performance,setTimeout,clearTimeout}}
}
async function finish(iterator){for(let i=0;i<10000;i++){const r=iterator.next();if(r.done)return r.value;await new Promise(r=>setTimeout(r,1))}throw Error('worker deadline')}
test('real worker repeat dispatch suppressed, cancellation does not publish or reserve, disposed GPU maps stay disposed',async()=>{
 const {live,env}=workerEnvironment(),workerFactory=createBrowserPbrWorkerFactory('embedded',env),cache=surfaceBakeCache({budgetBytes:raw(2)}),a=surfacePool({bakeCache:cache,workerFactory}),b=surfacePool({bakeCache:cache,workerFactory})
 try{
  const first=await finish(a.acquireSteps(recipe,2)),digest=hash(first.material)
  let disposed=0;first.material.map.addEventListener('dispose',()=>disposed++)
  const initial=workerFactory.stats.started;assert.equal(initial,1);first.release();assert.equal(disposed,1);assert.equal(a.stats.bytes,0)
  const abandoned=b.acquireSteps(recipe,2);assert.equal(abandoned.next().done,false);abandoned.return();assert.equal(b.preparationStats.reservedBytes,0);assert.equal(workerFactory.stats.started,initial)
  const second=await finish(b.acquireSteps(recipe,2));assert.equal(hash(second.material),digest);assert.notEqual(second.material.map,first.material.map);second.release();assert.equal(workerFactory.stats.started,initial);assert.equal(cache.stats.hits,1)
  const different=surfaceRecipe({...recipe,seed:82}),job=a.acquireSteps(different,2);job.next();assert.equal(workerFactory.stats.started,initial+1);job.return();assert.equal(workerFactory.stats.cancelled,1);assert.equal(a.preparationStats.pending,0);assert.equal(cache.stats.writes,1)
  // Wait for a real worker result, enter the cache copy, then cancel
  // before the complete set is published. No partial entry survives.
  const partial=a.acquireSteps(different,2);partial.next()
  const completed=workerFactory.stats.completed
  for(let i=0;workerFactory.stats.completed===completed;i++){assert(i<5000);await new Promise(r=>setTimeout(r,2))}
  assert.equal(partial.next().done,false);partial.return()
  assert.equal(cache.stats.writes,1);assert.equal(a.preparationStats.pending,0);assert.equal(cache.stats.bytes,raw(2))
  const cold=await finish(a.acquireSteps(different,2));assert.notEqual(hash(cold.material),digest);cold.release();assert.equal(cache.stats.writes,2);assert.equal(cache.stats.evictions,1);assert.equal(cache.stats.bytes,raw(2));assert.equal(live.size,0)
 }finally{a.dispose();b.dispose();cache.dispose()}
})

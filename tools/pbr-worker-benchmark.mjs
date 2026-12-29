// Real worker + real capped frame queue, fixed-rate wall clock scheduling;
// synthetic 2 ms main-thread contention is not a physical-GPU benchmark.
import {Worker} from 'node:worker_threads'
import {createHash} from 'node:crypto'
import {createBrowserPbrWorkerFactory} from '../engine/src/pbr-worker-browser.js'
import {proceduralTerrainMaterialSteps} from '../engine/src/terrain-procedural.js'
import {sceneTaskQueue} from '../engine/src/scene-transition.js'
import {regionalTerrainProfile} from '../games/divina-comedia/src/terrain-regional-profiles.js'
class BrowserWorker{
 constructor(){this.worker=new Worker(new URL('../tests/pbr-worker-node-fixture.mjs',import.meta.url),{type:'module'});this.handlers=new Map()}
 addEventListener(name,handler){const cb=name==='message'?data=>handler({data}):handler;this.handlers.set(handler,[name,cb]);this.worker.on(name,cb)}
 removeEventListener(name,handler){const entry=this.handlers.get(handler);if(entry){this.handlers.delete(handler);this.worker.off(...entry)}}
 postMessage(value){this.worker.postMessage(value)}
 terminate(){this.worker.terminate()}
}
const env={Blob,Worker:BrowserWorker,URL:{createObjectURL:()=> 'blob:local',revokeObjectURL(){}},performance,setTimeout,clearTimeout}
const options={...regionalTerrainProfile(2,234892),quality:2}
const q95=a=>[...a].sort((x,y)=>x-y)[Math.ceil(a.length*.95)-1]
const results=[]
for(const fps of [30,60,30]){
 const factory=createBrowserPbrWorkerFactory('embedded',env),queue=sceneTaskQueue({budget:3,maxSteps:8}),frames=[]
 let result,steps=0
 function* stage(){const iterator=proceduralTerrainMaterialSteps({...options,workerFactory:factory});try{while(true){const r=iterator.next();steps++;if(r.done){result=r.value;return}yield}}finally{iterator.return()}}
 queue.add('destination',stage())
 const start=performance.now(),interval=1000/fps
 while(queue.pending.length){
   const t=performance.now()
   while(performance.now()-t<2){} // fixed synthetic main CPU load
   const stamp=performance.now();queue.step();frames.push(performance.now()-stamp)
   const next=start+frames.length*interval
   if(queue.pending.length)await new Promise(r=>setTimeout(r,Math.max(0,next-performance.now())))
 }
 const ready=performance.now()-start,hash=createHash('sha256');for(const map of result.maps)hash.update(map.image.data)
 results.push({fps,readyMs:ready,frames:frames.length,steps,frameSliceP95:q95(frames),frameSliceMax:Math.max(...frames),queue:queue.metrics,worker:factory.stats,sha256:hash.digest('hex')})
 result.release();queue.dispose()
}
console.log(JSON.stringify({caveat:'Real worker_threads using exact worker entry; 30/60Hz wall schedule and 2ms synthetic main CPU contention, not actual gameplay or hardware FPS.',results},null,2))

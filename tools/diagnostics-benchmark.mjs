// Deterministic recorder-only cost benchmark (not device FPS).
import {recorder} from '../engine/src/diagnostics.js'
const N=30000,labels=Array.from({length:40},(_,i)=>'system-'+i)
const environment={performance:{}}
function run(enabled,detailed){
 let t=0,clockCalls=0
 globalThis.gc?.()
 const heapBefore=process.memoryUsage().heapUsed
 const m=recorder(()=>{clockCalls++;return t},8192,{enabled,detailed,environment})
 const start=performance.now()
 for(let i=0;i<N;i++){
  const framesMs=i%18===0?55:i%97===0?120:16.67
  m.begin(t,true,t,{mode:'play',map:i<15000?0:1,camera:i%4500<2250?'1p':'3p',quality:1,post:true,
    width:1100,height:680,internalWidth:880,internalHeight:544,scale:.8,rain:i%2===0})
  for(const label of labels){t+=.02;m.mark(label)}
  m.event('npcVivos',4);m.event('chuva',.58);m.event('projeteisAtivos',2)
  if(m.wantsResources)m.resources({knownPostColorBytes:4096,sceneSample:{nodes:100}})
  m.end();t+=framesMs-.8
 }
 m.begin(t,false,t)
 const ms=performance.now()-start
 const report=m.report(),jsonBytes=Buffer.byteLength(JSON.stringify(report))
 globalThis.gc?.()
 const retainedHeapDelta=process.memoryUsage().heapUsed-heapBefore
 m.dispose()
 return {enabled,detailed,frames:N,elapsedMs:ms,usPerFrame:ms*1000/N,clockCalls,reportFrames:report.frames,
   stalls:report.stalls.length,stallDropped:report.dropped,groups:report.renderGroups.length,resourceSamples:report.resources.samples.length,
   jsonBytes,retainedHeapDelta,gcExplicit:typeof globalThis.gc==='function'}
}
const results=[]
for(let i=0;i<4;i++)for(const [enabled,detailed] of i%2?[[true,true],[true,false],[false,false]]:[[false,false],[true,false],[true,true]])results.push(run(enabled,detailed))
console.log(JSON.stringify({description:'Same 30000 deterministic recorder-only calls, no renderer, no device FPS; retained heap is Node process observation, not allocation count.',results},null,2))

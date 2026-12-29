import {performance} from 'node:perf_hooks'
import {createVegetationReaction} from '../engine/src/vegetation-reaction.js'
const r=createVegetationReaction()
const contacts=Array.from({length:256},(_,n)=>({id:'patch:row:'+String(n).padStart(4,'0'),profile:'grass',weight:.5,direction:[1,0,0]}))
const times=new Float64Array(1200)
for(let t=1;t<=1500;t++){
  const start=performance.now();r.begin(t,true,contacts);r.advance(t)
  if(t>300)times[t-301]=performance.now()-start
}
times.sort()
console.log(JSON.stringify({sample:'synthetic fixed-step CPU only; excludes host spatial query, render, matrix upload, GPU',active:r.activeCount,stateBytes:r.stateBytes,
  p50:times[Math.floor(times.length*.5)],p95:times[Math.floor(times.length*.95)],p99:times[Math.floor(times.length*.99)]}))

// Deterministic bounded host workload, not a browser/GPU performance claim.
// Same packed row density as the observed normal Selva (~29.6k rows).
import {performance} from 'node:perf_hooks'
import {campaignVegetationResponse} from '../games/divina-comedia/src/vegetation-response.js'
const patches=new Map()
let random=1941
function rnd(){random=(Math.imul(random,1664525)+1013904223)>>>0;return random/4294967296}
for(let x=-7;x<=7;x++)for(let z=-7;z<=7;z++){
 const data=new Float32Array(132*7)
 for(let j=0;j<data.length;j+=7){data[j]=x*8+rnd()*8;data[j+1]=0;data[j+2]=z*8+rnd()*8;data[j+3]=6;data[j+4]=6;data[j+5]=rnd()*6.28;data[j+6]=.66}
 patches.set(x+','+z,data)
}
const tree={kind:'tree'},host=campaignVegetationResponse(patches,[],[{source:tree,descriptor:{reactionId:'t:0'}}],'bench')
const p={x:0,z:0,r:.38,grounded:true},times=[]
for(let i=0;i<10000;i++){
 p.x=Math.sin(i/200)*5;p.z=Math.cos(i/200)*5
 const start=performance.now()
 host.frame();if(i%7===0)host.wall(tree,2,1);host.begin(p,0);host.finish()
 if(i>999)times.push(performance.now()-start)
}
times.sort((a,b)=>a-b)
const percentile=q=>times[Math.floor((times.length-1)*q)]
console.log(JSON.stringify({sample:'synthetic host fixed-step CPU with actual packed query, excludes renderer/upload/GPU',...host.stats,ms:{p50:percentile(.5),p95:percentile(.95),p99:percentile(.99)}}))

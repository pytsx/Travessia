// Deterministic CPU-only comparison. Measures the actual awareness/brain
// and blocked() visibility code, not FPS. No game state or hardware claims.
import { performance } from 'node:perf_hooks'
import { awareness,observe,createAgentBrain,createPerceptionScheduler,blocked,indexObstacles } from '@travessia/engine'
import { createNavigationMesh,routePlanner } from '@travessia/engine/navigation'
const quantile=(samples,p)=>samples.slice().sort((a,b)=>a-b)[Math.floor((samples.length-1)*p)]
const field=Array.from({length:80},(_,i)=>({x:(i%10-5)*3.8,z:(Math.floor(i/10)-4)*3.8,r:.45+(i%3)*.15}))
indexObstacles(field)
const actors=n=>Array.from({length:n},(_,i)=>{
 const d=[4,10,20][i%3],a=(i*2.399963229728653)%(Math.PI*2),x=d*Math.sin(a),z=-d*Math.cos(a)
 return {id:String(i).padStart(3,'0'),x,z,yaw:Math.atan2(-x,z)}
})
function measure(n,modern){
 const data=actors(n),brains=data.map(()=>modern?createAgentBrain({range:12,halfAngle:1.68,memory:4}):awareness({range:12,halfAngle:1.68,memory:4}))
 const scheduler=createPerceptionScheduler({budget:64}),times=[],grants=new Uint32Array(n),last=new Float64Array(n).fill(-1)
 let rays=0,scans=0,maxGap=0
 const target={x:0,z:0}
 const clear=(a,b)=>{rays++;return !blocked(field,a,b)}
 for(let i=0;i<660;i++){
  const t=i/60;target.x=.8*Math.sin(t);target.z=.8*Math.cos(t);const noise=i%180<60?8:0,s=performance.now()
  const selected=modern?scheduler.select(t,data.map((a,j)=>({id:a.id,dueAt:brains[j].next}))):null
  for(let j=0;j<n;j++){
   const b=brains[j],a=data[j],due=modern?selected.has(a.id):t>=b.next
   if(due){scans++;grants[j]++;if(last[j]>=0)maxGap=Math.max(maxGap,t-last[j]);last[j]=t}
   if(modern){if(due)b.observe(t,a,target,{clear,noise});else b.read(t)}
   else observe(b,t,a,target,{clear,noise})
  }
  if(i>=60)times.push(performance.now()-s)
 }
 return {agents:n,mode:modern?'brain':'legacy',ticks:660,scans,rays,agentsSampled:grants.filter(n=>n>0).length,maxSampleGapMs:Math.round(maxGap*1000),p50Ms:+quantile(times,.5).toFixed(3),p95Ms:+quantile(times,.95).toFixed(3),...(modern?scheduler.stats():{})}
}
function geometry(){
 const positions=[],indices=[]
 for(let z=0;z<20;z++)for(let x=0;x<20;x++){
  if(x>=8&&x<11&&z>=3&&z<14)continue
  const b=positions.length/3;positions.push(x,0,z,x,0,z+1,x+1,0,z,x+1,0,z+1);indices.push(b,b+1,b+2,b+3,b+2,b+1)
 }
 return {positions,indices}
}
async function routes(n){
 const mesh=await createNavigationMesh({...geometry(),cellSize:.25,cellHeight:.15})
 if(!mesh)throw Error('Native navigation mesh unavailable')
 const planner=routePlanner(mesh,{height:()=>0},{agents:n,queries:4})
 const a=Array.from({length:n},(_,i)=>({x:2+(i%5)*.35,z:4+(i%14)*.7}))
 const goals=a.map((_,i)=>i%5===0?{x:9,z:8}:{x:16,z:4+(i%14)*.7})
 try{for(let tick=0;tick<60;tick++){planner.begin();for(let j=0;j<n;j++)planner.waypoint(a[j],goals[j],j)}return {...planner.stats}}
 finally{planner.dispose()}
}
for(const n of [20,100,500]){
 // Warm both implementations, alternate order, and report the median
 // of three per-run percentiles rather than the fastest observed run.
 measure(n,false);measure(n,true)
 const before=[],after=[]
 for(let i=0;i<3;i++){if(i%2){after.push(measure(n,true));before.push(measure(n,false))}else{before.push(measure(n,false));after.push(measure(n,true))}}
 const summarize=m=>({...m[0],p50Ms:quantile(m.map(v=>v.p50Ms),.5),p95Ms:quantile(m.map(v=>v.p95Ms),.5)})
 const navigation=await routes(n)
 console.log(JSON.stringify({before:summarize(before),after:summarize(after),navigationUnchanged:navigation}))
}

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { recorder } from '../engine/src/diagnostics.js'
test('Intervalo pertence ao quadro anterior e marcações repetidas se acumulam', () => {
  let t = 0
  const m = recorder(() => t, 2)
  m.reset('teste')
  m.begin(0, true, 0)
  t = 10
  m.mark('IA')
  t = 42
  m.mark('IA')
  m.event('onda', 3)
  m.end()
  m.begin(50, true, 50)
  t = 55
  m.end()
  m.begin(3050, false, 3050)
  const r = m.report()
  assert.equal(r.frames, 2)
  assert.equal(r.stalls[0].systemsMs.IA, 42)
  assert.equal(r.stalls[0].events.onda, 3)
  assert.equal(r.stalls[0].largest, 'IA')
  assert.equal(r.worst.unattributedMs, 2995)
  assert.equal(r.worst.largest, 'sem atribuição')
  t = 8000
  m.begin(t, true, t)
  m.end()
  m.begin(8040, false, 8040)
  assert.equal(m.report().dropped, 1)
  assert.deepEqual(
    m.report().stalls.map((s) => s.ms),
    [3000, 40],
  )
  m.reset()
  assert.equal(m.report().frames, 0)
  assert.equal(m.report().game, 'teste')
})

test('whole-run counters, bounded recent windows and configuration denominators remain distinct',()=>{
 let t=0
 const m=recorder(()=>t,4)
 m.reset('divina')
 const frame=(ms,context,events={})=>{
  m.begin(t,true,t,context);t+=2;m.mark('CPU');Object.assign(m.active,events);m.end();t+=ms-2
 }
 for(let i=0;i<8;i++)frame([10,40,60,120][i%4],{mode:'play',map:i<4?0:1,camera:i%2?'3p':'1p',quality:1,post:i>=4,width:800,height:600,internalWidth:600,internalHeight:450,scale:.75,rain:i>=4},i===5?{programsDelta:2,hdrResized:true}:{})
 m.begin(t,false,t)
 const r=m.report()
 assert.equal(r.version,2);assert.equal(r.revision,4)
 assert.equal(r.frames,8);assert.equal(r.elapsedMs,460);assert.equal(r.meanFrameMs,57.5)
 assert.equal(r.missed,6);assert.equal(r.over16Ms,6);assert.equal(r.over50Ms,4);assert.equal(r.over100Ms,2)
 assert.equal(r.budget.targets[0].fraction,.75);assert.equal(r.budget.targets[1].fraction,.75)
 assert.equal(r.budget.targets[1].headroomMs.p95,1000/30-120)
 assert.equal(r.budget.above50Ms.fraction,.5);assert.equal(r.budget.above100Ms.fraction,.25)
 assert.equal(r.quantiles.samples,4);assert.equal(r.p50FrameMs,40);assert.equal(r.p95FrameMs,120);assert.equal(r.p99FrameMs,120)
 assert.equal(r.stalls.length+r.dropped,r.missed)
 assert.equal(r.renderGroups.reduce((n,g)=>n+g.frames,0),r.frames)
 assert.equal(r.renderGroups.reduce((n,g)=>n+g.missed,0),r.missed)
 assert.equal(r.renderGroups.reduce((n,g)=>n+g.elapsedMs,0),r.elapsedMs)
 assert.equal(r.renderGroups.reduce((n,g)=>n+g.resizeFrames,0),1)
 assert.equal(r.renderGroups.reduce((n,g)=>n+g.programChangeFrames,0),1)
 assert.equal(r.totalsMs.CPU,16)
 assert.equal(r.callbackTotalMs,16)
 assert.equal(r.gpu.count,0);assert.equal(r.gpu.mean,null)
 assert.equal(r.memory.jsHeap.usedBytes,null)
})

test('configuration cardinality and stalls are bounded; disabled recorder has no frame allocations or callbacks',()=>{
 let t=0,calls=0
 const m=recorder(()=>{calls++;return t},8)
 for(let i=0;i<100;i++){
  m.begin(t,true,t,{map:i,quality:1});t+=1;m.mark('work');m.end();t+=49
 }
 m.begin(t,false,t)
 const r=m.report()
 assert.equal(r.frames,100);assert.equal(r.renderGroups.length,65);assert.equal(r.groupOverflowFrames,36)
 assert.equal(r.stalls.length,8);assert.equal(r.dropped,92)
 assert.equal(r.renderGroups.reduce((n,g)=>n+g.frames,0),100)
 m.setEnabled(false);const before=calls
 for(let i=0;i<100;i++){m.begin(t,true,t,{map:i});m.mark('ignored');m.event('ignored');m.end()}
 assert.equal(calls,before);assert.equal(m.active,null);assert.equal(m.report().frames,100)
 m.setEnabled(true);m.begin(t,true,t);m.end();t+=10;m.begin(t,false,t)
 assert.equal(m.report().frames,101)
})

test('detailed presentation-only frames, resource interval and async stale GPU receipts stay bounded',()=>{
 let t=0
 const m=recorder(()=>t,8,{detailed:true})
 m.begin(t,false,t,{mode:'rank-vignette',recordPresentation:true,camera:'1p'});assert.ok(m.active)
 const owner=m.active
 assert.equal(m.wantsResources,true)
 assert.equal(m.resources({knownPostColorBytes:80}),true)
 assert.equal(m.wantsResources,false)
 m.gpuCapability('available');m.gpuEvent('submitted')
 t=10;m.end();t=40;m.begin(t,false,t,{mode:'cinematic',recordPresentation:true})
 assert.equal(m.gpuSample(owner,7.5),true);assert.equal(m.gpuSample(owner,8),false)
 const second=m.active;m.gpuSample(second,3)
 t=42;m.end();t=50;m.begin(t,false,t)
 const r=m.report()
 assert.equal(r.frames,2);assert.equal(r.gpu.count,2);assert.equal(r.gpu.mean,5.25)
 assert.deepEqual(r.renderGroups.map(g=>[g.context.mode,g.gpu.count]),[['rank-vignette',1],['cinematic',1]])
 assert.equal(r.resources.count,1);assert.equal(r.resources.samples[0].estimate.knownPostColorBytes,80)
 m.reset();assert.equal(m.gpuSample(owner,10),false);assert.equal(m.report().gpu.count,0)
 m.begin(t,true,t);const stale=m.active;m.setEnabled(false);m.setEnabled(true);assert.equal(m.gpuSample(stale,8),false)
})

test('optional long task and memory receipts retain aggregate bytes/time only, never attribution',async()=>{
 let t=0,cb,disconnects=0,memoryCalls=0
 class Observer{
  static supportedEntryTypes=['longtask']
  constructor(handler){cb=handler}
  observe(options){assert.deepEqual(options,{type:'longtask',buffered:false})}
  disconnect(){disconnects++}
 }
 const env={PerformanceObserver:Observer,performance:{memory:{usedJSHeapSize:167e6,totalJSHeapSize:200e6,jsHeapSizeLimit:1e9},
   async measureUserAgentSpecificMemory(){memoryCalls++;return {bytes:1234,breakdown:[{attribution:[{url:'private'}]}]}}}}
 const m=recorder(()=>t,4,{detailed:true,environment:env})
 cb({getEntries:()=>[{startTime:5,duration:90,attribution:[{containerSrc:'private'}]}]})
 await m.requestMemory();await m.requestMemory()
 const r=m.report(),json=JSON.stringify(r)
 assert.equal(r.heapBytes,167e6);assert.equal(r.memory.userAgentSpecific.bytes,1234)
 assert.equal(memoryCalls,1);assert.equal(r.longTasks.count,1)
 assert.deepEqual(r.longTasks.samples,[{atMs:5,durationMs:90}]);assert.ok(!json.includes('private'))
 m.dispose();assert.equal(disconnects,1)
})

test('actual asynchronous profiler only resolves available, non-disjoint queries; no unavailability fabrication',async()=>{
 const {profiler}=await import('../engine/src/performance.js')
 let t=0,available=false,disjoint=false,resultReads=0,created=0,deleted=0,active=null
 const timer={GPU_DISJOINT_EXT:1,TIME_ELAPSED_EXT:2}
 const gl={QUERY_RESULT_AVAILABLE:3,QUERY_RESULT:4,CURRENT_QUERY:5,
  getExtension:()=>timer,isContextLost:()=>false,getParameter:()=>disjoint,
  getQuery:()=>active,createQuery:()=>({id:++created}),
  beginQuery:(_,q)=>{active=q},endQuery:()=>{active=null},
  getQueryParameter:(_,p)=>{if(p===3)return available;resultReads++;return 7e6},
  deleteQuery:()=>{deleted++}}
 const m=recorder(()=>t,8,{detailed:true}),p=profiler(gl,m)
 m.begin(0,true,0);p.begin();p.end();t=5;m.end()
 m.begin(16,true,16);p.begin();p.end();t=20;m.end()
 assert.equal(resultReads,0)
 available=true;m.begin(32,true,32);p.begin();p.end();t=35;m.end()
 assert.equal(resultReads,1);assert.equal(m.report().gpu.count,1);assert.equal(m.report().gpu.mean,7)
 disjoint=true;m.begin(48,true,48);p.begin();p.end();t=50;m.end()
 assert.equal(resultReads,1);assert.equal(m.report().gpu.counters.disjoint,1)
 assert.equal(deleted,2)
 p.dispose()
 const unsupported=profiler({...gl,getExtension:()=>null},m)
 unsupported.begin();unsupported.end();assert.equal(m.report().gpu.capability,'unsupported');assert.equal(m.report().gpu.count,1)
 unsupported.dispose()
})

test('F9 snapshot excludes subsequent frames and probe overhead; visibility discard rejects stale query',async()=>{
 let t=0,resolveMemory
 const env={performance:{measureUserAgentSpecificMemory:()=>new Promise(resolve=>{resolveMemory=resolve})}}
 const m=recorder(()=>t,4,{detailed:true,environment:env})
 m.reset('fixture')
 m.begin(0,true,0);t=3;m.end();t=20;m.begin(t,false,t)
 const exporting=m.exportReport()
 await Promise.resolve()
 m.begin(t,true,t);t=23;m.end();t=40;m.begin(t,false,t)
 resolveMemory({bytes:42})
 const saved=await exporting
 assert.equal(saved.frames,1);assert.equal(saved.elapsedMs,20);assert.equal(saved.memory.userAgentSpecific.bytes,42)
 assert.equal(m.report().frames,2)
 m.begin(t,true,t);const owner=m.active;m.end();m.suspend()
 assert.equal(m.gpuSample(owner,5),false)
})

test('GPU stage receipts keep original configuration and separate plan/submitted/skipped/invalid denominators',()=>{
 let t=0;const m=recorder(()=>t,16,{detailed:true});const start=(map,time)=>{t=time;m.begin(time,true,time,{map});return m.active};const end=()=>{t+=1;m.end()}
 const first=start(0,0);assert.ok(m.gpuPassPlan(first,'world'));assert.ok(m.gpuPassSubmitted(first,'world'));end()
 const second=start(2,16);assert.ok(m.gpuPassPlan(second,'reflection'));assert.ok(m.gpuPassSubmitted(second,'reflection'));assert.ok(m.gpuPassSkipped(second,'reflection'));end()
 const third=start(2,32);assert.ok(m.gpuPassPlan(third,'world'));assert.ok(m.gpuPassSubmitted(third,'world'));assert.ok(m.gpuPassInvalid(third,'world'));end()
 const fourth=start(2,48);assert.ok(m.gpuSample(fourth,5));end();assert.ok(m.gpuPassSample(first,'world',3));assert.equal(m.gpuPassSample(first,'world',4),false);start(2,64)
 const r=m.report();assert.equal(r.gpu.count,1);assert.equal(r.gpu.mean,5);assert.deepEqual([r.gpuPasses.world.planned,r.gpuPasses.world.submitted,r.gpuPasses.world.invalid,r.gpuPasses.world.count,r.gpuPasses.world.mean],[2,2,1,1,3]);assert.equal(r.gpuPasses.reflection.skipped,1);assert.equal(r.gpuPasses.reflection.mean,null);assert.equal(r.gpuPasses.reflection.pending,0);assert.equal(r.renderGroups.find(g=>g.context.map===0).gpuPasses.world.mean,3);assert.equal(r.renderGroups.find(g=>g.context.map===2).gpuPasses.world.count,0);m.reset();assert.equal(m.gpuPassSample(first,'world',4),false);assert.deepEqual(m.report().gpuPasses,{})
})
test('GPU pass budgets count only completed readings and retain missing values',()=>{
 const m=recorder(()=>0,16,{detailed:true})
 m.reset('budget')
 for(const ms of [null,0,17,40]){
  m.begin(0,true,0)
  const row=m.active
  m.gpuPassPlan(row,ms===null?'lighting':'world')
  if(ms==null)m.gpuPassSkipped(row,'lighting')
  else {m.gpuPassSubmitted(row,'world');m.gpuPassSample(row,'world',ms)}
  m.end()
 }
 const {world,lighting}=m.report().gpuPasses
 assert.deepEqual([world.count,world.above16_67,world.above33_33],[3,2,1])
 assert.deepEqual([lighting.count,lighting.above16_67,lighting.above33_33],[0,null,null])
})

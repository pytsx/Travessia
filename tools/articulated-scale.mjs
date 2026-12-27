import { Session } from 'node:inspector/promises'
import { prepareCharacters } from '../engine/src/character-controller.js'
import { rigidWorld, rigidStep } from '../engine/src/rigid-bodies.js'
import { quadrupedBody } from '../engine/src/articulation/public.js'
import { createQuadruped } from '../engine/src/creatures/quadruped.js'
import anatomy from './creatures/fox.json' with {type:'json'}
await prepareCharacters()
const session=new Session()
session.connect()
try{
  await session.post('HeapProfiler.enable')
  for(const count of [1,4,8]){
    const field={resolution:64,step:.5,height:()=>0}, w=rigidWorld(field), leases=[]
    const before=process.memoryUsage()
    for(let i=0;i<count;i++){
      const q=createQuadruped({recipe:anatomy,floor:field.height})
      q.apply({actor:{x:i*2-7,z:0,yaw:0},dt:rigidStep})
      const recipe=quadrupedBody(q.rig,anatomy)
      const body=w.attachBody({rig:q.rig,recipe,id:i+1})
      if(process.argv.includes('--far'))body.setDistance(60)
      body.impact(recipe.root,{x:0,y:0,z:1})
      leases.push(body)
    }
    for(let i=0;i<40;i++)w.step()
    const samples=[]
    let gap=0,spin=0
    for(let i=0;i<180;i++){
      const t=performance.now()
      w.step()
      samples.push(performance.now()-t)
      for(const b of leases){
        gap=Math.max(gap,b.frame.gap)
        spin=Math.max(spin,b.frame.spin)
      }
    }
    const after=process.memoryUsage()
    samples.sort((a,b)=>a-b)
    // Profile separately so the allocation sampler cannot bias timings.
    await session.post('HeapProfiler.startSampling',{samplingInterval:2048,
      includeObjectsCollectedByMajorGC:true,includeObjectsCollectedByMinorGC:true})
    for(let i=0;i<60;i++)w.step()
    const {profile}=await session.post('HeapProfiler.stopSampling')
    const bytes=profile.samples.reduce((n,s)=>n+s.size,0)
    console.log(JSON.stringify({count,lod:leases[0].frame.lod,bodies:w.articulatedCount,joints:w.articulatedCount-count,
      p50ms:samples[90],p95ms:samples[171],heapDelta:after.heapUsed-before.heapUsed,
      rssDelta:after.rss-before.rss,sampledBytesPerTick:bytes/60,spin,gap,
      states:leases.map(b=>b.frame.state)}))
    w.dispose()
  }
}finally{session.disconnect()}

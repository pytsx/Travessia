import { MeshBasicMaterial } from 'three'
import { actor,humans,data } from '../tests/body-rig.mjs'
import { humanoidBody } from '@travessia/engine/articulated-body'
import { prepareCharacters } from '@travessia/engine/character-controller'
import { createBodyActions,bodyClips } from '@travessia/engine/body-actions'
import { previewHost } from '../studio/body-preview.js'
import { npcDocument,compileNpc,driveNpc,fitNpcProfile } from '../studio/body-npc.js'
import { recorder } from '../engine/src/diagnostics.js'
import { cpus } from 'node:os'
import { PerformanceObserver } from 'node:perf_hooks'
import assert from 'node:assert/strict'
await prepareCharacters()

const dt=1/60
const samples={all:[]},stalls=[],gc=[]
const observer=new PerformanceObserver(events=>{
  for(const e of events.getEntries())gc.push([e.startTime,e.startTime+e.duration])
})
observer.observe({entryTypes:['gc']})
const record=recorder(()=>performance.now(),16384)
record.reset('npc')
const rounds=5
let maxBodies=0,maxJoints=0,disposals=0
function run(terrain,round){
  const measure=round>=0
  const {rig,parent,clips}=actor()
  const source=data.man
  const mesh=humans.skin(rig.root,rig.skeleton,source.points,source.joints,source.weights,source.indices,null,new MeshBasicMaterial())
  const profile=fitNpcProfile(humanoidBody(rig),rig,source)
  const spec=compileNpc(npcDocument(profile,{terrain}))
  const sim=previewHost(spec)
  const motion=humans.groundActionMotion(rig,clips,{contextual:bodyClips,floor:sim.floor})
  const pose=createBodyActions(rig,clips,motion)
  const {apply,model}=driveNpc({rig,mesh,sim,person:parent,spec,resetMotion:motion.reset,
    sample:(b,t,resolve,dt)=>pose(dt,b,spec.recipe,t,{resolve})})
  try{
    for(let i=0;i<780;i++){
      const before=performance.now()
      if(measure)record.begin(before,true,before)
      const thread=measure&&process.threadCpuUsage?.()
      const t=performance.now()
      sim.advance(dt,apply)
      const elapsed=performance.now()-t
      if(!measure)continue
      const state=model.frame?.state
      const name=state==='falling'||state==='resting'||state==='rising'?state:state?'balance':
        model.frame?.mode==='handoff'?'handoff':i<33||i>=252?'idle':i<153?'walk':'gesture'
      if(elapsed>1000/60){
        const cpu=thread&&process.threadCpuUsage(thread)
        stalls.push({round,terrain,i,name,t,elapsed,threadMs:cpu?(cpu.user+cpu.system)/1000:null})
      }
      record.mark(name)
      record.end()
      const end=performance.now()
      // Close each CPU interval here so no scene construction or I/O
      // is attributed to the last sample of a run. No GPU / rAF claim.
      record.begin(end,false,end)
      samples.all.push(elapsed)
      ;(samples[name]??=[]).push(elapsed)
      maxBodies=Math.max(maxBodies,sim.physics.articulatedCount)
      maxJoints=Math.max(maxJoints,sim.physics.articulatedJoints)
    }
    assert.equal(model.state.impacts,1)
    assert.equal(model.state.returns,1)
  }finally{
    model.dispose()
    assert.equal(sim.physics.articulatedCount,0)
    assert.equal(sim.physics.articulatedJoints,0)
    sim.dispose()
    mesh.material.dispose()
    mesh.geometry.dispose()
    rig.skeleton.dispose()
    if(measure)disposals++
  }
}
for(let i=-1;i<rounds;i++)for(const terrain of ['flat','slope','steps'])run(terrain,i)
await new Promise(resolve=>setImmediate(resolve))
await new Promise(resolve=>setImmediate(resolve))
observer.disconnect()
for(const event of stalls)event.overlappingGc=gc.filter(([a,b])=>b>event.t&&a<event.t+event.elapsed)
const summary=values=>{
  values.sort((a,b)=>a-b)
  const p=q=>Number(values[Math.ceil(q*values.length)-1].toFixed(4))
  return {ticks:values.length,p50:p(.50),p95:p(.95),p99:p(.99),max:p(1),overBudget:values.filter(x=>x>1000/60).length}
}
const {quantiles,frames}=record.report()
assert.equal(frames,samples.all.length)
record.dispose()
console.log(JSON.stringify({node:process.version,processor:cpus()[0].model,units:'ms per simulation tick, CPU only',
  rounds,warmup:1,stalls,maxBodies,maxJoints,disposals,residualBodies:0,residualJoints:0,
  cpu:Object.fromEntries(Object.entries(samples).map(([k,v])=>[k,summary(v)])),
  recorderIncludingInstrumentation:quantiles},null,2))

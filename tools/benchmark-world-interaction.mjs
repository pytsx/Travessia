// Same 20/100/120 authored native bodies, physics+projections in both cases.
// CPU observation, not graphics FPS. Warm each world and alternate order.
import { performance } from 'node:perf_hooks'
import assert from 'node:assert/strict'
import { prepareCharacters, characterController } from '@travessia/engine/character-controller'
import { blank, makeWorld, simulate, studioSpec } from '../studio/world.js'
import { studioInteractions } from '../studio/world-interaction.js'

await prepareCharacters()
const percentile=(values,p)=>values.toSorted((a,b)=>a-b)[Math.min(values.length-1,Math.floor(values.length*p))]
const make=count=>({...blank(),entities:Array.from({length:count},(_,i)=>({id:i+1,kind:'block',
  x:(i%12)*4.5-24.75,z:Math.floor(i/12)*4.5-20.25,y:0,scale:1,yaw:0,solid:true,dynamic:true}))})
function run(doc, enabled){
  const terrain=makeWorld(doc),sim=simulate(doc,terrain)
  const kcc=characterController(studioSpec,terrain.field,{splitSupport:false})
  const player={x:0,y:.9,z:0,yaw:0}
  const runtime=enabled?studioInteractions(sim,{actor:()=>player,clearSegment:(from,to,id)=>kcc.clearSegment(from,to,id)}):null
  const samples=[],resolver=[]
  try{
    for(let tick=0;tick<420;tick++){
      const start=performance.now()
      kcc.sync(sim.colliders())
      const before=performance.now()
      runtime?.step(false)
      const after=performance.now()
      sim.step(1/60)
      const positions=sim.positions()
      if(tick>=60){samples.push(performance.now()-start);resolver.push(after-before)}
      assert.equal(positions.length,doc.entities.length)
      assert.ok(positions.every(p=>[p.x,p.y,p.z].every(Number.isFinite)))
    }
    return {samples,resolver}
  }finally{runtime?.dispose();kcc.dispose();sim.dispose()}
}
const output=[]
for(const count of [20,100,120]){
  const doc=make(count), rows={baseline:[],contextual:[]}
  for(let round=0;round<3;round++)
    for(const label of round%2?['contextual','baseline']:['baseline','contextual'])
      rows[label].push(run(doc,label==='contextual'))
  for(const [label,values] of Object.entries(rows)){
    const ticks=values.flatMap(v=>v.samples), resolution=values.flatMap(v=>v.resolver)
    output.push({bodies:count,mode:label,samples:ticks.length,stepP50Ms:percentile(ticks,.5),
      stepP95Ms:percentile(ticks,.95),interactionP95Ms:percentile(resolution,.95),
      missedFixedBudget:ticks.filter(v=>v>1000/60).length})
  }
}
console.log(JSON.stringify({measurement:'Native CPU simulation + KCC proxies and pose projections; interaction tick/resolve alone; not FPS',output},null,2))

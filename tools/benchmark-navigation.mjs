// Diagnostic, not a speed gate: measure the same fixed-step simulation with the
// optional six-person Detour pilot disabled/enabled at each population level.
import assert from 'node:assert/strict'
import { createWorld } from '@travessia/engine'
import { simulation } from '../games/aurora/src/city.js'
import { cityMap } from '../games/aurora/src/map.js'
const seed=241,steps=240,dt=1/60
const percentile=(samples,q)=>samples.slice().sort((a,b)=>a-b)[Math.min(samples.length-1,Math.floor(samples.length*q))]
for(const [level,population] of [20,100,500].entries()){
  for(const navigation of [false,true]){
    const s=simulation(cityMap(seed),{navigation}),world=createWorld()
    try{
      s.level=s.traffic=level
      const before=performance.now()
      await s.prepareMotion()
      const prepareMs=performance.now()-before
      const input={forward:0,side:0}
      s.step(dt,world,input)
      const actor=s.people[0],target={x:6.8,z:-52}
      Object.assign(actor,{x:6.8,z:-58,next:0,path:[target,{x:6.8,z:-48},{x:9,z:-48},{x:9,z:-58}],
        speed:2,plan:null,navigation:null,y:0,vy:0,support:0,grounded:true})
      let peakQueries=0,previous=s.navigationStats().queries
      const samples=[]
      for(let i=0;i<steps;i++){
        const start=performance.now()
        s.step(dt,world,input)
        samples.push(performance.now()-start)
        const queries=s.navigationStats().queries
        peakQueries=Math.max(peakQueries,queries-previous);previous=queries
      }
      assert.equal(s.people.length,population)
      assert.ok(peakQueries<=2)
      const stats=s.navigationStats()
      assert.equal(stats.status,navigation?'ready':'disabled')
      assert.ok(!navigation||stats.detours>0)
      console.log(JSON.stringify({seed,steps,population,navigation,eligible:navigation?6:0,prepareMs,
        tickP50Ms:percentile(samples,0.5),tickP95Ms:percentile(samples,0.95),tickTotalMs:samples.reduce((a,b)=>a+b,0),
        peakQueries,stats}))
    }finally{s.disposeMotion();world.dispose()}
  }
}

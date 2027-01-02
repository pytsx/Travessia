// Interleave the two policies on the same actor, native step and inputs.
// Warm both branches. Time the host update only, without capture or I/O.
import {episode} from './episode.mjs'
import {writeFileSync} from 'node:fs'
import {cpus} from 'node:os'
const result={node:process.version,cpu:cpus()[0].model,rounds:8,byCase:{}}
for(const [name,force,angle] of [['ankle',24,0],['fall',100,180]]){
  const costs={A:[],B:[]},n=name==='ankle'?24:110
  for(let i=0;i<=result.rounds;i++){
    for(const id of i%2?'AB':'BA'){
      const e=episode({commands:[{tick:40,move:0,turn:0,force,angle}]},id==='B')
      try{
        for(let j=0;j<n+40;j++){
          const t=performance.now()
          e.sim.advance(1/60,e.apply)
          const ms=performance.now()-t
          if(j>=40&&!e.model.dynamic)throw Error('Unequal authority')
          if(i&&j>=40)costs[id].push(ms)
        }
      }finally{e.dispose()}
    }
  }
  for(const x of Object.values(costs))x.sort((a,b)=>a-b)
  result.byCase[name]=costs
}
writeFileSync(process.argv[2]??'dist/physical/cost.json',JSON.stringify(result))

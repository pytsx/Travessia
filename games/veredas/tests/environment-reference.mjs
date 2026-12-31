// Legitimate fixture: same terrain, actual gather/craft/till and fixed
// character controller. No invented inventory or simulated state writes.
import assert from 'node:assert/strict'
import {farm} from '../src/farming.js'
import {generate} from '../src/world.js'
export const environmentSeed=4172,environmentSlot='travessia:veredas:3:4172:regional-v1'
export async function prepareEnvironmentalGarden({single=false}={}){
 const g=await farm(generate(environmentSeed,{climatologyKey:'regional-v1'})),w=g.world
 try{
  await g.settle();for(const i of [0,1,2,4,5])g.gather('0:0:'+i);g.craft('hoe')
  for(let i=0;i<60;i++)assert(w.step(0,0))
  if(single)g.tend(g.till(2.25,1.5),'sow')
  else{
   // Native approved plot from the original spawn's reachable dry soil.
   for(let x=.75;x<=5.25;x+=1.5)for(let z=.75;z<=5.25;z+=1.5){
    if(x===.75&&z===.75)continue // real line-of-sight blocked; keep veto
    g.till(x,z)
   }
   assert.equal(w.data.beds.length,15)
  }
  return w.snapshot()
 }finally{w.dispose()}
}

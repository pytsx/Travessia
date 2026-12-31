// Formation CPU only. The result excludes rendering, RAF, I/O and the rest
// of game startup. Alternate the conditions to avoid a cold-first control.
import {genesisSteps,genesisRecipe} from '@travessia/engine/world-genesis'
import {landscape,water} from '../games/veredas/src/land.js'
import {makeWorld} from '../studio/world.js'
import {readFileSync} from 'node:fs'
import {cpus} from 'node:os'
const count=21,seed=4172
const land=landscape(seed,'regional-v1')
const rows=[]
for(const age of [0,240,100000,200000]){
 const options={seed,climate:land.climatology,step:1.5,cells:64,x0:-48,z0:-48,
   heightAt:land.heightAt,protectedAt:(x,z)=>Math.hypot(x-3,z-3)<7,
   waterAt:(x,z)=>land.margin(x,z)<1&&land.heightAt(x,z)<water?1:0,recipe:{...genesisRecipe(),age}}
 rows.push({name:'Veredas · 96 × 96 m',age,run(){
  const frames=[...genesisSteps(options)],g=frames.at(-1)
  return {frames:frames.length,fields:Object.keys(g.grid).length,coverage:g.grid.canopy.reduce((s,v)=>s+v,0)/g.grid.canopy.length}
 }})
}
if(process.argv[2]){
 const model=JSON.parse(readFileSync(process.argv[2],'utf8'))
 for(const activated of [false,true]){
  const doc=structuredClone(model)
  if(!activated)delete doc.ecology.genesis
  rows.push({name:'Studio · mesmo projeto',age:doc.ecology.genesis?.age??null,run(){
   const {field:{ecology:e}}=makeWorld(doc)
   return {trees:e.points.filter(o=>!o.layer).length,points:e.points.length}
  }})
 }
}
for(const row of rows)row.ms=[]
for(let r=-5;r<count;r++)for(let i=0;i<rows.length;i++){
 const row=rows[(i+r+rows.length*2)%rows.length]
 const start=performance.now(),metrics=row.run(),end=performance.now()
 row.metrics=metrics
 if(r>=0)row.ms.push(end-start)
}
for(const row of rows){
 row.ms=row.ms.map(ms=>+ms.toFixed(3))
 const sample=[...row.ms].sort((a,b)=>a-b)
 row.median=sample[Math.floor(count/2)];row.p95=sample[Math.ceil(.95*count)-1]
}
console.log(JSON.stringify({node:process.version,cpu:cpus()[0].model,seedVeredas:seed,warmups:5,count,rows},null,2))

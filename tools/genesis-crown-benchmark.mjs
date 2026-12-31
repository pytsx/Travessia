// CPU preparation only. No render loop, asset I/O or driver scheduling.
// Run with node --import ./tools/test-physics.mjs tools/genesis-crown-benchmark.mjs
import {cpus} from 'node:os'
import {solveCrownGrowth} from '@travessia/engine/crown-growth'
import {genesisCheckpoint} from '@travessia/engine/world-genesis'
import {Game} from '../games/divina-comedia/src/jogo.js'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {prepareCampaignLink} from '../games/divina-comedia/src/campaign-bridge-state.js'
import {layout,layoutSteps} from '../games/divina-comedia/src/mundo.js'
import {landscape} from '../games/veredas/src/land.js'
import assert from 'node:assert/strict'

const seed=234890,age=100000,rows=[],warmups=3,count=11
const g=new Game({...fresh('Encosta'),seeds:{0:seed,1:seed+1}}),plan=prepareCampaignLink(g)
try{
 const visit=g.prepareForestVisit(),trees=visit.manifest.trees.map(r=>visit.tree(r.index))
 const made=layout(0,seed,1,age),stored=structuredClone(genesisCheckpoint(made.field.genesis,made.formation))
 const land=landscape(4172,'regional-v1',true),out={},channels=['delta','rock','moisture','canopy','weathering']
 land.history.sampleAt(3,3)
 rows.push({name:'Divina · solveCrownGrowth · mesma floresta',run(){
   let bends=0
   for(const {model,descriptor} of trees){
     const c=solveCrownGrowth(model,descriptor.m.elements,g.field)
     assert(c.deficit<.001)
     if(c.passes)bends++
   }
   return {owners:trees.length,bends}
 }})
 // Evict the singleton chapter cache outside each measured interval.
 for(const mode of ['legacy','steps','checkpoint']){
   rows.push({name:'Divina · layoutSteps · '+mode,reset(){layout(0,seed+1)},run(){
     const it=mode==='legacy'?layoutSteps(0,seed):layoutSteps(0,seed,1,age,seed,mode==='checkpoint'?stored:null)
     let frames=0,row
     while(!(row=it.next()).done)if(row.value?.grid)frames++
     const field=row.value.field
     assert.equal(!!field.genesis?.restored,mode==='checkpoint')
     return {frames,objects:row.value.scenery.length,bytes:field.genesis?Object.values(field.genesis.grid).reduce((s,v)=>s+v.byteLength,0):0}
   }})
 }
 rows.push({name:'Veredas · 16 páginas residentes · 25 amostras por página',run(){
   let sum=0
   for(let j=0;j<4;j++)for(let i=0;i<4;i++)
     for(let z=0;z<5;z++)for(let x=0;x<5;x++){
       land.history.sampleAt(6*i+1.5*x,6*j+1.5*z,out,channels)
       sum+=out.delta+out.canopy
     }
   return {samples:400,channels:channels.length,sum,resident:land.history.resident}
 }})
 for(const row of rows)row.ms=[]
 for(let r=-warmups;r<count;r++)for(let i=0;i<rows.length;i++){
   const row=rows[(i+r+rows.length)%rows.length]
   row.reset?.()
   const start=performance.now(),metrics=row.run(),end=performance.now()
   if(row.metrics)assert.deepEqual(metrics,row.metrics)
   row.metrics=metrics
   if(r>=0)row.ms.push(+(end-start).toFixed(3))
 }
 for(const row of rows){
   const sorted=[...row.ms].sort((a,b)=>a-b)
   row.median=sorted[Math.floor(count/2)]
   row.p95=sorted[Math.ceil(.95*count)-1]
 }
 console.log(JSON.stringify({node:process.version,cpu:cpus()[0].model,seed,age,warmups,count,rows},null,2))
}finally{for(const game of [g,plan.next]){game.disposeForestVisit();game.disposeMotion()}}

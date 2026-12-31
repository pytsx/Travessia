// Run separately from frame timing. One cold generation per material and size,
// then five fresh leases of the same cached bytes. No simulated GPU timing.
import {performance} from 'node:perf_hooks'
import {strict as assert} from 'node:assert'
import {surfacePool,surfaceBakeCache,surfaceBytes} from '@travessia/engine/pbr-surfaces'
import {materialCatalogue} from '@travessia/engine/material-catalogue'
import {responsiveSurface} from '@travessia/engine/material-relations'

const rows=[]
for(const id of ['split-oak','split-shale','porous-earth']){
 for(const quality of [1,2]){
   const bakeCache=surfaceBakeCache()
   const pool=surfacePool({bakeCache,cooperativeFallback:true,budgetBytes:surfaceBytes(quality)})
   const {recipe}=materialCatalogue[id]
   const elapsed=[],row={id,side:128<<quality}
   try{
     for(let i=0;i<6;i++){
       const start=performance.now()
       const lease=await pool.acquireAsync(recipe,quality)
       elapsed.push(performance.now()-start)
       try{
         assert.equal(lease.material.map.image.width,row.side)
         row.mapBytes=pool.stats.bytes
         if(i===0&&quality===1){
           // Force the same optional atlas generation as an available habitat.
           // Field values cannot alter the generated atlas or its identity.
           const opt={field:{ecology:{sample:()=>0}},position:{x:0,z:0}}
           const begin=performance.now()
           const signal=responsiveSurface(lease,opt)
           try{
             await signal.ready
             row.atlasMs=performance.now()-begin
             row.atlasBytes=signal.signalBytes
             const second=performance.now()
             const other=responsiveSurface(lease,opt)
             try{
               await other.ready
               row.sharedMs=performance.now()-second
             }finally{other.dispose()}
           }finally{signal.dispose()}
         }
       }finally{lease.release()}
       assert.equal(pool.stats.bytes,0)
     }
     assert.equal(bakeCache.stats.hits,5)
     row.cache=bakeCache.stats
     row.coldMs=elapsed[0]
     row.warmMs=elapsed.slice(1)
     row.warmMedianMs=row.warmMs.toSorted((a,b)=>a-b)[2]
     rows.push(row)
   }finally{pool.dispose();bakeCache.dispose()}
 }
}
console.log(JSON.stringify({node:process.version,rows},null,2))

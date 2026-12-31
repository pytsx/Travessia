// Cold = new pool, no resident maps. Hot = normalized key with one live
// lease, including release of the second handle. Neither includes GPU upload.
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {surfacePool} from '../engine/src/pbr-surfaces.js'
const dir=process.argv[2]??'dist/material-proof'
const sources=['baseline','compare','catalogue'].map(x=>JSON.parse(readFileSync(join(dir,x+'.json'))))
const data={}
const sets=sources.map((items,s)=>items.map(({id,recipe,quality=2})=>{
  const key='ABC'[s]+'/'+id,record=data[key]={quality,cold:[],hot:[]}
  return ()=>{
    const pool=surfacePool()
    const t=performance.now(),hold=pool.acquire(recipe,quality)
    record.cold.push(performance.now()-t)
    const start=performance.now()
    for(let i=0;i<500;i++){
      const lease=pool.acquire(recipe,quality)
      assert.equal(lease.material,hold.material)
      lease.release()
    }
    record.hot.push((performance.now()-start)/500)
    record.bytes=pool.stats.bytes
    record.textures=pool.stats.textures
    hold.release()
    assert.equal(pool.stats.bytes,0)
    pool.dispose()
  }
}))
const sequence=sets[0].flatMap((f,i)=>[f,sets[1][i]]).concat(sets[2])
for(const f of sources.slice(0,2).flat()){
  const pool=surfacePool(),warm=pool.acquire(f.recipe,0)
  warm.release()
  pool.dispose()
}
for(let i=0;i<3;i++){
  for(const f of i%2?sequence.toReversed():sequence)f()
  writeFileSync(join(dir,'times.json'),JSON.stringify({node:process.version,units:'ms',rounds:i+1,data},null,2))
  console.log('round',i+1)
}

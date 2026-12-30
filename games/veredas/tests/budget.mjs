// Repeatable persistence and residency benchmark. The observer drives the
// real scheduler; the separately recorded browser route drives the KCC.
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { dual } from '../../../tools/voxel-cells/dual.mjs'
import { createVoxelField,voxelCellRecipe } from '@travessia/engine/voxel-world'
import { bakeVoxelHeightfieldSource } from '@travessia/engine/voxel-heightfield-source'
import { openWorld } from '../src/world.js'
import { size,cell } from '../src/land.js'

const results={rows:[],peak:{active:0,native:0,cached:0},node:process.version}
for(const edit of [false,true]) {
  const world=await openWorld()
  const {land,pages}=world
  for(let i=0;i<=100;i++) {
    if(i) {
      const x=(i-1)*size+3,z=3
      await world.settle({x,z})
      if(edit){
        const {center}=world.top(x,z)
        world.edit({center,revision:pages.revision,mode:'dig',workBudget:100000})
      }
    }
    const p=results.peak
    p.active=Math.max(p.active,world.active.size)
    p.native=Math.max(p.native,world.physics.terrainCount)
    p.cached=Math.max(p.cached,pages.cached)
    if([0,10,100].includes(i)){
      const text=JSON.stringify(world.snapshot())
      results.rows.push({regions:i,edit,bytes:Buffer.byteLength(text),
        deltas:pages.snapshot().deltas.length,carried:pages.carried().length})
      const copy=await openWorld(JSON.parse(text))
      assert.deepEqual(copy.pages.snapshot(),pages.snapshot())
      copy.dispose()
    }
  }
  if(!edit){
    const chunks=[3,1,3],source=bakeVoxelHeightfieldSource({...land,chunks,
      origin:[-size,0,-size],paletteSize:land.materials.length})
    const field=createVoxelField(voxelCellRecipe({version:1,seed:land.seed,
      materials:land.materials,mechanics:{version:1,profiles:land.profiles},
      chunks,cellSize:cell,ground:4,relief:0,cave:null,heightfieldSource:source}))
    const pilot=dual(field,true)
    const native=field.keys.reduce((total,k)=>total+field.mesh(k).triangles,0)
    const runtime=createVoxelField(field.cells.contract,null,{mesher:'dual'})
    const nativeDual=runtime.keys.reduce((total,k)=>total+runtime.mesh(k).triangles,0)
    assert.deepEqual(field.snapshot(),runtime.snapshot())
    const near=pages.mesh(0,0),far=pages.mesh(0,0,1)
    results.geometry={sameClosedSource:{pilotQEF:pilot[0].indices.length/3,tetra:native,nativeDual},
      centralCore:{near:near.triangles,far:far.triangles}}
  }
  world.dispose()
}
assert.ok(results.peak.active<=25 && results.peak.native<=9 && results.peak.cached<=12)
assert.ok(results.rows.slice(0,3).every(r=>r.bytes===results.rows[0].bytes))
assert.ok(results.rows.at(-1).carried===100)
console.log(results)
if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(results,null,2)+'\n')

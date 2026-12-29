// Compare completed native identity receipts without instrumenting timing.
// Only intended near-wood vertex/index counts are normalized; all other
// submitted geometry and traced native texture owners must match exactly.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
const receipts=JSON.parse(readFileSync(resolve(process.argv[2]??'dist/rounded-wood-resource-proof/proof.json'),'utf8'))
const textureKeys=r=>r.textures.map(x=>JSON.stringify(x)).sort()
const geometryKeys=r=>r.geometry.map(g=>{
 const nearWood=g.owners.some(o=>o.includes('tree:')&&o.includes('wood LOD0'))
 return JSON.stringify({owners:g.owners,type:g.type,position:nearWood?null:g.position,index:nearWood?null:g.index,attrs:g.attrs})
}).sort()
assert.equal(receipts.length,4)
for(const [i,j] of [[0,1],[3,2],[0,3],[1,2]]){
 const a=receipts[i],b=receipts[j]
 const pairs=[[a.setup.startup,b.setup.startup],...a.frames.map((f,k)=>[f.resources,b.frames[k].resources])]
 assert.equal(a.setup.startup.readyAt.time,0);assert.equal(b.setup.startup.readyAt.time,0)
 for(const [x,y] of pairs){
  assert.deepEqual(x.memory,y.memory)
  assert.deepEqual(textureKeys(x),textureKeys(y),'traced native texture ownership')
  assert.deepEqual(geometryKeys(x),geometryKeys(y),'submitted native geometry ownership')
  assert.equal(x.geometry.length,x.memory.geometries,'complete submitted geometry inventory')
  assert.equal(y.geometry.length,y.memory.geometries,'complete submitted geometry inventory')
 }
}
console.log('Exact semantic native resource identity ABBA PASS (tracked texture owners and all submitted geometries)')

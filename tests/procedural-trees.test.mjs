import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {generateProceduralTree,proceduralTreeVariants,treeRecipe} from '@travessia/engine/procedural-trees'
import {vegetationPartGeometry,vegetationCatalogue} from '@travessia/engine/vegetation-catalogue'
import {inspectVegetationBend} from '@travessia/engine/graphics'
const hash=tree=>createHash('sha256').update(JSON.stringify([tree.wood,tree.leaf])).digest('hex')
test('four authored ages/seeds create deterministic distinct geometry with monotonic LOD budgets',()=>{
 const hashes=new Set,heights=[]
 for(const [id,profile] of Object.entries(proceduralTreeVariants)){
  const tree=generateProceduralTree(profile);assert.equal(hash(tree),hash(generateProceduralTree(profile)));hashes.add(hash(tree));heights.push(tree.height)
  assert.equal(vegetationCatalogue[id].procedural,profile);assert.ok(tree.stats.branches>100&&tree.stats.clumps>100)
  assert.ok(tree.stats.triangles[0]<5500&&tree.stats.triangles[1]<2100&&tree.stats.triangles[2]<650)
  assert.ok(tree.stats.triangles[0]>tree.stats.triangles[1]&&tree.stats.triangles[1]>tree.stats.triangles[2])
  for(const kind of ['wood','leaf'])for(const lod of tree[kind]){
   const geo=vegetationPartGeometry(kind,lod);geo.computeBoundingBox()
   assert.ok(geo.attributes.normal.array.every(Number.isFinite));assert.ok(geo.attributes.position.array.every(Number.isFinite))
   assert.ok(inspectVegetationBend(geo)>0);assert.ok(geo.boundingBox.max.y<8&&geo.boundingBox.min.y>-.8)
   assert.ok(geo.index.array.every(i=>i<geo.attributes.position.count));geo.dispose()
  }
 }
 assert.equal(hashes.size,4);assert.ok(heights[0]<heights[1]&&heights[1]<heights[2]&&heights[2]<heights[3])
})
test('strict bounded recipe rejects unknown species, scripts, invalid ages and seeds',()=>{
 const p=proceduralTreeVariants.forest_oak_mature
 for(const invalid of [null,{...p,age:Infinity},{...p,age:9},{...p,seed:-1},{...p,seed:3.3},{...p,species:'x'},{...p,script:'eval()'}])assert.throws(()=>treeRecipe(invalid))
 assert.notEqual(hash(generateProceduralTree(p)),hash(generateProceduralTree({...p,seed:p.seed+1})))
})

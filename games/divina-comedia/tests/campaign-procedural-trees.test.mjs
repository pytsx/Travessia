import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {vegetationDescriptor} from '@travessia/engine/graphics'
import {layout} from '../src/mundo.js'
import {campaignTreeVariant,campaignTreeMode,campaignTreeModel,campaignTreeScale,campaignTreeBounds,campaignTreeVariants} from '../src/campaign-tree-visual.js'

test('campaign tree variants are bounded deterministic and preserve all chapter scenery and obstacle identities',()=>{
 assert.equal(campaignTreeMode(null),'campaign');assert.equal(campaignTreeMode('original'),'original')
 assert.equal(campaignTreeMode(null,true),'original');assert.equal(campaignTreeMode('forest_oak_crooked'),'forest_oak_crooked')
 const counts=[]
 for(let i=0;i<8;i++){
  const seed=234890,world=layout(i,seed),before=JSON.stringify(world.scenery),obstacles=JSON.stringify(world.obstacles)
  const trees=world.scenery.filter(o=>o.kind==='tree'||o.kind==='cypress'),ids=trees.map(o=>campaignTreeVariant(seed,o))
  assert.deepEqual(ids,trees.map(o=>campaignTreeVariant(seed,o)))
  assert.equal(JSON.stringify(world.scenery),before);assert.equal(JSON.stringify(world.obstacles),obstacles)
  if(i===0||i===5){assert.ok(trees.length>20);assert.deepEqual([...new Set(ids)].sort(),[...campaignTreeVariants].sort());assert.ok(ids.some((id,n)=>campaignTreeVariant(seed+1,trees[n])!==id))}
  else assert.equal(trees.length,0)
  counts.push([i,trees.length])
 }
 console.log('Actual native campaign layout tree counts',counts)
})
test('real generated model cache fixes native root/trunk radius and contains all LODs and wind',()=>{
 for(const key of campaignTreeVariants){
  const model=campaignTreeModel(key,'classic','legacy');assert.equal(campaignTreeModel(key,'classic','legacy'),model)
  assert.ok(model.stats.triangles[0]<=4211&&model.stats.triangles[1]<=1800&&model.stats.triangles[2]<=520)
  for(const {r,h} of [{r:.25,h:19},{r:.79,h:6},{r:.5,h:12}]){
   const [sx,sy,sz]=campaignTreeScale(model,{r,h}),descriptor=vegetationDescriptor()(9,3,8,sx,sy,sz,1.42,h*.86),native=descriptor.bounds.clone()
   assert.equal(descriptor.m.elements[13],3);assert.ok(Math.abs(sx*model.baseRadius-r)<1e-12);assert.ok(Math.abs(sy*4.5-h)<1e-12)
   const authoredMatrix=descriptor.m.clone();assert.equal(campaignTreeBounds(model,descriptor),descriptor)
   assert.ok(descriptor.bounds.containsPoint(native.center.clone().add(new T.Vector3(native.radius,0,0))))
   for(const kind of ['wood','leaf'])for(const [data] of model[kind])for(let k=0;k<data.length;k+=5){
    const pos=new T.Vector3(data[k],data[k+1],data[k+2]).applyMatrix4(descriptor.m)
    assert.ok(pos.distanceTo(descriptor.bounds.center)<=descriptor.bounds.radius+1e-9)
   }
   assert.equal(descriptor.m.equals(authoredMatrix),true)
   assert.ok(model.box.min.y<0,'root tips really penetrate terrain')
  }
 }
 assert.throws(()=>campaignTreeModel('unknown'));assert.throws(()=>campaignTreeScale(campaignTreeModel(campaignTreeVariants[0]),{r:0,h:12}))
})

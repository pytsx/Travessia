import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from '@travessia/engine/three'
import {vegetationDescriptor} from '@travessia/engine/graphics'
import {campaignTreeModel,campaignTreeBounds,campaignTreeScale,campaignTreeVariant,campaignTreeVariants,campaignCanopy} from '../src/campaign-tree-visual.js'
import {layout,random} from '../src/mundo.js'

test('ordinary campaign uses only the approved directional model; classic remains explicit',()=>{
  assert.equal(campaignCanopy,'directional')
  for(const id of campaignTreeVariants){
    const normal=campaignTreeModel(id)
    assert.equal(normal,campaignTreeModel(id,'directional'))
    assert.notEqual(normal,campaignTreeModel(id,'classic'))
    assert.equal(normal.sectors.length,4)
    assert.equal(campaignTreeModel(id,'classic').sectors,undefined)
  }
})

test('changing the canopy never changes authored matrices, wood, obstacles or bare-tree RNG',()=>{
  for(const id of campaignTreeVariants){
    const a=campaignTreeModel(id,'classic'),b=campaignTreeModel(id,'directional')
    assert.notEqual(a,b);assert.equal(b,campaignTreeModel(id,'directional'))
    assert.equal(a.baseRadius,b.baseRadius)
    assert.deepEqual(a.wood,b.wood)
    assert.equal(b.leaf[0][0],b.leaf[2][0])
    const cases=[.02,1.06953699,2.6].map((yaw,i)=>{
      const [sx,sy,sz]=campaignTreeScale(b,[{h:19,r:.25},{h:9.43,r:.385},{h:6,r:.79}][i])
      return campaignTreeBounds(b,vegetationDescriptor()(10,5,8,sx,sy,sz,yaw,4))
    })
    const point=new T.Vector3()
    for(const [data] of [...b.wood,b.leaf[0],...b.sectors])for(let i=0;i<data.length;i+=5)for(const {m,bounds} of cases){
      point.fromArray(data,i).applyMatrix4(m)
      assert.ok(bounds.center.distanceTo(point)+Math.sqrt(3)*b.padding<=bounds.radius+1e-8)
    }
    for(const [data,,attrs] of [b.leaf[0],...b.sectors]){
      for(let i=0;i<data.length;i+=5){
        const p=new T.Vector3().fromArray(data,i),offset=new T.Vector3().fromArray(attrs.lobes,i/5*4)
        assert.ok(b.box.containsPoint(p))
        assert.ok(b.box.containsPoint(p.sub(offset)))
      }
    }
  }
  const describe=vegetationDescriptor()
  for(const chapter of [0,5]){
    const seed=234890,world=layout(chapter,seed)
    const baseline=JSON.stringify([world.scenery,world.obstacles])
    const run=canopy=>{
      const rng=random(seed^927489),records=[]
      for(const t of world.scenery){
        if(t.kind!=='tree'&&t.kind!=='cypress')continue
        const id=campaignTreeVariant(seed,t),model=campaignTreeModel(id,canopy)
        const item=describe(t.x,t.y,t.z,...campaignTreeScale(model,t),t.spin,t.h*.86)
        campaignTreeBounds(model,item)
        const attached=chapter===5||rng()<.76
        records.push([id,...item.m.elements,attached,world.obstacles.includes(t)])
      }
      return {records,next:rng()}
    }
    const a=run('classic'),b=run('directional')
    assert.deepEqual(b,a)
    assert.equal(b.records.length,chapter===0?194:189)
    assert.equal(b.records.filter(r=>r.at(-2)).length,chapter===0?159:189)
    assert.equal(JSON.stringify([world.scenery,world.obstacles]),baseline)
  }
  assert.throws(()=>campaignTreeModel(campaignTreeVariants[0],'invalid'))
})

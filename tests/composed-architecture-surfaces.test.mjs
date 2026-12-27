import test from 'node:test'
import assert from 'node:assert/strict'
import {buildArchitecture,planArchitecture} from '@travessia/engine/architecture'
import {surfacePool,surfaceBytes} from '@travessia/engine/pbr-surfaces'
import {buildSurfacedArchitecture,validateSurfaceBinding} from '../tools/composed-architecture/surfaces.js'
import {sceneArchitecture} from '../tools/composed-architecture/scene-data.js'
const slots=(asset)=>Object.fromEntries(asset.root.children.map(m=>[m.name,m]))
test('same house/pavilion/path: native plan, collider IDs, metric UV, geometry attributes and indices identical across PBR binding',()=>{
  const pool=surfacePool()
  for(const entry of sceneArchitecture()){
    const options={firstId:entry.firstId},a=buildArchitecture(entry.doc,options)
    const b=buildSurfacedArchitecture(entry.doc,entry.binding,{pool,quality:0,...options})
    try{
      assert.deepEqual(a.plan,b.plan)
      const aa=slots(a),bb=slots(b);assert.deepEqual(Object.keys(aa),Object.keys(bb))
      for(const k of Object.keys(aa)){
        for(const name of ['position','normal','uv','color'])assert.deepEqual(aa[k].geometry.attributes[name].array,bb[k].geometry.attributes[name].array)
        assert.deepEqual(aa[k].geometry.index.array,bb[k].geometry.index.array)
        assert.equal(aa[k].castShadow,bb[k].castShadow)
        assert.equal(aa[k].receiveShadow,bb[k].receiveShadow)
        if(entry.binding.slots[k])assert(bb[k].material.map?.isDataTexture&&bb[k].material.normalMap?.isDataTexture&&bb[k].material.roughnessMap?.isDataTexture)
      }
    }finally{a.dispose();b.dispose();b.dispose()}
    assert.equal(pool.stats.bytes,0)
  }
  pool.dispose()
})
test('pooled identical recipes reuse one native material; last release disposes the maps, no premature disposal',()=>{
  const entry=sceneArchitecture()[0],pool=surfacePool(),a=buildSurfacedArchitecture(entry.doc,entry.binding,{pool,quality:0}),b=buildSurfacedArchitecture(entry.doc,entry.binding,{pool,quality:0})
  const material=slots(a).wood.material;assert.equal(material,slots(b).wood.material)
  let disposed=0;material.addEventListener('dispose',()=>disposed++)
  const bytes=pool.stats.bytes
  a.dispose();assert.equal(disposed,0);assert.equal(pool.stats.bytes,bytes)
  b.dispose();assert.equal(disposed,1);assert.equal(pool.stats.bytes,0);pool.dispose()
})
test('unknown or unused slots, arbitrary URLs, wrong version, opacity outside glass and partial budget failure reject without leakage',()=>{
  const entry=sceneArchitecture()[0],plan=planArchitecture(entry.doc),p=surfacePool({budgetBytes:surfaceBytes(0)})
  const bad=[
    {...entry.binding,version:2},
    {version:1,slots:{bogus:{version:1,preset:'stone'}}},
    {version:1,slots:{wall:{version:1,preset:'glass'}}},
    {version:1,slots:{wall:{version:1,preset:'stone',url:'https://example.invalid'}}},
  ]
  for(const binding of bad)assert.throws(()=>validateSurfaceBinding(plan,binding))
  assert.throws(()=>buildSurfacedArchitecture(entry.doc,entry.binding,{pool:p,quality:0}),/Orçamento/)
  assert.deepEqual(p.stats,{materials:0,textures:0,bytes:0,budgetBytes:surfaceBytes(0)})
  p.dispose()
})

test('scene collider allowance is checked before mutation, not multiplied for each build',async()=>{
  const {cottageScene,planComposition}=await import('../tools/composed-architecture/scene-data.js')
  const pool=surfacePool(),composition=planComposition(cottageScene(),{reserved:24})
  assert.equal(composition.used,96);assert.equal(composition.remaining,0)
  assert.throws(()=>planComposition(cottageScene(),{reserved:25}),/Orçamento/)
  assert.throws(()=>planComposition(sceneArchitecture()),/Orçamento/)
  assert.equal(pool.stats.bytes,0);pool.dispose()
})

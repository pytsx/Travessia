import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {beginStonePilot} from '../src/pbr-stone-pilot.js'
test('borrow exactly one stock architectural material, preserve shadow/geometry/transforms and release maps',()=>{
  const scene=new T.Scene(),tex=new T.Texture(),base=new T.MeshPhongMaterial({map:tex,color:0x908887,shininess:13})
  const shared=new T.BoxGeometry(),a=new T.Mesh(shared,base),b=new T.InstancedMesh(shared,base,4)
  const other=new T.Mesh(shared,new T.MeshPhongMaterial({map:tex,color:0x908887,shininess:10}))
  a.castShadow=a.receiveShadow=true;a.position.set(2,3,4);scene.add(a,b,other)
  let binds=0,invalidations=0
  const view={scene,game:{i:0},art:{tex:{tiles:[null,tex]}},animateLevel:{daylight:{bindMaterial:()=>binds++,invalidate:()=>invalidations++}}}
  const p=beginStonePilot(view,0)
  assert.equal(p.stats().targets,2);assert.equal(p.stats().pool.bytes,262140);assert.equal(a.material,base)
  p.use(true);assert.equal(a.material,b.material);assert.equal(a.material.isMeshStandardMaterial,true)
  const borrowed=a.material,disposed=new Set()
  for(const resource of [borrowed,borrowed.map,borrowed.normalMap,borrowed.roughnessMap])resource.addEventListener('dispose',()=>disposed.add(resource))
  assert.equal(other.material.shininess,10);assert.equal(a.geometry,shared)
  assert.deepEqual(a.position.toArray(),[2,3,4]);assert.equal(a.castShadow&&a.receiveShadow,true)
  p.use(false);assert.equal(a.material,base);assert.equal(b.material,base)
  p.use(true);p.dispose();p.dispose()
  assert.equal(a.material,base);assert.equal(b.material,base);assert.equal(disposed.size,4)
  assert.equal(p.stats().pool.bytes,0);assert.equal(binds,2);assert.ok(invalidations>=4)
})
test('fails closed outside Selva or missing dedicated material',()=>{
  assert.throws(()=>beginStonePilot({game:{i:1}}),/Selva/)
  const view={game:{i:0},scene:new T.Scene(),art:{tex:{tiles:[null,new T.Texture()]}},animateLevel:{daylight:{}}}
  assert.throws(()=>beginStonePilot(view),/dedicated/)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {sceneTaskQueue} from '@travessia/engine/scene-transition'

// Native Three geometry belongs to a started preparation. Inject a failing
// disposal listener: even then, the scheduler must attempt every unrelated
// admitted resource's cleanup and retain error identity.
function fixture(failures=[],during){
  const releases=[],geometries=new Map(),errors=new Map(failures.map(id=>[id,new Error('native disposal '+id)]))
  const q=sceneTaskQueue({budget:3,maxSteps:3,now:()=>0})
  function* stage(id){
    const geometry=new T.BoxGeometry(1,1,1);geometries.set(id,geometry)
    geometry.addEventListener('dispose',()=>{releases.push(id);if(errors.has(id))throw errors.get(id)})
    try{yield;if(id==='a')during?.(q);while(true)yield}
    finally{geometry.dispose()}
  }
  for(const id of ['a','b','c'])assert.ok(q.add(id,stage(id)))
  assert.equal(q.step(),3)
  assert.equal(geometries.size,3)
  assert.deepEqual(q.pending,['a','b','c'])
  return {q,stage,releases,geometries,errors}
}
function assertClosed(f){
  assert.deepEqual(f.q.pending,[])
  assert.equal(f.q.metrics.cancelled,3)
  assert.equal(f.q.metrics.completed,0)
  assert.equal(f.q.step(),0)
  assert.equal(f.q.add('late',f.stage('late')),false)
  assert.doesNotThrow(()=>f.q.dispose())
  assert.equal(f.releases.length,3)
  assert.equal(f.geometries.size,3)
}
test('first failing native release cannot strand later admitted preparation leases',()=>{
  const f=fixture(['a'])
  assert.throws(()=>f.q.dispose(),error=>error===f.errors.get('a'))
  assert.deepEqual(f.releases,['a','b','c'])
  assertClosed(f)
})
test('multiple native release errors preserve original order and all cleanup attempts',()=>{
  const f=fixture(['a','c'])
  assert.throws(()=>f.q.dispose(),error=>{
    assert(error instanceof AggregateError)
    assert.deepEqual(error.errors,[f.errors.get('a'),f.errors.get('c')])
    return true
  })
  assert.deepEqual(f.releases,['a','b','c'])
  assertClosed(f)
})
test('disposal inside a running quantum attempts other native leases, then releases the running owner once',()=>{
  const f=fixture(['b'],q=>q.dispose())
  assert.throws(()=>f.q.step(),error=>error===f.errors.get('b'))
  // Running generator cannot be returned while its next() is on the stack.
  // It unwinds after disposal attempts the other owners.
  assert.deepEqual(f.releases,['b','c','a'])
  assertClosed(f)
})

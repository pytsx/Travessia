import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {worldStream} from '../engine/src/stream.js'

const flush=()=>new Promise(setImmediate)
function fixture({faults=[],reenter}={}){
  const scene=new T.Scene(),leases=[],errors=[],attempts=[]
  // Real native Three resources. Inject release failures via their actual
  // dispose event after the host removes the mesh; never pretend a failed
  // external callback was atomically rolled back.
  const failure=faults.map(i=>[i,new Error('native retirement '+i)]),fault=new Map(failure)
  let stream
  stream=worldStream({size:1,radius:1,budget:1,
    loadSector(key,{lod,signal}){
      const mesh=new T.Mesh(new T.BoxGeometry(),new T.MeshBasicMaterial())
      const lease={id:leases.length+1,key,lod,signal,mesh,geometry:0,material:0}
      leases.push(lease)
      mesh.geometry.addEventListener('dispose',()=>{lease.geometry++;if(fault.has(lease.id))throw fault.get(lease.id)})
      mesh.material.addEventListener('dispose',()=>lease.material++)
      scene.add(mesh);return lease
    },
    unloadSector(key,lease){
      assert.equal(key,lease.key)
      attempts.push(lease.id)
      lease.mesh.removeFromParent();lease.mesh.material.dispose();lease.mesh.geometry.dispose()
      if(reenter&&lease.id===1)reenter(stream)
    },
    onError(error,key){errors.push({error,key})}})
  return {scene,stream,leases,errors,attempts,fault,
    async update(x,key='0,0'){stream.update({x,z:0},[key]);await flush()},
    cleanup(){
      fault.clear();stream.dispose()
      // Prevent a failing RED from leaking even the deliberately orphaned
      // test resources. Assertions inspect the state before emergency cleanup.
      for(const mesh of [...scene.children]){mesh.removeFromParent();mesh.material.dispose();mesh.geometry.dispose()}
    }}
}
const state=f=>f.leases.map(l=>[l.id,l.key,l.lod,l.geometry,l.material,!!l.mesh.parent])
const freed=(id,key='0,0',lod=1)=>[id,key,lod,1,1,false]
const alive=(id,key='0,0',lod=1)=>[id,key,lod,0,0,true]
for(const faults of [[1],[1,2]])test('native replacement refuses old LOD retirement, releases staged candidate and keeps recoverable error(s) '+faults.length,async()=>{
  const f=fixture({faults})
  try{
    await f.update(0)
    assert.deepEqual(state(f),[alive(1,'0,0',0)])
    await f.update(1)
    assert.equal(f.stream.count,0);assert.equal(f.stream.backlog,1)
    assert.deepEqual(state(f),[freed(1,'0,0',0),freed(2)])
    assert.equal(f.scene.children.length,0)
    assert.deepEqual(f.attempts,[1,2])
    assert.equal(f.errors.length,1);assert.equal(f.errors[0].key,'0,0')
    const error=f.errors[0].error
    if(faults.length===1)assert.strictEqual(error,f.fault.get(1))
    else{
      assert.ok(error instanceof AggregateError)
      assert.deepEqual(error.errors,[f.fault.get(1),f.fault.get(2)])
    }
    // Same already-admitted observer/signature recovers through normal
    // bounded retry; no old lease is resurrected or disposed twice.
    await f.update(1)
    assert.deepEqual([...f.stream.values()].map(v=>v.id),[3])
    assert.deepEqual(state(f),[freed(1,'0,0',0),freed(2),alive(3)])
    f.stream.dispose();f.stream.dispose()
    assert.deepEqual(state(f),[freed(1,'0,0',0),freed(2),freed(3)])
    assert.deepEqual(f.attempts,[1,2,3]);assert.equal(f.scene.children.length,0)
    assert.equal(f.stream.count,0);assert.equal(f.stream.backlog,0)
  }finally{f.cleanup()}
})
for(const faults of [[],[2]])test('a replacement cannot revive a stream closed synchronously by old owner retirement '+faults.length,async()=>{
  const f=fixture({faults,reenter:stream=>stream.dispose()})
  try{
    await f.update(0);await f.update(1)
    assert.ok(f.leases[1].signal.aborted)
    assert.equal(f.stream.count,0);assert.equal(f.stream.backlog,0)
    assert.deepEqual(state(f),[freed(1,'0,0',0),freed(2)])
    assert.deepEqual(f.attempts,[1,2]);assert.equal(f.scene.children.length,0)
    assert.equal(f.errors.length,faults.length)
    if(faults.length)assert.strictEqual(f.errors[0].error,f.fault.get(2))
    await f.update(1);f.stream.dispose()
    assert.deepEqual(f.attempts,[1,2]);assert.equal(f.leases.length,2)
  }finally{f.cleanup()}
})
test('owner changed synchronously during old retirement discards the stale replacement, admits only the latest desired sector',async()=>{
  const f=fixture({reenter:stream=>stream.update({x:2,z:0},['2,0'])})
  try{
    await f.update(0);await f.update(1)
    assert.ok(f.leases[1].signal.aborted)
    assert.equal(f.stream.count,0)
    assert.deepEqual(state(f),[freed(1,'0,0',0),freed(2)])
    await f.update(2,'2,0')
    assert.deepEqual([...f.stream.values()].map(v=>[v.key,v.id]),[['2,0',3]])
    assert.equal(f.scene.children.length,1)
    assert.deepEqual(state(f),[freed(1,'0,0',0),freed(2),alive(3,'2,0',0)])
    assert.deepEqual(f.errors,[])
    f.stream.dispose();assert.deepEqual(f.attempts,[1,2,3])
    assert.equal(f.scene.children.length,0)
  }finally{f.cleanup()}
})
test('ordinary LOD transitions preserve real resource admission, count, identity, revision and exact once disposal',async()=>{
  const f=fixture()
  try{
    await f.update(0);const start=f.stream.revision
    assert.deepEqual(state(f),[alive(1,'0,0',0)])
    await f.update(1)
    assert.equal(f.stream.revision,start+2);assert.equal(f.stream.count,1)
    assert.deepEqual(state(f),[freed(1,'0,0',0),alive(2)])
    assert.strictEqual([...f.stream.values()][0],f.leases[1])
    await f.update(1);assert.equal(f.stream.revision,start+2)
    await f.update(0);assert.equal(f.stream.revision,start+4)
    assert.deepEqual(state(f),[freed(1,'0,0',0),freed(2),alive(3,'0,0',0)])
    f.stream.dispose();f.stream.dispose()
    assert.deepEqual(f.attempts,[1,2,3]);assert.deepEqual(f.errors,[])
    assert.equal(f.scene.children.length,0);assert.equal(f.stream.count,0)
    assert.equal(f.stream.backlog,0)
  }finally{f.cleanup()}
})

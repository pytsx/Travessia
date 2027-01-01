import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { continuousScenes, sceneTransitionSession } from '../engine/src/scene-transition.js'

const zones = ['a','b','c','d'].map((id,i)=>({id,start:i*10,end:(i+1)*10}))
function fixture(failing=[]){
  const scene=new T.Scene(),attempts=[],resources=new Map(),errors=new Map()
  for(const id of failing)errors.set(id,new Error('release '+id))
  function prepare(zone){
    const geometry=new T.BoxGeometry(),material=new T.MeshBasicMaterial(),mesh=new T.Mesh(geometry,material)
    const value={mesh,geometry:0,material:0}
    geometry.addEventListener('dispose',()=>value.geometry++)
    material.addEventListener('dispose',()=>value.material++)
    resources.set(zone.id,value);return value
  }
  function activate(zone,value){scene.add(value.mesh)}
  function release(zone,value){
    attempts.push(zone.id);value.mesh.removeFromParent();value.mesh.geometry.dispose();value.mesh.material.dispose()
    if(errors.has(zone.id))throw errors.get(zone.id)
  }
  return {scene,resources,attempts,errors,prepare,activate,release}
}
const freed=(f,id)=>assert.deepEqual([f.resources.get(id).geometry,f.resources.get(id).material],[1,1])

test('dispose retires all real resource ports, preserving the single error and idempotence',async()=>{
  const f=fixture(['a']),stream=continuousScenes(zones,{ahead:35,behind:0,...f})
  stream.update(0);await stream.settle();assert.equal(f.scene.children.length,4)
  const revision=stream.revision
  assert.throws(()=>stream.dispose(),error=>error===f.errors.get('a'))
  assert.deepEqual(f.attempts,['a','b','c','d'])
  assert.equal(stream.revision,revision+4)
  assert.deepEqual(stream.active,[]);assert.equal(f.scene.children.length,0)
  for(const z of zones)freed(f,z.id)
  stream.dispose();stream.update(15)
  assert.equal(f.attempts.length,4);assert.deepEqual(stream.loading,[])
})

test('movement retires every obsolete zone even when multiple ports fail, retaining actual footing',async()=>{
  const f=fixture(['a','b']),stream=continuousScenes(zones,{ahead:25,behind:0,...f})
  stream.update(0);await stream.settle()
  assert.deepEqual(stream.active,['a','b','c'])
  const revision=stream.revision
  assert.throws(()=>stream.update(25),error=>error instanceof AggregateError&&
    error.errors.length===2&&error.errors[0]===f.errors.get('a')&&error.errors[1]===f.errors.get('b'))
  assert.equal(stream.revision,revision+2)
  assert.deepEqual(f.attempts,['a','b']);assert.deepEqual(stream.active,['c'])
  assert.equal(stream.ready(25),true)
  assert.equal(stream.ready(5),false);assert.equal(stream.ready(15),false)
  freed(f,'a');freed(f,'b')
  await stream.settle();assert.deepEqual(stream.active,['c','d'])
  stream.update(25);assert.deepEqual(f.attempts,['a','b'])
  stream.dispose();assert.equal(f.scene.children.length,0)
  for(const z of zones)freed(f,z.id)
})

test('a failed stream port cannot interrupt session rollback or strand host meshes',async()=>{
  const f=fixture(['a']),released=[],shared={},session=sceneTransitionSession({id:'asset-failure',
    acquire:()=>{},release:r=>released.push(r),rollback:()=>rollbacks++})
  let rollbacks=0,stream
  session.prepare(()=>{});session.activate(()=>{
    stream=session.stream(zones,{ahead:35,behind:0,prepare:f.prepare,
      activate(z,value){session.retain(z.id,[z.id,shared]);f.activate(z,value)},
      release(z,value){session.release(z.id);f.release(z,value)}})
  })
  stream.update(0);await stream.settle();assert.equal(session.references(shared),4)
  assert.throws(()=>session.dispose(),/Transition cleanup failed/)
  assert.equal(session.phase,'aborted');assert.equal(rollbacks,1)
  assert.deepEqual(stream.active,[]);assert.equal(f.scene.children.length,0)
  assert.equal(session.resources,0);assert.equal(released.filter(x=>x===shared).length,1)
  for(const z of zones)freed(f,z.id)
  session.dispose();assert.equal(rollbacks,1)
})

test('disposal still aborts all pending loads after an active release error; late value released exactly once',async()=>{
  const f=fixture(['a']),pending=new Map(),signals=new Map()
  const stream=continuousScenes(zones,{ahead:25,behind:0,...f,
    prepare(z,signal){signals.set(z.id,signal);return z.id==='a'?f.prepare(z):
      new Promise(resolve=>pending.set(z.id,()=>resolve(f.prepare(z))))}})
  stream.update(0);await new Promise(setImmediate);const settle=stream.settle()
  assert.deepEqual(stream.active,['a']);assert.deepEqual(stream.loading,['b','c'])
  assert.throws(()=>stream.dispose(),error=>error===f.errors.get('a'))
  assert.deepEqual(stream.loading,[])
  assert.equal(signals.get('b').aborted,true);assert.equal(signals.get('c').aborted,true)
  pending.get('b')();pending.get('c')();await settle
  assert.deepEqual(f.attempts,['a','b','c']);assert.equal(f.scene.children.length,0)
  for(const id of ['a','b','c'])freed(f,id)
  assert.deepEqual(stream.active,[]);stream.dispose()
})

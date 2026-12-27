import test from 'node:test'
import assert from 'node:assert/strict'
import {sceneTaskQueue} from '../engine/src/scene-transition.js'

test('scene tasks budget actual elapsed work, preserve order and report an indivisible overrun',()=>{
  let time=0;const events=[],queue=sceneTaskQueue({budget:3,maxSteps:5,now:()=>time})
  function* work(){for(const ms of [2,2,8,1]){time+=ms;events.push(ms);yield}}
  assert(queue.add('prepare',work()));assert.equal(queue.step(),2);assert.deepEqual(events,[2,2]);assert.equal(queue.step(),1);assert.equal(queue.metrics.maxStepMs,8);assert(queue.metrics.overBudget===2);queue.step();assert.deepEqual(events,[2,2,8,1]);assert.deepEqual(queue.pending,[])
})
test('cancellation runs generator cleanup and stale jobs cannot run after disposal',()=>{
  let cleaned=0,steps=0;function* work(){try{while(true){steps++;yield}}finally{cleaned++}}
  const q=sceneTaskQueue({maxSteps:1});q.add('a',work());q.step();assert(q.cancel('a'));assert.equal(cleaned,1);q.add('b',work());q.step();q.dispose();assert.equal(cleaned,2);assert(!q.add('c',work()));assert.equal(q.step(),0);assert.equal(steps,2)
})

import * as T from '../engine/src/three.js'
import {disposeSteps} from '../engine/src/meshes.js'
test('sliced resource disposal preserves retained geometry and frees an owned resource only once across roots',()=>{
  const shared=new T.BoxGeometry(),owned=new T.BoxGeometry(),material=new T.MeshBasicMaterial(),a=new T.Group(),b=new T.Group()
  a.add(new T.Mesh(shared,material),new T.Mesh(owned,material));b.add(new T.Mesh(owned,material))
  let sharedFreed=0,ownedFreed=0,materialFreed=0
  shared.addEventListener('dispose',()=>sharedFreed++);owned.addEventListener('dispose',()=>ownedFreed++);material.addEventListener('dispose',()=>materialFreed++)
  const retained=new Set([shared]),released=new Set(),queue=sceneTaskQueue({maxSteps:1})
  queue.add('a',disposeSteps(a,retained,1,released));queue.add('b',disposeSteps(b,retained,1,released))
  queue.step();assert.equal(ownedFreed,0)
  while(queue.pending.length)queue.step()
  assert.deepEqual([sharedFreed,ownedFreed,materialFreed],[0,1,1])
})

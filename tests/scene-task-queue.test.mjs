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

test('pending preparation/retirement does not consume next-link quanta under unchanged 3ms/8-step budget',()=>{
  function emulate(gated){
    let now=0,frames=0,waits=0;const q=sceneTaskQueue({budget:3,maxSteps:8,now:()=>now}),events=[]
    function* prepare(n,id){for(let i=1;i<n;i++){now+=.05;yield}now+=.05;events.push(id)}
    function* next(){if(!gated)while(q.pending.includes('prepare-upcoming')||q.pending.includes('release-source')){waits++;yield};assert(!q.pending.includes('prepare-upcoming'));assert(!q.pending.includes('release-source'));yield*prepare(213,'next-link')}
    // Same live ordering as observed bridge: next, prepare, release.
    assert(q.add('next-link',next(),gated?{after:['prepare-upcoming','release-source']}:{}))
    assert(q.add('prepare-upcoming',prepare(16,'prepare-upcoming')))
    assert(q.add('release-source',prepare(98,'release-source')))
    while(q.pending.length){const n=q.step();frames++;assert(n>0&&n<=8);assert(frames<100)}
    return {steps:q.metrics.steps,frames,waits,events,maxSliceMs:q.metrics.maxSliceMs}
  }
  const a=emulate(false),b=emulate(true)
  assert.deepEqual(a.events,b.events);assert.equal(b.waits,0);assert.equal(b.steps,327)
  assert.equal(a.steps-b.steps,a.waits);assert(a.waits>=90);assert(b.frames<a.frames)
  assert(a.maxSliceMs<=3&&b.maxSliceMs<=3)
  console.log('Dependency replay (scheduler slots, not CI/GPU seconds)',{a,b})
})

test('dependencies are live ids, can be added after registration, and ready work is not starved',()=>{
 const q=sceneTaskQueue({budget:3,maxSteps:8,now:()=>0}),order=[],list=['prepare']
 function* dep(){order.push('prepare-start');yield;order.push('prepare-done')}
 function* next(){order.push('next-start');assert(q.add('late',dep()));yield;order.push('next-done')}
 list.push('late')
 assert(q.add('next',next(),{after:list}));list.length=0
 assert(q.add('unrelated',(function*(){order.push('unrelated')})()))
 assert(q.add('prepare',dep()))
 assert.equal(q.step(),7)
 assert.deepEqual(order,['unrelated','prepare-start','prepare-done','next-start','prepare-start','prepare-done','next-done'])
 assert.deepEqual(q.pending,[])
})

test('all blocked queues do not spin, explicit cancel clears dependencies, and drain cannot bypass them',()=>{
 const q=sceneTaskQueue({maxSteps:8,now:()=>0}),order=[]
 const work=id=>(function*(){order.push(id);yield;order.push(id+'done')})()
 assert(q.add('a',work('a'),{after:['b']}));assert(q.add('b',work('b'),{after:['a']}))
 assert.equal(q.step(),0);assert.equal(q.metrics.steps,0);assert.deepEqual(order,[]);q.drain('a');assert.deepEqual(order,[])
 assert(q.cancel('b'));q.drain('a');assert.deepEqual(order,['a','adone']);assert.equal(q.metrics.cancelled,1);assert.equal(q.metrics.completed,1)
 assert.throws(()=>q.add('self',work('self'),{after:['self']}),/dependencies/)
 q.dispose();assert.equal(q.step(),0)
})

test('reentrant enqueue, cancel/reuse same id and dispose cannot run stale iterator or skip cleanup',()=>{
 const q=sceneTaskQueue({maxSteps:8,now:()=>0}),order=[]
 function* replacement(){try{order.push('replacement');yield;order.push('replacement-done')}finally{order.push('replacement-clean')}}
 function* old(){try{
   order.push('old');assert.equal(q.step(),0);assert(q.cancel('x'))
   assert(q.add('x',replacement()));yield;order.push('stale')
 }finally{order.push('old-clean')}}
 assert(q.add('x',old()));assert.equal(q.step(),3)
 assert.deepEqual(order,['old','old-clean','replacement','replacement-done','replacement-clean']);assert.deepEqual(q.pending,[]);assert.equal(q.metrics.cancelled,1)
 function* disposer(){try{order.push('dispose');q.dispose();yield;order.push('stale-dispose')}finally{order.push('dispose-clean')}}
 assert(q.add('dispose',disposer()));assert(q.add('never',(function*(){order.push('never')})(),{after:['dispose']}))
 assert.equal(q.step(),1);assert.deepEqual(order.slice(-2),['dispose','dispose-clean']);assert.deepEqual(q.pending,[]);assert.equal(q.step(),0)
})

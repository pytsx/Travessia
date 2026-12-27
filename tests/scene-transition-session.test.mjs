import test from 'node:test'
import assert from 'node:assert/strict'
import { sceneTransitionSession } from '../engine/src/scene-transition.js'

test('session atomically activates, rebases in either direction, reads/writes copies and commits only once',()=>{
  const events=[],point={x:2,y:1,z:9}
  let saved={name:'entry',position:{...point}}
  const s=sceneTransitionSession({id:'passage',readCheckpoint:()=>saved,writeCheckpoint:x=>saved=x,rollback:x=>events.push(x)})
  assert.equal(s.phase,'preparing')
  assert.equal(s.activate(()=>events.push('premature')),false)
  assert.equal(s.prepare(()=>events.push('prepared')),true)
  assert.equal(s.phase,'staged')
  const loaded=s.readCheckpoint();loaded.position.z=0;assert.equal(saved.position.z,9)
  const next={name:'clear',position:{...point}};s.writeCheckpoint(next);next.position.z=0;assert.equal(saved.position.z,9)
  assert.equal(s.activate(()=>events.push('activate')),true)
  assert.equal(s.activate(()=>events.push('duplicate')),false)
  const initial=s.global(point),before={...point}
  assert.equal(s.rebase({x:1,y:2,z:10},({offset})=>{for(const k of ['x','y','z'])point[k]+=offset[k]}),true)
  assert.deepEqual(s.global(point),initial)
  assert.deepEqual(s.local(initial),point)
  assert.equal(s.rebase({x:0,y:0,z:0},({offset})=>{for(const k of ['x','y','z'])point[k]+=offset[k]}),true)
  assert.deepEqual(point,before)
  assert.equal(s.commit(()=>events.push('arrival')),true)
  assert.equal(s.commit(()=>events.push('duplicate')),false)
  assert.equal(s.abort(),false)
  s.dispose();s.dispose();assert.deepEqual(events,['prepared','activate','arrival'])
})
test('resource identity shared over two streaming owners releases exactly once when the final owner leaves',async()=>{
  const shared={},a={},b={},events=[]
  const s=sceneTransitionSession({id:'segments',acquire:o=>events.push(['get',o]),release:o=>events.push(['drop',o]),ownerCapacity:2})
  s.prepare(()=>{});s.activate(()=>{})
  const zones=[{id:'a',start:-32,end:0},{id:'b',start:0,end:32}]
  const stream=s.stream(zones,{ahead:5,behind:5,prepare:z=>z.id==='a'?[a,shared]:[b,shared],
    activate:(z,values)=>s.retain(z.id,values),release:z=>s.release(z.id)})
  stream.update(-12);await stream.settle();assert.equal(s.references(shared),1)
  stream.update(-2);await stream.settle();assert.equal(s.references(shared),2)
  stream.update(12);await stream.settle();assert.equal(s.references(shared),1)
  assert.equal(events.filter(([kind,x])=>kind==='drop'&&x===shared).length,0)
  stream.update(2);await stream.settle();assert.equal(s.references(shared),2)
  stream.update(-12);await stream.settle();assert.equal(s.references(shared),1)
  s.dispose();s.dispose();assert.equal(s.references(shared),0)
  assert.equal(events.filter(([kind,x])=>kind==='drop'&&x===shared).length,1)
})
test('failed origin/activation consumes attempt and aborts once; stale async preparation never activates',async()=>{
  let rolled=0,released=0,activated=0,resolve
  const s=sceneTransitionSession({id:'failed',rollback:()=>rolled++,release:()=>released++})
  s.prepare(()=>{});s.activate(()=>{})
  s.retain('source',[{}])
  const stream=s.stream([{id:'a',start:0,end:10},{id:'b',start:10,end:20}],{
    ahead:1,behind:1,prepare:()=>new Promise(r=>resolve=r),activate:()=>activated++,release:()=>released++})
  stream.update(0);await Promise.resolve()
  assert.throws(()=>s.rebase({x:0,y:0,z:10},()=>{throw Error('failed host rebase')}),/failed host rebase/)
  resolve({});await new Promise(setImmediate)
  assert.equal(s.phase,'aborted');assert.equal(rolled,1);assert.equal(activated,0);assert.equal(released,2)
  assert.deepEqual(s.origin,{x:0,y:0,z:0})
  assert.throws(()=>s.activate(()=>{}),/closed/);s.dispose();s.dispose();assert.equal(rolled,1)
  const retry=sceneTransitionSession({id:'failed'})
  retry.prepare(()=>{});assert.throws(()=>retry.activate(()=>{throw Error('failed activate')}),/failed activate/)
  assert.equal(retry.phase,'aborted')
})

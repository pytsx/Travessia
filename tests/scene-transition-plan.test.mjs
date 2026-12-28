import test from 'node:test'
import assert from 'node:assert/strict'
import {sceneTransitionPlan,sceneTransitionProgress,continuousScenes,sceneTransitionSession} from '../engine/src/scene-transition.js'
const plan={version:1,zones:[{id:'a',start:0,end:10},{id:'b',start:10,end:20},{id:'c',start:20,end:30}],ahead:4,behind:3,retention:2}
test('bounded versioned profile round trip, interval membership, exact retained thresholds, malformed denied',()=>{
 const p=sceneTransitionPlan(JSON.parse(JSON.stringify(plan))),c=sceneTransitionProgress(p)
 assert.deepEqual(p,plan);assert.ok(Object.isFrozen(p.zones[1]))
 assert.equal(c.zoneAt(10).id,'b');assert.equal(c.zoneAt(30).id,'c');assert.equal(c.zoneAt(30.0001),null)
 assert.deepEqual(c.regionsFor(8,12).map(x=>x.id),['a','b'])
 assert.equal(c.retains(p.zones[1],8),true);assert.equal(c.retains(p.zones[1],22),true);assert.equal(c.retains(p.zones[1],22.000001),false)
 for(const bad of [{...plan,version:2},{...plan,ahead:0},{...plan,retention:-1},{...plan,script:'no'},{...plan,milestones:{prepare:.5,return:.8,forward:.6}},{...plan,zones:[plan.zones[0],{id:'a',start:10,end:20}]},{...plan,zones:[plan.zones[0],{id:'b',start:11,end:20}]},{...plan,zones:[plan.zones[0],{id:'b',start:10,end:10}]}])assert.throws(()=>sceneTransitionPlan(bad))
 assert.throws(()=>c.regionsFor(2,1))
 const m=sceneTransitionProgress({...plan,milestones:{prepare:.5,return:.51,forward:.64}});assert.deepEqual(m.intents(15,'source'),{prepare:true,rebase:null});assert.deepEqual(m.intents(20,'source'),{prepare:true,rebase:'destination'});assert.deepEqual(m.intents(16,'destination'),{prepare:true,rebase:null});assert.deepEqual(m.intents(15,'destination'),{prepare:true,rebase:'source'})
})
test('existing actual stream activation/leases and reverse visits: no event until ready; raw outside can prewarm but not visit',async()=>{
 const cursor=sceneTransitionProgress(plan),events=[],ready=new Map(),s=sceneTransitionSession({id:'route',acquire:o=>events.push(['get',o]),release:o=>events.push(['drop',o])})
 s.prepare(()=>{});let stream;s.activate(()=>{stream=s.stream(cursor.plan.zones,{ahead:cursor.plan.ahead,behind:cursor.plan.behind,
  prepare:z=>new Promise(resolve=>ready.set(z.id,resolve)),activate:z=>s.retain(z.id,[z.id,'shared']),release:z=>s.release(z.id)})})
 assert.equal(cursor.advance(stream,-3),null);await Promise.resolve();ready.get('a')();await stream.settle()
 assert.equal(cursor.advance(stream,-3),null);assert.equal(cursor.visited,0)
 assert.deepEqual(cursor.advance(stream,2),{zone:'a',progress:2,visit:1});assert.equal(cursor.advance(stream,3),null)
 assert.equal(cursor.advance(stream,12),null);assert.equal(cursor.current,'a');assert.equal(s.references('shared'),1)
 await Promise.resolve();ready.get('b')();await stream.settle();assert.deepEqual(cursor.advance(stream,12),{zone:'b',progress:12,visit:2});assert.equal(s.references('shared'),2)
 cursor.advance(stream,17);assert.equal(s.references('a'),0)
 await Promise.resolve();ready.get('c')();await stream.settle();assert.deepEqual(cursor.advance(stream,23),{zone:'c',progress:23,visit:3});assert.equal(cursor.advance(stream,24),null);assert.equal(s.references('b'),0)
 assert.equal(cursor.advance(stream,14),null);await Promise.resolve();ready.get('b')();await stream.settle();assert.deepEqual(cursor.advance(stream,14),{zone:'b',progress:14,visit:4})
 s.dispose();assert.equal(s.resources,0);assert.equal(events.filter(e=>e[0]==='get'&&e[1]==='shared').length,1);assert.equal(events.filter(e=>e[0]==='drop'&&e[1]==='shared').length,1)
})
test('same accepted route path yields exact prior native stream loads/releases in both directions',async()=>{
 const path=[-5,0,3,6,10,13,17,20,24,30,35,27,21,17,10,3,0],trace=async candidate=>{
  const receipts=[],cursor=sceneTransitionProgress(plan),zones=candidate?cursor.plan.zones:plan.zones
  const stream=continuousScenes(zones,{ahead:4,behind:3,retain:z=>candidate?cursor.retains(z,11):11>=z.start-2&&11<=z.end+2,prepare:z=>z.id,activate:z=>receipts.push(['load',z.id]),release:z=>receipts.push(['release',z.id])})
  for(const p of path){if(candidate)cursor.advance(stream,p);else stream.update(Math.max(0,Math.min(30,p)));await stream.settle();if(candidate)cursor.advance(stream,p);else stream.update(Math.max(0,Math.min(30,p)));receipts.push([p,stream.current,stream.active,stream.revision])}
  stream.dispose();return receipts
 }
 assert.deepEqual(await trace(true),await trace(false))
})

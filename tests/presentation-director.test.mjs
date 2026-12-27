import test from 'node:test'
import assert from 'node:assert/strict'
import {PresentationDirector,presentationClock,presentationCurve,createReleaseGate,createReleaseLatch} from '@travessia/engine'
import {createRankSequence,rankDuration,rankFrame} from '../games/divina-comedia/src/rank-vignette.js'
import {createPosePreview} from '../studio/pose-preview.js'

test('director consumes explicit markers once, excludes hidden/backward time, and never executes future markers on skip',()=>{
 const q=new PresentationDirector({duration:.3,maxDelta:.12,capacity:2,markers:[{id:'begin',at:0},{id:'middle',at:.15},{id:'end',at:.3}]})
 q.enqueue('first');q.enqueue('second');assert.ok(q.blocked);q.begin(100)
 assert.equal(q.takeMarker('begin').value,'first');assert.equal(q.takeMarker('begin'),null)
 assert.equal(q.takeMarker('middle'),null);assert.equal(q.complete(),null)
 assert.equal(q.frame(1000).elapsed,.12);q.frame(900);assert.equal(q.sample().elapsed,.12)
 q.frame(2000,{visible:false});assert.equal(q.frame(9000).elapsed,.12)
 assert.ok(q.frame(9100).elapsed>.2);assert.equal(q.takeMarker('middle').value,'first');assert.equal(q.takeMarker('middle'),null)
 assert.equal(q.takeMarker('end'),null);assert.equal(q.complete({skip:true}).reason,'skipped');assert.equal(q.complete(),null)
 q.begin(9200);assert.equal(q.takeMarker('begin').value,'second');q.advance(.12);q.cancel();assert.equal(q.blocked,false);assert.equal(q.takeMarker('end'),null)
 assert.throws(()=>new PresentationDirector({duration:1,markers:[{id:'bad',at:2}]}),RangeError)
})

test('rank timeline preserves every old presentation sample, two pushes and one completion marker at low FPS',()=>{
 const value={id:'ice',from:1,to:2,variant:'hold'},q=createRankSequence();q.enqueue(value);q.begin(1000)
 let lift=Number(!!q.takeMarker('lift')),land=0,release=0,elapsed=0,now=1000
 for(const delta of Array.from({length:36},(_,i)=>[16,80,320,180][i%4])){
  now+=delta;elapsed=Math.min(rankDuration,elapsed+Math.min(delta/1000,.24))
  const sample=q.frame(now),frame=rankFrame(sample),reference=rankFrame({value,elapsed,duration:rankDuration,progress:elapsed/rankDuration,done:elapsed>=rankDuration})
  assert.deepEqual(frame,reference)
  if(frame.landElapsed>0)land+=Number(!!q.takeMarker('land'))
  if(frame.done){land+=Number(!!q.takeMarker('land'));release+=Number(!!q.takeMarker('release'));assert.ok(q.complete());break}
 }
 assert.deepEqual([lift,land,release],[1,1,1]);assert.equal(q.takeMarker('release'),null);assert.equal(q.complete(),null)
 const lost=createRankSequence();lost.enqueue(value);lost.begin();lost.takeMarker('lift');lost.cancel();assert.equal(lost.takeMarker('release'),null)
})

test('same Studio director uses an informational midpoint, retains final sample and supports cancellation without world changes',()=>{
 const q=createPosePreview(),doc=Object.freeze({id:1,action:'idle'}),temporary=Object.freeze({id:doc.id,action:'interact'})
 q.enqueue(temporary);q.begin(0);assert.equal(q.takeMarker('pose').value,temporary)
 let observed=0;for(let i=0;i<20;i++){q.advance(.12);observed+=Number(!!q.takeMarker('event'))}
 assert.equal(observed,1);assert.equal(q.sample().progress,1);assert.equal(q.takeMarker('restore').value,temporary);assert.equal(q.complete().reason,'finished');assert.deepEqual(doc,{id:1,action:'idle'})
 q.enqueue(temporary);q.begin();q.cancel();assert.equal(q.takeMarker('event'),null)
})

test('release gate and latch separate analogue, mouse/keyboard channels and do not restart on held keys',()=>{
 const gate=createReleaseGate(),keys=createReleaseLatch(),mouse=createReleaseLatch()
 gate.block();keys.hold('KeyW');mouse.hold(0)
 assert.deepEqual(gate.sample([true,false],.4),{blocked:true,buttons:[false,false]})
 assert.ok(gate.sample([false,false],.2).blocked);assert.ok(!gate.sample([false,false],0).blocked)
 assert.ok(keys.held('KeyW')&&mouse.held(0));keys.release('KeyW');assert.ok(!keys.held('KeyW')&&mouse.held(0));mouse.clear();assert.ok(!mouse.held(0))
 const clock=presentationClock();clock.reset(10);assert.equal(clock.sample(20),.01);assert.equal(clock.sample(15),0);assert.equal(clock.sample(30),.01)
})

test('declarative scalar curves match the original rank smoothstep and clamp exact ends',()=>{
 const smooth=presentationCurve([{at:0,value:0},{at:1,value:1,ease:'smooth'}])
 for(let i=-20;i<=120;i++){const t=Math.max(0,Math.min(1,i/100));assert.equal(smooth(i/100),t*t*(3-2*t))}
 const p=presentationCurve([{at:0,value:2},{at:2,value:4},{at:3,value:0,ease:'smooth'}]);assert.deepEqual([p(-1),p(1),p(2),p(2.5),p(4)],[2,3,4,2,0])
 assert.throws(()=>presentationCurve([{at:1,value:0},{at:1,value:2}]),RangeError)
})

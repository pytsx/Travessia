import test from 'node:test'
import assert from 'node:assert/strict'
import {TimedSequence,createLoop} from '@travessia/engine'
import {createRankSequence,rankChange,rankFrame,rankPreviewActor,rankDuration,rankRate,rankChargeSeconds,rankLead,rankReleaseActor,rankPulseActor,createRankInputGate,createRankPresentationClock} from '../games/divina-comedia/src/rank-vignette.js'

test('bounded independent sequence owns one active sample, caps elapsed and supports skip/cancel',()=>{
 const q=new TimedSequence({duration:.3,maxDelta:.1,capacity:2})
 assert.equal(q.enqueue({id:1}),true);assert.equal(q.enqueue({id:2}),true);assert.equal(q.enqueue({id:3}),false)
 assert.equal(q.blocked,true);assert.equal(q.active,false);assert.equal(q.begin(),true);assert.equal(q.begin(),false)
 assert.equal(q.advance(20).elapsed,.1);assert.equal(q.advance(20).elapsed,.2);q.advance(20)
 assert.equal(q.done,true);assert.equal(q.sample().progress,1);assert.equal(q.blocked,true,'retain final render before finish')
 assert.equal(q.finish(),true);assert.equal(q.blocked,true);assert.equal(q.begin(),true);assert.equal(q.sample().value.id,2)
 q.cancel();assert.equal(q.blocked,false);assert.equal(q.sample(),null);assert.throws(()=>q.advance(-1),RangeError)
})
test('a rank event inside a resolved fixed tick stops the accumulated simulation immediately; scene clock never adds catch-up ticks',()=>{
 const q=new TimedSequence({duration:.3,maxDelta:.1}),seen=[];let ticks=0,now=0
 const loop=createLoop({apiVersion:1,prepare(dt){if(q.blocked){if(!q.active)q.begin();else q.advance(dt);return false}return true},step(){ticks++;if(ticks===2)q.enqueue({id:'ice'});return !q.blocked},render(){if(q.active){seen.push(q.sample().elapsed);if(q.done)q.finish()}}})
 loop(now);now+=100;loop(now);assert.equal(ticks,2,'no later fixed step after rank event')
 for(let i=0;i<4;i++){now+=100;loop(now);assert.equal(ticks,2)}
 assert.ok(seen.at(-1)>=.3-1e-9);assert.equal(q.blocked,false)
 now+=1000/60;loop(now);assert.equal(ticks,3,'no accumulated simulation catch-up after cinematic')
 loop.dispose()
})
test('rank presentation validates actual evolution only, levitates/lands and samples source gesture slowly without mutating actor state',()=>{
 const gifts={ice:{name:'Geada',color:'#8df',alt:'Nevasca'}},event=rankChange({id:'ice',from:1,to:2},gifts)
 assert.ok(event);assert.equal(rankChange({id:'ice',from:0,to:1},gifts),null);assert.equal(rankChange({id:'ice',from:1,to:3},gifts),null)
 const q=createRankSequence();q.enqueue(event);q.begin();const first=rankFrame(q.sample()),actor={x:3,y:.12,z:-2,grounded:true,hp:76,mana:30,equipped:'sword',vx:1,vz:0,charge:0,wait:.3},before=structuredClone(actor)
 assert.equal(first.lift,0);assert.equal(first.cameraBlend,1)
 for(let i=0;i<6;i++)q.advance(.1);const lifted=rankFrame(q.sample());assert.ok(lifted.lift>.61);assert.equal(lifted.gesturing,true)
 const preview=rankPreviewActor(actor,lifted);assert.equal(preview.y,actor.y+lifted.lift);assert.equal(preview.equipped,'ice');assert.equal(preview.hp,76);assert.equal(preview.mana,30);assert.equal(preview.cast,0);assert.ok(preview.charge>0);assert.equal(preview.castVariant,'hold');assert.deepEqual(actor,before)
 const at=t=>rankFrame({value:event,elapsed:t,duration:rankDuration,progress:t/rankDuration,done:t===rankDuration})
 assert.equal(rankRate,.25);assert.equal(rankDuration,4.05)
 assert.ok(at(1).charge<.30&&!at(1).released)
 assert.ok(Math.abs((at(2).charge-at(1).charge)*rankChargeSeconds-rankRate)<1e-9)
 const last=at(rankDuration)
 assert.equal(last.charge,1);assert.equal(last.released,false);assert.equal(last.power,0);assert.equal(last.lift,0)
 const normal=rankChange({id:'ice',from:1,to:2},{ice:{name:'Geada'}});assert.equal(normal.variant,'tap');assert.equal(rankFrame({value:normal,elapsed:2,duration:rankDuration,progress:.5}).charge,0)
 const equipped={...actor,equipped:'sword',rankReleaseVisual:{id:'ice',rank:2,heavy:true,at:8,duration:.64}}
 const copy=structuredClone(equipped),released=rankReleaseActor(equipped,8)
 assert.equal(released.equipped,'ice');assert.equal(released.castRank,2);assert.equal(released.cast,released.castDuration)
 assert.strictEqual(rankReleaseActor(equipped,9),equipped);assert.deepEqual(equipped,copy)

})

test('held primary/secondary cannot rearm after rank scene until both are released',()=>{
 const gate=createRankInputGate();assert.equal(gate.sample(true,false).primary,true);gate.block();
 for(const [a,b] of [[true,true],[false,true],[true,false]])assert.deepEqual(gate.sample(a,b),{blocked:true,primary:false,secondary:false});
 assert.deepEqual(gate.sample(false,false,.8),{blocked:true,primary:false,secondary:false});assert.deepEqual(gate.sample(false,false),{blocked:false,primary:false,secondary:false});assert.equal(gate.sample(false,true).secondary,true)
})

test('cinematic samples monotonic RAF elapsed independently of capped physics dt; hidden gaps reset',()=>{
  const clock=createRankPresentationClock(),q=createRankSequence();q.enqueue({id:'ice',variant:'hold'});q.begin()
  clock.reset(100);assert.equal(clock.sample(350),.25);assert.equal(q.advance(.25).elapsed,.24)
  assert.ok(Math.abs(q.advance(clock.sample(450)).elapsed-.34)<1e-12)
  clock.reset();assert.equal(clock.sample(12000),0);assert.ok(Math.abs(q.advance(0).elapsed-.34)<1e-12)
  assert.ok(Math.abs(q.advance(clock.sample(12016)).elapsed-.356)<1e-12)
})

test('actual pulse displacement selects native hurt pose only in the render copy',()=>{
 const actor={hp:50,hurt:0,wind:.4,swing:.2,moving:2,x:1,z:2},before=structuredClone(actor)
 const pose=rankPulseActor(actor,.2,.3);assert.ok(pose.hurt>0);assert.equal(pose.wind,0);assert.equal(pose.swing,0);assert.deepEqual(actor,before)
 assert.strictEqual(rankPulseActor(actor,.2,0),actor);assert.strictEqual(rankPulseActor(actor,.5,.3),actor)
})

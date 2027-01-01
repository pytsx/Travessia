import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,fixedStep} from '../engine/src/core.js'
import {createAgentBrain,createPerceptionScheduler} from '../engine/src/agent-brain.js'

const self={x:0,z:0,yaw:0},target={x:0,z:-2},ports={sourceId:'lamp',clear:()=>true}
test('malformed future observation must not consume sensory clock or alter last valid memory',()=>{
 const brain=createAgentBrain(),first=brain.observe(.1,self,target,ports)
 assert.equal(first.mode,'track');const before=brain.checkpoint(.1)
 for(const [s,p,o] of [
   [{...self,yaw:NaN},target,ports],
   [self,{x:Infinity,z:-1},ports],
   [self,target,{...ports,sourceId:''}],
   [self,target,{...ports,noise:-1}],
   [self,target,{...ports,clear:null}],
 ]){
   assert.throws(()=>brain.observe(100,s,p,o),/Invalid observation/)
   assert.deepEqual(brain.checkpoint(.1),before)
 }
 const next=brain.observe(.2,self,{x:0,z:-3},ports)
 assert.deepEqual(next.point,{x:0,z:-3})
 assert.equal(brain.checkpoint(.2).records[0].observedAt,.2)
})
test('duplicate or invalid future scheduler input must not consume tick, statistics, or fair ordering',()=>{
 const scheduler=createPerceptionScheduler({budget:1})
 const first=[{id:'a',dueAt:0},{id:'b',dueAt:0,urgent:true}]
 assert.deepEqual([...scheduler.select(.1,first)],['b'])
 const before=scheduler.stats()
 for(const rows of [
   [{id:'a',dueAt:0},{id:'a',dueAt:0}],
   [{id:'a',dueAt:0},{id:'bad',dueAt:NaN}],
   [{id:'',dueAt:0}],
 ]){
   assert.throws(()=>scheduler.select(100,rows),/Invalid\/duplicate agent request/)
   assert.deepEqual(scheduler.stats(),before)
 }
 assert.deepEqual([...scheduler.select(.2,first.slice().reverse())],['a'])
 assert.equal(scheduler.stats().ticks,2)
})
test('the existing fixed step yields identical sensory traces, even with rejected future inputs at 30/60/120 Hz',()=>{
 function trace(hz,inject,reverse){
  const scheduler=createPerceptionScheduler({budget:1}),brain=createAgentBrain(),events=[]
  const world=createWorld([{step(dt,w){
   assert.equal(dt,fixedStep)
   const t=w.ticks*fixedStep,rows=[{id:'a',dueAt:0},{id:'b',dueAt:0,urgent:true}]
   if(reverse)rows.reverse()
   if(inject&&[5,31].includes(w.ticks)){
    assert.throws(()=>scheduler.select(t+100,[rows[0],rows[0]]),/Invalid\/duplicate/)
    assert.throws(()=>brain.observe(t+100,self,{x:0,z:Infinity},ports),/Invalid observation/)
   }
   const grants=[...scheduler.select(t,rows)]
   const position={x:0,z:-(2+w.ticks*.01)}
   const read=grants.includes('a')?brain.observe(t,self,position,ports):brain.read(t)
   events.push({tick:w.ticks,grants,read})
  }}])
  for(let i=0;i<hz;i++)world.step(1/hz)
  assert.equal(world.ticks,60);world.dispose()
  return {events,stats:scheduler.stats(),memory:brain.checkpoint(1)}
 }
 const clean=trace(60,false,false)
 for(const hz of [30,60,120])assert.deepEqual(trace(hz,true,true),clean)
})
test('valid backward clocks are still rejected; malformed inputs do not relax monotonic order',()=>{
 const brain=createAgentBrain(),scheduler=createPerceptionScheduler({budget:1})
 brain.observe(.2,self,target,ports);scheduler.select(.2,[])
 assert.throws(()=>brain.observe(.3,self,target,{...ports,noise:-1}),/Invalid observation/)
 assert.throws(()=>scheduler.select(.3,[{id:'a',dueAt:Infinity}]),/Invalid\/duplicate/)
 assert.throws(()=>brain.observe(.1,self,target,ports),/monotonic/)
 assert.throws(()=>scheduler.select(.1,[]),/Invalid scheduler tick/)
 assert.equal(brain.observe(.3,self,target,ports).mode,'track')
 assert.equal(scheduler.select(.3,[]).size,0)
})

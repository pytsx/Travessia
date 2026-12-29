import test from 'node:test'
import assert from 'node:assert/strict'
import {markerFrameGate} from '../studio/workspace/operation-marker-gate.mjs'
function fixture(){
 let next=0,now=0,hud={tick:10,value:'E · Empurrar',committed:'0',cancelled:'0'},studioFrames=0,otherFrames=0,handle,otherHandle
 const jobs=new Map(),request=fn=>{jobs.set(++next,fn);return next},cancel=id=>jobs.delete(id)
 const gate=markerFrameGate(request,cancel,()=>({...hud}))
 const run=()=>{now+=17;const ids=[...jobs.keys()];for(const id of ids){const fn=jobs.get(id);if(fn){jobs.delete(id);fn(now)}}}
 const studio=timestamp=>{assert.equal(timestamp,now);studioFrames++;hud={...hud,tick:hud.tick+1,value:'Executando · Empurrar'};handle=gate.request(studio)}
 const other=()=>{otherFrames++;otherHandle=gate.request(other)}
 handle=gate.request(studio);otherHandle=gate.request(other);gate.arm()
 return {gate,run,get counts(){return [studioFrames,otherFrames]},get handle(){return handle},get otherHandle(){return otherHandle},get jobs(){return jobs.size}}
}
test('only first visible claim loop held; unrelated native callbacks keep running; resume once with fresh timestamp',()=>{
 const f=fixture();f.run();assert.equal(f.gate.status().state,'claimed');const claim=f.gate.status().claim
 assert.equal(claim.tick,11);f.run();f.run();assert.deepEqual(f.counts,[1,3]);assert.equal(f.gate.status().state,'held');assert.deepEqual(f.gate.status().claim,claim)
 f.gate.resume();f.gate.resume();f.run();assert.deepEqual(f.counts,[2,4]);assert.equal(f.gate.status().state,'idle');assert.equal(f.jobs,2)
})
test('cancel held original handle prevents RAF resurrection',()=>{
 const f=fixture();f.run();const handle=f.handle;f.run();assert.equal(f.gate.status().state,'held');f.gate.cancel(handle);assert.equal(f.gate.status().state,'cancelled-hold');f.gate.resume();f.run();assert.deepEqual(f.counts,[1,3]);assert.equal(f.jobs,1)
})
test('cancel original handle after rescheduling cancels the new native request, independent loop unchanged',()=>{
 const f=fixture();f.run();const handle=f.handle;f.run();f.gate.resume();f.gate.cancel(handle);f.run();assert.deepEqual(f.counts,[1,3]);f.gate.cancel(f.otherHandle);assert.equal(f.jobs,0)
})

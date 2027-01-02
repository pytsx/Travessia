import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,makeWorld,validate} from '../studio/world.js'
import {environmentDefaults,validStudioSpatialWeatherCheckpoint} from '../studio/environment.js'
import {livingSession} from '../studio/living-session.js'
import {territory} from '@travessia/engine/living-environment'
import {checkpointStorage,checkpointJSON,checkpointChecksum} from '@travessia/engine'
const document=seed=>validate({...blank(),environment:{...environmentDefaults,mode:'outdoor',surface:'procedural',weather:'auto'},
 ecology:{...territory(seed),strokes:[{kind:'stone',points:[[0,0]],radius:14,strength:1,softness:.4,erase:false}]}})
function storage(){
 const map=new Map(),writes=[]
 let fail=false
 const port={getItem:k=>map.get(k)??null,setItem(k,v){if(fail)throw Error('injected quota');writes.push(v);map.set(k,v)},removeItem:k=>map.delete(k)}
 return {provider:()=>port,writes,raw:()=>[...map.values()][0],set fail(v){fail=v}}
}
const snapshot=w=>({ecology:w.field.ecology.checkpoint(),sky:w.climate.checkpoint(),elapsed:w.climate.elapsed})
function advance(w,start,count){
 for(let i=1;i<=count;i++){w.climate.advance((start+i)/60);w.field.ecology.step(w.climate.sampleAt)}
}
function restore(doc,entry){return makeWorld(doc,entry.ecology,entry)}
test('standalone living checkpoint rejects a different real native ecology on both current and reopened owner, then retries exactly',()=>{
 const doc=document(42),foreignDoc=document(43),a=makeWorld(doc),b=makeWorld(foreignDoc),s=storage(),legacy=storage()
 advance(a,0,120);advance(b,0,120)
 const owner=livingSession(doc,s.provider),control=checkpointStorage({storage:legacy.provider,app:'travessia-studio',schema:'ecosystem-v1',revision:checkpointChecksum(checkpointJSON(doc)),type:'world',
  validate:v=>v?.ecology?.version===1&&validStudioSpatialWeatherCheckpoint(doc,v.elapsed,v.sky)})
 const before=snapshot(a),other=snapshot(b)
 assert.notEqual(before.ecology.identity,other.ecology.identity);assert.equal(before.elapsed,other.elapsed)
 assert.equal(owner.save(a.field.ecology,a.climate),true)
 assert.equal(control.write(before,{expectedSerial:0}).status,'ok');assert.equal(s.raw(),legacy.raw())
 const prior=s.raw();let observations=0
 const climate={get elapsed(){return a.climate.elapsed},checkpoint(){observations++;return a.climate.checkpoint()}}
 // Foreign ecology is fully valid in its own native world and same time,
 // unlike a malformed state. Reject before asking the climate or writer.
 assert.equal(owner.save(b.field.ecology,climate),false)
 assert.equal(observations,0);assert.equal(s.raw(),prior);assert.equal(s.writes.length,1);assert.equal(owner.status,'ok')
 const reopened=livingSession(doc,s.provider)
 assert.deepEqual(snapshot(restore(doc,reopened.initial)),before)
 assert.equal(reopened.save(b.field.ecology,b.climate),false)
 assert.equal(s.raw(),prior);assert.equal(s.writes.length,1)
 const stone=a.field.ecology.points.find(o=>o.kind==='boulder')
 assert.ok(stone&&a.field.ecology.interact(stone,'take'))
 advance(a,120,120)
 assert.equal(reopened.save(a.field.ecology,a.climate),true)
 assert.equal(control.write(snapshot(a),{expectedSerial:1}).status,'ok')
 assert.equal(s.raw(),legacy.raw());assert.equal(JSON.parse(s.raw()).serial,2)
 const cold=restore(doc,livingSession(doc,s.provider).initial)
 assert.equal(cold.field.ecology.carried,1);assert.deepEqual(snapshot(cold),snapshot(a))
})
test('foreign ecology rejection and native write failure preserve the preceding exact bytes, then a reopened same-owner retry commits',()=>{
 const doc=document(42),other=document(43),a=makeWorld(doc),b=makeWorld(other),s=storage(),owner=livingSession(doc,s.provider)
 advance(a,0,120);advance(b,0,120);assert.equal(owner.save(a.field.ecology,a.climate),true)
 const raw=s.raw(),before=snapshot(a),count=s.writes.length
 assert.equal(owner.save(b.field.ecology,b.climate),false);assert.equal(s.raw(),raw)
 advance(a,120,120);s.fail=true
 assert.equal(owner.save(a.field.ecology,a.climate),false);assert.equal(owner.status,'unavailable')
 assert.equal(s.raw(),raw);assert.equal(s.writes.length,count)
 s.fail=false;const reopened=livingSession(doc,s.provider)
 assert.deepEqual(snapshot(restore(doc,reopened.initial)),before)
 assert.equal(reopened.save(a.field.ecology,a.climate),true)
 assert.equal(JSON.parse(s.raw()).serial,2)
 assert.deepEqual(snapshot(restore(doc,livingSession(doc,s.provider).initial)),snapshot(a))
})

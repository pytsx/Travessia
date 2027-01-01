import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,makeWorld,validate} from '../studio/world.js'
import {environmentDefaults,validStudioSpatialWeatherCheckpoint} from '../studio/environment.js'
import {livingSession} from '../studio/living-session.js'
import {territory} from '@travessia/engine/living-environment'
import {checkpointStorage,checkpointJSON,checkpointChecksum} from '@travessia/engine'

const document=()=>validate({...blank(),environment:{...environmentDefaults,mode:'outdoor',surface:'procedural',weather:'auto'},
  ecology:{...territory(42),strokes:[{kind:'stone',points:[[0,0]],radius:14,strength:1,softness:.4,erase:false}]}})
function storage(){
  const map=new Map(),writes=[]
  const port={getItem:key=>map.get(key)??null,setItem(key,value){writes.push([key,value]);map.set(key,value)},removeItem:key=>map.delete(key)}
  return {map,writes,port,provider:()=>port,key:()=>[...map.keys()][0],raw:()=>[...map.values()][0]}
}
function advance(world,tick,count){
  for(let i=1;i<=count;i++){
    world.climate.advance((tick+i)/60);world.field.ecology.step(world.climate.sampleAt)
  }
  return tick+count
}
function take(world){
  const stone=world.field.ecology.points.find(row=>row.kind==='boulder')
  assert.ok(stone);assert.ok(world.field.ecology.interact(stone,'take'));return stone
}
function snapshot(world){return {ecology:world.field.ecology.checkpoint(),sky:world.climate.checkpoint(),elapsed:world.climate.elapsed}}
function restore(doc,entry){const world=makeWorld(doc,entry.ecology,entry);assert.deepEqual(snapshot(world),entry);return world}

test('standalone living world stale owner cannot overwrite a recreated same-serial ecological checkpoint',()=>{
  const doc=document(),s=storage(),a=makeWorld(doc),first=livingSession(doc,s.provider)
  const at=advance(a,0,120)
  assert.equal(first.save(a.field.ecology,a.climate),true)
  const before=s.raw(),key=s.key()
  assert.equal(JSON.parse(before).serial,1)
  // Simulate an explicit clearing and a different native owner recreating
  // the identical slot. No restore of old bytes by the save adapter.
  s.port.removeItem(key)
  const b=makeWorld(doc),second=livingSession(doc,s.provider)
  assert.equal(second.status,'missing')
  take(b);const bt=advance(b,0,180)
  assert.equal(second.save(b.field.ecology,b.climate),true)
  const latest=s.raw(),count=s.writes.length
  assert.equal(s.key(),key);assert.equal(JSON.parse(latest).serial,1);assert.notEqual(latest,before)
  const native=restore(doc,livingSession(doc,s.provider).initial)
  assert.equal(native.field.ecology.carried,1);assert.deepEqual(snapshot(native),snapshot(b))
  advance(a,at,120)
  assert.equal(first.save(a.field.ecology,a.climate),false)
  assert.equal(first.status,'conflict')
  assert.equal(s.raw(),latest);assert.equal(s.writes.length,count)
  assert.equal(first.save(a.field.ecology,a.climate),false);assert.equal(s.raw(),latest)
  assert.equal(restore(doc,livingSession(doc,s.provider).initial).field.ecology.carried,1)
  advance(b,bt,120)
  assert.equal(second.save(b.field.ecology,b.climate),true)
  assert.equal(JSON.parse(s.raw()).serial,2)
  assert.deepEqual(snapshot(restore(doc,livingSession(doc,s.provider).initial)),snapshot(b))
  assert.equal(first.save(a.field.ecology,a.climate),false)
})

test('valid original v1 envelope stays byte-identical and every admitted predecessor advances normally after reopening',()=>{
  const doc=document(),actual=storage(),control=storage(),world=makeWorld(doc)
  const keyRevision=checkpointChecksum(checkpointJSON(doc))
  const legacy=checkpointStorage({storage:control.provider,app:'travessia-studio',schema:'ecosystem-v1',revision:keyRevision,type:'world',
    validate:v=>v?.ecology?.version===1&&validStudioSpatialWeatherCheckpoint(doc,v.elapsed,v.sky)})
  let serial=0,time=0
  const owner=livingSession(doc,actual.provider)
  assert.equal(owner.status,'missing')
  for(let i=0;i<3;i++){
    time=advance(world,time,120)
    if(i===1)take(world)
    const expected=legacy.write(snapshot(world),{expectedSerial:serial})
    assert.equal(expected.status,'ok');serial=expected.serial
    assert.equal(owner.save(world.field.ecology,world.climate),true)
    assert.equal(actual.key(),legacy.key);assert.equal(actual.raw(),control.raw())
    assert.equal(JSON.parse(actual.raw()).version,1)
  }
  const prior=actual.raw(),reopened=livingSession(doc,actual.provider),again=restore(doc,reopened.initial)
  assert.equal(reopened.status,'ok');assert.equal(again.field.ecology.carried,1)
  advance(again,0,120)
  assert.equal(legacy.write(snapshot(again),{expectedSerial:serial}).status,'ok')
  assert.equal(reopened.save(again.field.ecology,again.climate),true)
  const final=actual.raw()
  assert.equal(final,control.raw());assert.notEqual(final,prior)
  assert.equal(owner.save(world.field.ecology,world.climate),false);assert.equal(owner.status,'conflict')
  assert.equal(actual.raw(),final)
})

test('corrupt and unsupported predecessors, unavailable storage and rejected native weather never rewrite durable bytes',()=>{
  const doc=document(),s=storage(),world=makeWorld(doc),owner=livingSession(doc,s.provider)
  advance(world,0,120)
  assert.equal(owner.save(world.field.ecology,world.climate),true)
  const key=s.key(),good=s.raw(),writes=s.writes.length
  const invalid=livingSession(doc,s.provider),climate=world.climate
  assert.equal(invalid.save(world.field.ecology,{elapsed:climate.elapsed+1,checkpoint:climate.checkpoint}),false)
  assert.equal(invalid.status,'invalid');assert.equal(s.raw(),good);assert.equal(s.writes.length,writes)
  for(const [raw,status] of [['not json','corrupt'],['{"format":2}','unsupported']]){
    s.map.set(key,raw)
    const rejected=livingSession(doc,s.provider)
    assert.equal(rejected.status,status);assert.equal(rejected.save(world.field.ecology,climate),false)
    assert.equal(s.raw(),raw);assert.equal(s.writes.length,writes)
  }
  s.map.set(key,good)
  const fail=livingSession(doc,s.provider)
  s.port.setItem=()=>{throw Object.assign(new Error('quota'),{name:'QuotaExceededError'})}
  assert.equal(fail.save(world.field.ecology,climate),false);assert.equal(fail.status,'unavailable');assert.equal(s.raw(),good)
  const unready=livingSession(doc,()=>{throw new Error('denied')})
  assert.equal(unready.status,'unavailable');assert.equal(unready.save(world.field.ecology,climate),false);assert.equal(s.raw(),good)
  assert.deepEqual(snapshot(restore(doc,livingSession(doc,s.provider).initial)),snapshot(world))
})

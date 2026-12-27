import test from 'node:test'
import assert from 'node:assert/strict'
import { createEncounterScheduler, sampleEncounterPosition } from '@travessia/engine'

const make=()=>createEncounterScheduler({initialDelay:3,saturatedDelay:.75,retryDelay:1,maxBurst:3})
const pressure={wave:3,cap:3,interval:8}
function fixture(){
  const actors=[],attempts=[],removed=[]
  let denied=false
  const host={actors,expired:a=>a.expired,remove:(i,a)=>{removed.push(a.id);actors.splice(i,1)},
    create:id=>{attempts.push(id);if(denied)return false;actors.push({id,expired:false});return true}}
  return {actors,attempts,removed,host,deny:v=>{denied=v}}
}
test('encounter budget, first delay, accepted serial, saturation and reverse host-authorized expiry',()=>{
  const s=make(),f=fixture()
  assert.equal(s.tick(2,pressure,f.host),0)
  assert.equal(s.delay,1)
  assert.equal(s.tick(1,pressure,f.host),3)
  assert.deepEqual(f.attempts,[0,1,2])
  assert.equal(s.serial,3);assert.equal(s.delay,8)
  assert.deepEqual(s.lastBatch,{reason:"spawned",firstSerial:0,attempted:3,spawned:3,delay:8})
  assert.ok(Object.isFrozen(s.lastBatch))
  assert.equal(s.tick(8,pressure,f.host),0)
  assert.equal(s.delay,.75)
  assert.equal(s.lastBatch.reason,"saturated")
  f.actors[0].expired=f.actors[2].expired=true
  assert.equal(s.tick(.75,pressure,f.host),2)
  assert.deepEqual(f.removed,[2,0])
  assert.deepEqual(f.actors.map(a=>a.id),[1,3,4])
  assert.equal(s.serial,5)
})
test('denied samples never force a spawn or spend serial; partial accepted batch uses authored interval',()=>{
  const s=make(),f=fixture()
  f.deny(true)
  assert.equal(s.tick(3,pressure,f.host),0)
  assert.deepEqual(f.attempts,[0]);assert.equal(s.serial,0);assert.equal(s.delay,1)
  assert.equal(s.lastBatch.reason,"unavailable")
  f.deny(false)
  const create=f.host.create
  f.host.create=id=>id===1?false:create(id)
  assert.equal(s.tick(1,pressure,f.host),1)
  assert.equal(s.serial,1);assert.equal(s.delay,8);assert.equal(f.actors.length,1)
  f.actors[0].expired=true
  assert.equal(s.tick(100,null,f.host),0,'finished gate disables cleanup and clock')
  assert.equal(f.actors.length,1);assert.equal(s.delay,8)
  s.advanceSoon(1.25);s.advanceSoon(3)
  assert.equal(s.delay,1.25)
})
test('deterministic sampled positions consume attempts in order, return first legal point or no result',()=>{
  const samples=[]
  const sample=i=>{samples.push(i);return {x:i,z:-i}}
  const first=sampleEncounterPosition(36,sample,p=>p.x===12)
  assert.deepEqual(first,{x:12,z:-12})
  assert.deepEqual(samples,Array.from({length:13},(_,i)=>i))
  samples.length=0
  assert.equal(sampleEncounterPosition(36,sample,()=>false),undefined)
  assert.deepEqual(samples,Array.from({length:36},(_,i)=>i))
  assert.throws(()=>sampleEncounterPosition(4097,sample,()=>true))
  assert.throws(()=>sampleEncounterPosition(1,()=>({x:NaN,z:0}),()=>true))
})
test('malformed quotas and recursive writes fail before an unbounded encounter',()=>{
  const s=make(),f=fixture()
  assert.throws(()=>s.tick(-1,pressure,f.host))
  assert.throws(()=>s.tick(3,{...pressure,wave:4},f.host))
  assert.throws(()=>s.tick(3,{...pressure,cap:1.5},f.host))
  assert.equal(s.delay,3)
  f.host.create=()=>{s.advanceSoon(0);return true}
  assert.throws(()=>s.tick(3,pressure,f.host),/Recursive encounter/)
  assert.equal(s.serial,0)
})

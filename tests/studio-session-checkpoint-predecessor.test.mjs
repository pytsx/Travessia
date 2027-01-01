import test from 'node:test'
import assert from 'node:assert/strict'
import {checkpointStorage,spawnCharacter} from '@travessia/engine'
import {characterController} from '@travessia/engine/character-controller'
import {blank,validate,makeWorld,simulate,studioSpec} from '../studio/world.js'
import {studioSessionCheckpoint} from '../studio/session-checkpoint.js'
import {studioTransition} from '../studio/scene-transition.js'

function memory(){
 const entries=new Map();let fail=false
 return {entries,set fail(value){fail=value},storage:()=>({getItem:k=>entries.get(k)??null,setItem(k,v){if(fail)throw Error('injected quota');entries.set(k,String(v))},removeItem:k=>entries.delete(k)})}
}
const pose=(x,z)=>({x,z,yaw:0,pitch:0})
test('opt-in raw predecessor protects equal serial replacement, invalid writes and retries without changing legacy callers',()=>{
 const m=memory(),port=checkpointStorage({storage:m.storage,app:'test',schema:'aba',revision:'one',type:'local',validate:v=>Number.isFinite(v?.x)})
 assert.equal(port.read().status,'missing')
 const first=port.write({x:1},{expectedSerial:0,expectedRaw:null});assert.equal(first.status,'ok')
 m.entries.delete(port.key)
 const second=port.write({x:2},{expectedSerial:0,expectedRaw:null});assert.equal(second.serial,first.serial);assert.notEqual(second.raw,first.raw)
 assert.equal(port.write({x:3},{expectedSerial:1,expectedRaw:first.raw}).status,'conflict')
 assert.equal(m.entries.get(port.key),second.raw)
 assert.equal(port.write({x:NaN},{expectedSerial:1,expectedRaw:second.raw}).status,'invalid')
 assert.equal(m.entries.get(port.key),second.raw)
 m.fail=true;assert.equal(port.write({x:4},{expectedSerial:1,expectedRaw:second.raw}).status,'unavailable')
 assert.equal(m.entries.get(port.key),second.raw)
 m.fail=false;const retried=port.write({x:4},{expectedSerial:1,expectedRaw:second.raw})
 assert.equal(retried.status,'ok');assert.equal(retried.serial,2)
 const legacy=port.write({x:5},{expectedSerial:2,expectedRaw:undefined});assert.equal(legacy.status,'ok');assert.equal(legacy.serial,3)
 m.entries.set(port.key,'corrupt');assert.equal(port.write({x:6},{expectedSerial:3,expectedRaw:legacy.raw}).status,'corrupt');assert.equal(m.entries.get(port.key),'corrupt')
})

test('standalone native segment crossing cannot replace a new save with the same serial',async()=>{
 const doc=validate(blank()),terrain=makeWorld(doc),sim=simulate(doc,terrain),physics=characterController(studioSpec,terrain.field,{splitSupport:false})
 const m=memory(),view={segmentObject:()=>null,segmentVisibility(){}},open=(x,z)=>{
  const checkpoint=studioSessionCheckpoint(doc,new Map(),m.storage),transition=studioTransition(doc,view,checkpoint),body=Object.assign(spawnCharacter(studioSpec,{x,z,yaw:0}),{pitch:0})
  return {checkpoint,transition,body}
 }
 const step=(h,dz=0)=>{physics.sync(sim.colliders());physics.step(h.body,1/60,{dx:0,dz});sim.step(1/60);h.transition.update(h.body.z,h.body)}
 async function walk(h,target,dz){
  let ticks=0;while((dz<0?h.body.z>target:h.body.z<target)&&ticks<400){step(h,dz);if(ticks%12===0)await new Promise(setImmediate);ticks++}
  await new Promise(setImmediate);step(h)
  assert.ok((dz<0?h.body.z<=target:h.body.z>=target)&&h.body.grounded);return ticks
 }
 const a=open(0,7);let b
 try{
  await a.transition.start(a.body.z,a.body);assert.equal(a.checkpoint.status,'ok')
  const [key]=m.entries.keys(),first=JSON.parse(m.entries.get(key));assert.equal(first.serial,1)
  m.entries.delete(key)
  b=open(2,-9);await b.transition.start(b.body.z,b.body);assert.equal(b.checkpoint.status,'ok')
  const replacement=m.entries.get(key),second=JSON.parse(replacement);assert.equal(second.serial,first.serial);assert.notDeepEqual(second.payload,first.payload)
  const ticksA=await walk(a,-8,-.08)
  assert.equal(a.transition.region,'negative');assert.equal(a.checkpoint.status,'conflict');assert.equal(m.entries.get(key),replacement)
  const ticksB=await walk(b,8,.08)
  assert.equal(b.transition.region,'positive');assert.equal(b.checkpoint.status,'ok')
  const updated=JSON.parse(m.entries.get(key));assert.equal(updated.serial,2);assert.equal(updated.payload.zone,'positive')
  assert.ok(Math.abs(updated.payload.x-2)<.01)
  assert.deepEqual(studioSessionCheckpoint(doc,new Map(),m.storage).entry.value,updated.payload)
  console.log(JSON.stringify({ticksA,ticksB,oldSerial:first.serial,newSerial:second.serial,after:updated.serial,stale:a.checkpoint.status}))
 }finally{b?.transition.dispose();a.transition.dispose();physics.dispose();sim.dispose()}
})

test('session missing/invalid/quota and fresh retry preserve the authoritative predecessor',()=>{
 const doc=validate(blank()),m=memory(),open=()=>studioSessionCheckpoint(doc,new Map(),m.storage)
 const a=open(),stale=open();assert.equal(a.entry.status,'missing')
 a.write('positive',pose(0,7));assert.equal(a.status,'ok')
 const [key]=m.entries.keys(),raw=m.entries.get(key)
 stale.write('negative',pose(0,-7));assert.equal(stale.status,'conflict');assert.equal(m.entries.get(key),raw)
 const wrong=open();wrong.write('negative',pose(0,7));assert.equal(wrong.status,'invalid');assert.equal(m.entries.get(key),raw)
 const failed=open();m.fail=true;failed.write('negative',pose(0,-7));assert.equal(failed.status,'unavailable');assert.equal(m.entries.get(key),raw)
 m.fail=false;const fresh=open();fresh.write('negative',pose(0,-7));assert.equal(fresh.status,'ok');assert.equal(open().entry.serial,2)
})

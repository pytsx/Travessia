import test from 'node:test'
import assert from 'node:assert/strict'
import {studioSessionCheckpoint} from '../studio/session-checkpoint.js'
import {studioTransition} from '../studio/scene-transition.js'
const document=()=>({version:1,world:'travessia-studio',relief:'flat',seed:42,amplitude:3,entities:[]})
const memory=()=>{const entries=new Map();return {entries,port:{getItem:k=>entries.get(k)??null,setItem:(k,v)=>entries.set(k,String(v)),removeItem:k=>entries.delete(k)}}}
test('Studio session checkpoint only opt-in; same authored revision reloads and different world cannot reuse position',async()=>{
  const doc=document(),snapshot=structuredClone(doc),{entries,port}=memory()
  const view={segmentObject:()=>null,segmentVisibility:()=>{}}
  const noStorage=studioTransition(doc,view)
  await noStorage.start(7);noStorage.dispose();assert.equal(entries.size,0)
  const first=studioSessionCheckpoint(doc,new Map(),()=>port)
  assert.equal(first.entry.status,'missing')
  const s=studioTransition(doc,view,first),body={x:1,z:7,yaw:.4,pitch:-.1}
  await s.start(body.z,body);body.z=-12
  s.update(body.z,body);await new Promise(setImmediate);s.update(body.z,body)
  s.dispose();assert.deepEqual(doc,snapshot)
  const reloaded=studioSessionCheckpoint(doc,new Map(),()=>port)
  assert.equal(reloaded.entry.status,'ok')
  assert.deepEqual(reloaded.entry.value,{zone:'negative',x:1,z:-12,yaw:.4,pitch:-.1})
  const different=studioSessionCheckpoint({...doc,seed:43},new Map(),()=>port)
  assert.equal(different.entry.status,'missing')
  const raw=[...entries];reloaded.denyRestore();reloaded.write('positive',{...body,z:7});assert.deepEqual([...entries],raw)
  const [key]=entries.keys();port.setItem(key,'corrupt')
  const broken=studioSessionCheckpoint(doc,new Map(),()=>port);assert.equal(broken.entry.status,'corrupt')
  broken.write('positive',{...body,z:7});assert.equal(port.getItem(key),'corrupt')
})

test('authored axis/cuts checkpoint accepts only its real zone, retains world revision isolation',async()=>{
 const doc={...document(),sceneSegments:{version:1,axis:'x',cuts:[-8,8],ahead:2,behind:2}}, {entries,port}=memory(),storage=()=>port
 const checkpoint=studioSessionCheckpoint(doc,new Map(),storage)
 checkpoint.write('segment-2',{x:-20,z:20,yaw:0,pitch:0});assert.equal(checkpoint.status,'invalid');assert.equal(entries.size,0)
 const good=studioSessionCheckpoint(doc,new Map(),storage)
 good.write('segment-2',{x:20,z:-20,yaw:.4,pitch:-.1});assert.equal(good.status,'ok')
 assert.deepEqual(studioSessionCheckpoint(doc,new Map(),storage).entry.value,{zone:'segment-2',x:20,z:-20,yaw:.4,pitch:-.1})
 const changed={...doc,sceneSegments:{...doc.sceneSegments,cuts:[-8,24]}}
 assert.equal(studioSessionCheckpoint(changed,new Map(),storage).entry.status,'missing')
})

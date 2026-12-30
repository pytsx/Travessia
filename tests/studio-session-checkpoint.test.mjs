import test from 'node:test'
import assert from 'node:assert/strict'
import {studioSessionCheckpoint,studioPreviewCheckpoint} from '../studio/session-checkpoint.js'
import {authorChapter} from '../studio/authoring/chapters.js'
import {campaignData,campaignVisit,sceneDoc} from '../studio/campaign.js'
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

test('campaign preview never restores a position-only sandbox, including discrete temporary worlds; standalone still works',async()=>{
 const doc={...document(),sceneSegments:{version:1,axis:'z',cuts:[0],ahead:6,behind:6}}
 const {entries,port}=memory(),view={segmentObject:()=>null,segmentVisibility(){}}
 let accesses=0
 const storage=()=>{accesses++;return port}
 const requested={requested:true}
 assert.equal(studioPreviewCheckpoint(doc,new Map(),{requested:false},storage),null)
 assert.equal(accesses,0)
 // The standalone preview still persists its native segment crossing.
 const standalone=studioPreviewCheckpoint(doc,new Map(),requested,storage)
 const stream=studioTransition(doc,view,standalone,doc.sceneSegments)
 const body={x:0,z:7,yaw:0,pitch:0};await stream.start(body.z,body)
 body.z=-8;stream.update(body.z,body);await new Promise(setImmediate);stream.update(body.z,body);stream.dispose()
 assert.equal(studioPreviewCheckpoint(doc,new Map(),requested,storage).entry.value.z,-8)
 const edit=(type,extra={})=>authorChapter(doc,{type,id:'preview-leak',title:'Caminho',chapter:'Selva',...extra})
 const mission={when:'reach',title:'Chegar',x:0,z:-20,radius:1,reward:'Sinal'}
 edit('start');edit('mission',{mission})
 edit('append',{chapter:'Outra cena',location:'shore'});edit('mission',{chapter:'Outra cena',mission})
 const data=campaignData(doc),[a,b]=data.collection.order
 edit('open',{scene:a})
 // Historical releases could create a position-only saved session for the
 // campaign itself. Do not overwrite, read or transplant it.
 const old=studioSessionCheckpoint(doc,new Map(),storage)
 old.write('segment-0',{...body,z:-8});assert.equal(old.status,'ok')
 assert.equal(studioSessionCheckpoint(doc,new Map(),storage).entry.value.z,-8)
 const temporary=sceneDoc(data.document,b).world
 assert.equal(temporary.campaign,undefined);assert.ok(temporary.sceneSegments)
 const raw=[...entries],n=accesses
 assert.equal(studioPreviewCheckpoint(doc,new Map(),requested,storage),null)
 assert.equal(studioPreviewCheckpoint(doc,new Map(),{campaign:true,requested:true},storage),null)
 assert.equal(studioPreviewCheckpoint(temporary,new Map(),{campaign:true,requested:true},storage),null)
 assert.equal(accesses,n);assert.deepEqual([...entries],raw)
 const fresh=campaignVisit(campaignData(doc))
 assert.equal(fresh.stage,'exit');assert.deepEqual(fresh.items,[]);assert.equal(fresh.resume,undefined)
})

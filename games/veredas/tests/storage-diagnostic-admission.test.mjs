import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {admitFixtureStorage,requirePreparedFixture,requireStorageReceipt,installStorageDiagnostic} from './storage-diagnostic.mjs'

const earned={tick:60,bag:{hoe:1,pick:1},matter:{revision:0,deltas:[],carried:[]}}
const raw=JSON.stringify(earned),saved=JSON.stringify({...earned,tick:1806,matter:{revision:2,deltas:[1,2],carried:[1,2]}})
const first=(changes={})=>({rendererRaw:raw,backendRaw:raw,documentStartRaw:null,seededRaw:raw,received:true,...changes})
function gate(states,{sealError=false}={}){
 const calls={read:0,reload:0,seal:0}
 return {calls,run:()=>admitFixtureStorage({earnedRaw:raw,
   read:async()=>{const value=states[calls.read++];if(value instanceof Error)throw value;return value},
   reload:async()=>{calls.reload++},
   seal:async()=>{calls.seal++;if(sealError)throw Error('cannot disarm initializer')}
 })}
}
test('initial healthy exact receipt admits once and seals before gameplay without reload',async()=>{
 const g=gate([first()]);assert.deepEqual(await g.run(),{reloaded:false});assert.deepEqual(g.calls,{read:1,reload:0,seal:1})
})
test('missing area or unobserved receipt permits at most one pre-game verification reload',async()=>{
 for(const initial of [first({backendRaw:null,received:false}),first({received:false})]){
  // A missing area can seed the original bytes in the one admission reload.
  const reseeded=gate([initial,first()]);assert.deepEqual(await reseeded.run(),{reloaded:true});assert.deepEqual(reseeded.calls,{read:2,reload:1,seal:1})
  // A surviving slot is not re-seeded and this is a real reload receipt.
  const surviving=gate([initial,first({documentStartRaw:raw,seededRaw:null,received:false})])
  assert.deepEqual(await surviving.run(),{reloaded:true});assert.deepEqual(surviving.calls,{read:2,reload:1,seal:1})
 }
})
test('repeated ephemeral/missing receipt, non-null mismatch, protocol and disarm failures cannot admit',async()=>{
 for(const initial of [first({backendRaw:null,received:false}),first({received:false})]){
  const repeated=gate([initial,initial]);await assert.rejects(()=>repeated.run(),/after one verification reload/);assert.deepEqual(repeated.calls,{read:2,reload:1,seal:0})
 }
 for(const broken of [first({backendRaw:saved}),first({seededRaw:saved}),first({documentStartRaw:saved,seededRaw:null}),first({documentStartRaw:raw,seededRaw:raw}),first({rendererRaw:null}),new Error('CDP unavailable')]){
  const g=gate([broken]);await assert.rejects(()=>g.run());assert.deepEqual(g.calls,{read:1,reload:0,seal:0})
 }
 const unrelated=gate([first({backendRaw:null,received:false}),first({rendererRaw:saved,backendRaw:saved,documentStartRaw:saved,seededRaw:null,received:false})]);await assert.rejects(()=>unrelated.run(),/fixture state changed/);assert.deepEqual(unrelated.calls,{read:2,reload:1,seal:0})
 const g=gate([first()],{sealError:true});await assert.rejects(()=>g.run(),/cannot disarm/);assert.deepEqual(g.calls,{read:1,reload:0,seal:1})
})
test('gameplay receipt is read-only and never permits repair of missing or different raw',()=>{
 requireStorageReceipt({rendererRaw:saved,backendRaw:saved})
 for(const r of [{rendererRaw:null,backendRaw:saved},{rendererRaw:saved,backendRaw:null},{rendererRaw:saved,backendRaw:raw}])assert.throws(()=>requireStorageReceipt(r),/storage/)
})
test('first read-only page requires surviving initial raw, exact durable state and matching backend',()=>{
 const healthy=first({documentStartRaw:raw,seededRaw:null,received:false})
 requirePreparedFixture(healthy,raw)
 for(const broken of [first({documentStartRaw:null,seededRaw:null}),first({documentStartRaw:saved,seededRaw:null}),first({rendererRaw:saved,backendRaw:saved,documentStartRaw:raw,seededRaw:null}),first({documentStartRaw:raw,seededRaw:raw}),first({backendRaw:null,documentStartRaw:raw,seededRaw:null})])assert.throws(()=>requirePreparedFixture(broken,raw))
})
function browserContext(){
 const slot='travessia:veredas:synthetic',writes=[],calls=[],pages=[]
 let backend=null
 const context={async newPage(){
  const initializers=[],pageEvents=new Map(),cdpEvents=new Map()
  let renderer=null,current=null,connected=false,closed=false
  const frame={url:()=> 'file:///synthetic.html'}
  const cdp={on:(name,fn)=>cdpEvents.set(name,fn),async send(method,args){
   calls.push([method,args])
   if(method==='DOMStorage.enable')return {}
   if(method==='Page.getFrameTree')return {frameTree:{frame:{id:'f',url:frame.url()}}}
   if(method==='Storage.getStorageKeyForFrame')return {storageKey:'file:///'}
   if(method==='DOMStorage.getDOMStorageItems')return {entries:backend===null?[]:[[slot,backend]]}
   throw Error('unexpected CDP '+method)
  }}
  const page={on:(e,fn)=>pageEvents.set(e,fn),mainFrame:()=>frame,url:frame.url,
   async addInitScript(fn,arg){assert(!closed);initializers.push('('+fn.toString()+')('+JSON.stringify(arg)+')')},
   async evaluate(fn,arg){assert(!closed);return vm.runInContext('('+fn.toString()+')('+JSON.stringify(arg)+')',current)},
   async close(){closed=true;initializers.length=0;current=null},isClosed:()=>closed,
   navigate(existing=backend,{connect=true}={}){
    assert(!closed);renderer=existing;backend=connect?existing:null;connected=connect
    current=vm.createContext({localStorage:{getItem:()=>renderer,setItem(key,value){
     assert.equal(key,slot);writes.push(value);renderer=value
     if(connected){const oldValue=backend;backend=value;cdpEvents.get('DOMStorage.domStorageItemAdded')?.({storageId:{storageKey:'file:///',isLocalStorage:true},key,newValue:value,oldValue})}
    }},location:{href:frame.url(),origin:'file://'},document:{hidden:false,addEventListener(){}},addEventListener(){},console:{info(){}}})
    pageEvents.get('framenavigated')?.(frame)
    for(const script of initializers)vm.runInContext(script,current)
   },
   gameSave(value){assert(!closed);renderer=backend=value},
   get renderer(){return renderer},get initializers(){return initializers.length},cdp
  };pages.push(page);return page
 }}
 return {context,slot,writes,calls,pages,get backend(){return backend},lose(){backend=null}}
}
test('actual adapter uses page-level init only, closes preparation writer and reads surviving fixture on distinct proof page',async()=>{
 const b=browserContext(),p=await b.context.newPage()
 const d=await installStorageDiagnostic(p,p.cdp,b.slot,{earned})
 p.navigate(null,{connect:false}) // renderer-only fixture, like prior failure
 assert.deepEqual(b.writes,[raw]);assert.equal(b.backend,null)
 await assert.rejects(()=>d.requireReceipt('premature'),/not disarmed/)
 let count=0
 const admission=await d.admit(async()=>{count++;p.navigate(null,{connect:true})});assert.deepEqual(admission,{reloaded:true,storageKey:'file:///'})
 assert.equal(count,1);assert.deepEqual(b.writes,[raw,raw]);assert.ok(p.isClosed());assert.equal(p.initializers,0)
 const proof=await b.context.newPage(),read=await installStorageDiagnostic(proof,proof.cdp,b.slot)
 proof.navigate();await assert.rejects(()=>read.requirePrepared(earned,'wrong key'),/storage key changed/);await read.requirePrepared(earned,admission.storageKey);assert.equal(proof.initializers,1)
 proof.gameSave(saved) // stand-in for a successful game write, not a fixture writer
 await read.requireReceipt('gameplay')
 proof.navigate();await read.requireReopened();assert.deepEqual(b.writes,[raw,raw])
 proof.navigate(null);await assert.rejects(()=>read.requireReopened(),/Saved bytes missing/)
 assert.deepEqual(b.writes,[raw,raw]);assert.equal(proof.renderer,null);assert.equal(b.backend,null)
 await assert.rejects(()=>read.admit(async()=>assert.fail('reseed')),/unavailable/)
 await assert.rejects(()=>d.admit(async()=>assert.fail('reseed')),/unavailable/)
 assert(!b.calls.some(([name])=>name.includes('ScriptToEvaluateOnNewDocument')))
})
test('fixture never overwrites non-null and loss between preparation close and proof does not reseed',async()=>{
 const b=browserContext(),p=await b.context.newPage()
 let d=await installStorageDiagnostic(p,p.cdp,b.slot,{earned})
 p.navigate(saved);assert.deepEqual(b.writes,[]);await assert.rejects(()=>d.admit(async()=>assert.fail('reseed')),/different data/)
 await p.close()
 const prep=await b.context.newPage();d=await installStorageDiagnostic(prep,prep.cdp,b.slot,{earned})
 prep.navigate(null);await d.admit(async()=>assert.fail('unexpected reload'));assert.ok(prep.isClosed())
 b.lose()
 const proof=await b.context.newPage(),read=await installStorageDiagnostic(proof,proof.cdp,b.slot)
 proof.navigate();await assert.rejects(()=>read.requirePrepared(earned,'file:///'),/Renderer storage missing/)
 assert.deepEqual(b.writes,[raw]);assert.equal(b.backend,null);assert.equal(proof.renderer,null)
})

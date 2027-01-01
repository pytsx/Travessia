import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {admitFixtureStorage,requireStorageReceipt,installStorageDiagnostic} from './storage-diagnostic.mjs'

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
test('actual adapter removable initializer seeds only before admission, then read-only reload fails missing save',async()=>{
 const slot='travessia:veredas:synthetic',initializers=new Map(),readOnly=[],pageEvents=new Map(),cdpEvents=new Map(),calls=[],writes=[]
 let renderer=null,backend=null,connected=false,current=null
 const frame={url:()=> 'file:///synthetic.html'}
 const cdp={on:(name,fn)=>cdpEvents.set(name,fn),async send(method,args){
   calls.push([method,args])
   if(method==='Page.addScriptToEvaluateOnNewDocument'){initializers.set('one',args.source);return {identifier:'one'}}
   if(method==='Page.removeScriptToEvaluateOnNewDocument'){assert.ok(initializers.delete(args.identifier));return {}}
   if(method==='DOMStorage.enable')return {}
   if(method==='Page.getFrameTree')return {frameTree:{frame:{id:'f',url:frame.url()}}}
   if(method==='Storage.getStorageKeyForFrame')return {storageKey:'file:///'}
   if(method==='DOMStorage.getDOMStorageItems')return {entries:backend===null?[]:[[slot,backend]]}
   throw Error('unexpected CDP '+method)
 }}
 const page={on:(e,fn)=>pageEvents.set(e,fn),mainFrame:()=>frame,url:frame.url,
   async addInitScript(fn,arg){readOnly.push('('+fn.toString()+')('+JSON.stringify(arg)+')')},
   async evaluate(fn,arg){return vm.runInContext('('+fn.toString()+')('+JSON.stringify(arg)+')',current)}
 }
 function navigate(existing,{connect}){
   renderer=existing;backend=connect?existing:null;connected=connect
   current=vm.createContext({localStorage:{getItem:()=>renderer,setItem(key,value){
      assert.equal(key,slot);writes.push(value);renderer=value
      if(connected){const oldValue=backend;backend=value;cdpEvents.get('DOMStorage.domStorageItemAdded')?.({storageId:{storageKey:'file:///',isLocalStorage:true},key,newValue:value,oldValue})}
    }},location:{href:frame.url(),origin:'file://'},document:{hidden:false,addEventListener(){}},addEventListener(){},console:{info(){}}})
   pageEvents.get('framenavigated')?.(frame)
   for(const script of [...initializers.values(),...readOnly])vm.runInContext(script,current)
 }
 const d=await installStorageDiagnostic(page,cdp,slot,{earned})
 navigate(null,{connect:false}) // renderer-only fixture, same failure trace
 assert.deepEqual(writes,[raw]);assert.equal(backend,null)
 await assert.rejects(()=>d.requireReceipt('premature'),/not disarmed/)
 let count=0
 assert.deepEqual(await d.admit(async()=>{count++;navigate(null,{connect:true})}),{reloaded:true})
 assert.equal(count,1);assert.deepEqual(writes,[raw,raw]);assert.equal(initializers.size,0);assert.equal(readOnly.length,1)
 renderer=backend=saved // stand-in for the real game's successful save, not a harness write
 await d.requireReceipt('gameplay')
 navigate(saved,{connect:true});await d.requireReopened();assert.deepEqual(writes,[raw,raw])
 navigate(null,{connect:true});await assert.rejects(()=>d.requireReopened(),/Saved bytes missing/)
 assert.deepEqual(writes,[raw,raw]);assert.equal(renderer,null);assert.equal(backend,null)
 assert.equal(calls.filter(([name])=>name==='Page.removeScriptToEvaluateOnNewDocument').length,1)
 await assert.rejects(()=>d.admit(async()=>{throw Error('reseed')}),/unavailable/)
})
test('fixture initializer never overwrites a non-null slot',async()=>{
 const slot='travessia:veredas:synthetic';let source,events=0
 const page={on(){},async addInitScript(){throw Error('unexpected')}}
 const cdp={on(){},async send(method,arg){if(method==='Page.addScriptToEvaluateOnNewDocument'){source=arg.source;return {identifier:'one'}}if(method==='DOMStorage.enable')return {};throw Error(method)}}
 await installStorageDiagnostic(page,cdp,slot,{earned})
 const ctx=vm.createContext({localStorage:{getItem:()=>saved,setItem(){events++}},location:{href:'file:///synthetic',origin:'file://'},document:{hidden:false,addEventListener(){}},addEventListener(){},console:{info(){}}})
 vm.runInContext(source,ctx);assert.equal(events,0);assert.equal(ctx.__veredasSaveAtDocumentStart,saved);assert.equal(ctx.__veredasFixtureSeededRaw,null)
})

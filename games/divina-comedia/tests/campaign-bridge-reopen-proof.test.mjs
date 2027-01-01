import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {installBridgeFixture,installBridgeReadOnly,requireBridgeRaw,assertBridgeCheckpoint} from './campaign-bridge-reopen-proof.mjs'
import {bridgeCases,completedCampaignFixture} from './campaign-link-fixtures.mjs'

test('all actual authored bridge IDs validate distinct entry, partial, cleared, and arrived checkpoints',()=>{
  for(const c of bridgeCases){
    const data=completedCampaignFixture(c.from),seeds=[data.seeds[c.from],data.seeds[c.to]]
    const raw=(checkpoint,defeated)=>JSON.stringify({...data,connection:{id:c.id,version:1,seeds,checkpoint,defeated}})
    assert.equal(assertBridgeCheckpoint(raw('entry',[]),c,[],'entry').chapter,c.from)
    assert.equal(assertBridgeCheckpoint(raw('entry',[c.encounterIds[0]]),c,[c.encounterIds[0]],'partial').connection.checkpoint,'entry')
    assert.deepEqual(assertBridgeCheckpoint(raw('cleared',c.encounterIds),c,c.encounterIds,'cleared').connection.defeated,c.encounterIds)
    assert.equal(assertBridgeCheckpoint(JSON.stringify({...data,chapter:c.to}),c,[],'arrival').chapter,c.to)
    assert.throws(()=>assertBridgeCheckpoint(raw('entry',[]),c,c.encounterIds,'cleared'))
    assert.throws(()=>assertBridgeCheckpoint(raw('cleared',[999]),c,c.encounterIds,'cleared'))
    assert.throws(()=>assertBridgeCheckpoint(raw('cleared',c.encounterIds),c,[],'arrival'))
    assert.throws(()=>assertBridgeCheckpoint(null,c,[],'entry'))
  }
})
test('initial writer cannot overwrite a profile; later documents only read, including missing storage',()=>{
  const old={window:globalThis.window,localStorage:globalThis.localStorage,HTMLCanvasElement:globalThis.HTMLCanvasElement}
  const map=new Map(),writes=[]
  try{
    globalThis.localStorage={getItem:key=>map.get(key)??null,setItem(key,value){writes.push(key);map.set(key,value)}}
    const key='test slot',raw='fixture',names='["fixture"]',settings='{}'
    installBridgeFixture({key,raw,names,settings})
    assert.deepEqual(writes,[key,'comedia.names','comedia.settings'])
    assert.throws(()=>installBridgeFixture({key,raw:'other',names,settings}),/occupied/)
    assert.equal(map.get(key),raw)
    // Actual proof initializer never seeds or overwrites, even in failure.
    globalThis.window={requestAnimationFrame:()=>0};globalThis.HTMLCanvasElement=class{}
    installBridgeReadOnly(key);assert.equal(window.__bridgeStartRaw,raw)
    map.delete(key);installBridgeReadOnly(key);assert.equal(window.__bridgeStartRaw,null)
    assert.deepEqual(writes,[key,'comedia.names','comedia.settings'])
  }finally{for(const [key,value] of Object.entries(old))if(value===undefined)delete globalThis[key];else globalThis[key]=value}
})
test('renderer and browser backend must both contain exact prior bytes without any fallback',()=>{
  const raw='{"checkpoint":"entry"}'
  assert.doesNotThrow(()=>requireBridgeRaw({renderer:raw,backend:raw},raw,'normal'))
  for(const actual of [{renderer:null,backend:null},{renderer:raw,backend:null},{renderer:raw,backend:'other'},{renderer:'other',backend:raw}])
    assert.throws(()=>requireBridgeRaw(actual,raw,'reload'))
})
test('optional proof reuses native driver and has no save-writing path after initial preparation',()=>{
 const driver=readFileSync(new URL('./all-bridges-browser.mjs',import.meta.url),'utf8')
 const proof=readFileSync(new URL('./campaign-bridge-reopen-proof.mjs',import.meta.url),'utf8')
 assert.match(driver,/if\(process\.env\.BRIDGE_REOPEN==='1'\)[\s\S]*?runBridgeReopen\(c,\{url,driveBatch\}\)[\s\S]*?else for\(const c of cases\)proofs\.push\(await run\(c\)\)/)
 assert.match(proof,/await prep\.close\(\);assert\.equal\(prep\.isClosed\(\),true\)[\s\S]*?const page=await context\.newPage\(\)/)
 assert.match(proof,/await page\.reload\([\s\S]*?requireStable\(raw,pagehideRaw,c,defeated,phase\)[\s\S]*?beforeMenu\(pagehideRaw,phase\)[\s\S]*?openMenu\(chapter\)/)
 const after=proof.slice(proof.indexOf('const page=await context.newPage()'))
 assert.doesNotMatch(after,/localStorage\.(?:setItem|removeItem)|lab\.begin\(|g\.hurt\(|Object\.assign\(g\.p/)
 assert.match(after,/reopen\('entry',\[\]\)[\s\S]*?reopen\('partial',defeated\)[\s\S]*?reopen\('cleared',c\.encounterIds\)[\s\S]*?reopen\('arrival',\[\]\)/)
})

test('ready-before-freeze diagnostics are read-only; numeric Playwright polling cannot wait on the intentionally held application RAF',()=>{
 const old={window:globalThis.window,document:globalThis.document,localStorage:globalThis.localStorage,HTMLCanvasElement:globalThis.HTMLCanvasElement}
 const callbacks=[],writes=[]
 try{
  globalThis.localStorage={getItem:()=>null,setItem(...args){writes.push(args)}}
  globalThis.HTMLCanvasElement=class{}
  globalThis.document={querySelector:s=>({'#loading':{hidden:true},'#hud':{hidden:false}})[s]}
  globalThis.window={requestAnimationFrame:fn=>{callbacks.push(fn);return callbacks.length}}
  installBridgeReadOnly('slot')
  window.lab={game:{i:0,mode:'play',time:5},view:{age:5,campaignBridge:{active:true}},film:null}
  window.bridgeFreezeOnReady=true
  let executed=0;window.requestAnimationFrame(()=>executed++)
  callbacks.shift()(10)
  assert.equal(window.bridgeFixtureFrozen,true);assert.equal(executed,0)
  assert.deepEqual(window.__bridgeProofHeartbeat,{callbacks:1,held:1,last:10,ready:{at:10,chapter:0,time:5,viewAge:5,active:true}})
  // A normal non-RAF read/poll can still observe the exact readiness facts;
  // no app tick or storage write is forced by the diagnostic.
  callbacks.shift()(20)
  assert.equal(executed,0);assert.equal(window.__bridgeProofHeartbeat.held,2)
  assert.equal(window.lab.game.time,5);assert.deepEqual(writes,[])
  const source=readFileSync(new URL('./campaign-bridge-reopen-proof.mjs',import.meta.url),'utf8')
  assert.match(source,/page\.setDefaultTimeout\(180000\)/)
  assert.match(source,/waitForFunction\(chapter=>lab\.game\?\.i===chapter&&lab\.view&&document\.querySelector\('#loading'\)\.hidden,chapter,\{polling:100\}\)/)
  assert.match(source,/waitForFunction\(\(\)=>lab\.game\.mode==='play'&&!lab\.film&&!document\.querySelector\('#hud'\)\.hidden,null,\{polling:100\}\)/)
  assert.match(source,/startup\('native-continue-failed',chapter\)/)
 }finally{for(const [key,value] of Object.entries(old))if(value===undefined)delete globalThis[key];else globalThis[key]=value}
})

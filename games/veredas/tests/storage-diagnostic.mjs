import {isDeepStrictEqual} from 'node:util'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

// The offline file:// proof exercises the browser's own persistence in a
// fresh disk-backed profile instead of an ephemeral browser context.
// Each run gets a fresh, isolated profile; no storage is copied or injected
// here. Keep one idle page so closing the fixture writer cannot close the
// persistent browser's last tab before the independent read-only proof.
export async function openGroundPersistenceContext(chromium,options){
  const profile=await mkdtemp(join(tmpdir(),'travessia-veredas-ground-'))
  let context
  const removeProfile=()=>rm(profile,{recursive:true,force:true})
  const closeProfile=async()=>{
    // Do not remove a profile still potentially owned by a live browser.
    if(context)await context.close()
    await removeProfile()
  }
  try{
    context=await chromium.launchPersistentContext(profile,options)
    if(!context.pages().length)await context.newPage()
  }catch(error){
    try{await closeProfile()}catch(cleanup){
      throw new AggregateError([error,cleanup],'Ground proof profile initialization and cleanup failed')
    }
    throw error
  }
  let closing
  return Object.freeze({context,close(){return closing??=closeProfile()}})
}

// Read-only diagnostics after admission. A synthetic ground-tool fixture may
// be seeded only during a bounded initial admission, never after gameplay.
// CDP receipts corroborate the browser's storage area; only a real reload
// proves this document sees the durable bytes.
export function requireStorageReceipt({rendererRaw,backendRaw}){
  if(typeof rendererRaw!=='string'||rendererRaw.length===0)throw Error('Renderer storage missing')
  if(backendRaw!==rendererRaw)throw Error('CDP storage receipt mismatch')
}
function fixtureStateMatches(earnedRaw,raw){
  const {tick:initialTick,player:initialPlayer,...initialState}=JSON.parse(earnedRaw)
  if(typeof raw!=='string')return false
  try{
    const {tick,player,...state}=JSON.parse(raw)
    return Number.isSafeInteger(tick)&&tick>=initialTick&&isDeepStrictEqual(state,initialState)&&
      (initialPlayer?Number.isFinite(player?.x)&&Number.isFinite(player?.z)&&
        Math.hypot(player.x-initialPlayer.x,player.z-initialPlayer.z)<.02:player===undefined)
  }catch{return false}
}
export function requirePreparedFixture(receipt,earnedRaw){
  requireStorageReceipt(receipt)
  if(receipt.seededRaw!==null||!fixtureStateMatches(earnedRaw,receipt.documentStartRaw)||!fixtureStateMatches(earnedRaw,receipt.rendererRaw))
    throw Error('Prepared fixture missing or changed in read-only proof page')
}
export async function admitFixtureStorage({read,reload,seal,earnedRaw}){
  // No work has happened during admission. Idle clock/physical settling can
  // change tick and pose; all actual authored/earned state must remain exact.
  const sameFixture=raw=>fixtureStateMatches(earnedRaw,raw)
  const check=(r,bootstrap)=>{
    if(typeof r.rendererRaw!=='string'||r.rendererRaw.length===0)throw Error('Initial fixture missing')
    if(r.documentStartRaw===null?r.seededRaw!==earnedRaw:r.seededRaw!==null)throw Error('Initial fixture bytes changed or non-null slot overwritten')
    if(!bootstrap&&r.documentStartRaw!==null&&r.documentStartRaw!==earnedRaw)throw Error('Initial fixture slot already contains different data')
    if(!sameFixture(r.rendererRaw)||(r.documentStartRaw!==null&&!sameFixture(r.documentStartRaw)))throw Error('Initial fixture state changed before gameplay')
    if(r.backendRaw!==null&&r.backendRaw!==r.rendererRaw)throw Error('Initial CDP storage receipt mismatch')
    // A prior real document already owned these bytes on the verification
    // reload. If raw was absent and synthetic fixture seeded again, require
    // a receipt in this new document instead of trusting a renderer cache.
    return r.backendRaw===r.rendererRaw&&(r.received||(bootstrap&&r.documentStartRaw!==null&&r.seededRaw===null))
  }
  let state=await read(),reloaded=false
  if(!check(state,false)){
    // One verification reload only, before any gameplay; the initializer may
    // fill an empty slot with the original synthetic fixture, never overwrite.
    await reload();reloaded=true;state=await read()
    if(!check(state,true))throw Error('Initial storage admission failed after one verification reload')
  }
  await seal() // If disarm fails, gameplay must not begin.
  return Object.freeze({reloaded})
}
export async function installStorageDiagnostic(page,cdp,slot,{earned}={}){
  const seedMode=earned!==undefined
  const init=({slot,seedMode,earned})=>{
    const describe=raw=>{
      if(typeof raw!=='string')return {type:typeof raw,bytes:null}
      let hash=2166136261
      for(let i=0;i<raw.length;i++)hash=Math.imul(hash^raw.charCodeAt(i),16777619)
      try{
        const s=JSON.parse(raw)
        return {bytes:raw.length,hash:(hash>>>0).toString(16),tick:s?.tick,playerX:s?.player?.x,
          matterRevision:s?.matter?.revision,deltas:s?.matter?.deltas?.length,tickets:s?.matter?.carried?.length}
      }catch{return {bytes:raw.length,hash:(hash>>>0).toString(16),invalidJson:true}}
    }
    const sample=(phase,initial)=>{
      let info,error=null,keys=[]
      try {
        info=describe(initial===undefined?localStorage.getItem(slot):initial)
        keys=Object.keys(localStorage).filter(k=>k.startsWith('travessia:veredas:'))
      } catch(e){error=e.name}
      console.info('VEREDAS STORAGE '+JSON.stringify({phase,href:location.href,origin:location.origin,
        hidden:document.hidden,...info,keys,error}))
    }
    const raw=localStorage.getItem(slot)
    globalThis.__veredasSaveAtDocumentStart=raw
    globalThis.__veredasStorageSample=sample
    sample('document-start-before-fixture',raw)
    // Preserve the original ground-tool context init's exact write predicate.
    globalThis.__veredasFixtureSeededRaw=null
    if(seedMode&&raw===null){
      const seeded=JSON.stringify(earned)
      localStorage.setItem(slot,seeded)
      globalThis.__veredasFixtureSeededRaw=seeded
    }
    if(seedMode)sample('document-start-after-fixture')
    addEventListener('pagehide',()=>sample('pagehide-before-app'))
    document.addEventListener('visibilitychange',()=>{if(document.hidden)sample('hidden-before-app')})
  }
  // Playwright page-level init is installed on this page's real target
  // across file:// navigation. The preparation page is physically closed
  // before a separate read-only proof page can exist; context has no writer.
  let sealed=!seedMode,preparedKey
  await page.addInitScript(init,{slot,seedMode,earned})
  let receipts=new Set()
  page.on('console',m=>{const text=m.text();if(text.startsWith('VEREDAS STORAGE '))console.log(text)})
  page.on('crash',()=>console.log('VEREDAS PAGE CRASH',page.url()))
  page.on('framenavigated',frame=>{if(frame===page.mainFrame()){receipts.clear();console.log('VEREDAS NAVIGATION',frame.url())}})
  try{
    await cdp.send('DOMStorage.enable')
    for(const type of ['domStorageItemAdded','domStorageItemUpdated','domStorageItemRemoved','domStorageItemsCleared']){
      cdp.on('DOMStorage.'+type,({storageId,key,newValue,oldValue})=>{
        if(storageId?.isLocalStorage===false||key&&key!==slot)return
        if(key===slot&&typeof newValue==='string'){
          // Bounded recent receipts; store only the exact synthetic slot bytes.
          if(receipts.size>=32)receipts.delete(receipts.values().next().value)
          receipts.add(newValue)
        }
        console.log('VEREDAS CDP STORAGE',JSON.stringify({type,storageId,key,oldBytes:oldValue?.length??null,newBytes:newValue?.length??null}))
      })
    }
  }catch(e){console.log('VEREDAS CDP STORAGE unavailable',e.message)}
  async function frame(phase){
    try{
      const {frameTree}=await cdp.send('Page.getFrameTree')
      const {storageKey}=await cdp.send('Storage.getStorageKeyForFrame',{frameId:frameTree.frame.id})
      console.log('VEREDAS STORAGE FRAME',JSON.stringify({phase,url:frameTree.frame.url,storageKey}))
    }catch(e){console.log('VEREDAS STORAGE FRAME unavailable',phase,e.message)}
  }
  const sample=phase=>page.evaluate(phase=>globalThis.__veredasStorageSample(phase),phase)
  const storageReceipt=async phase=>{
    const {frameTree}=await cdp.send('Page.getFrameTree')
    const {storageKey}=await cdp.send('Storage.getStorageKeyForFrame',{frameId:frameTree.frame.id})
    const read=()=>page.evaluate(slot=>({rendererRaw:localStorage.getItem(slot),documentStartRaw:globalThis.__veredasSaveAtDocumentStart,seededRaw:globalThis.__veredasFixtureSeededRaw}),slot)
    const before=await read()
    const {entries}=await cdp.send('DOMStorage.getDOMStorageItems',{storageId:{storageKey,isLocalStorage:true}})
    const backendRaw=entries.find(([key])=>key===slot)?.[1]??null
    const after=await read()
    // Automatic save may advance a tick between the two read-only samples.
    // Compare exact raw from either observed sample, never invent a save.
    const rendererRaw=backendRaw===before.rendererRaw?before.rendererRaw:after.rendererRaw
    const received=receipts.has(rendererRaw)
    console.log('VEREDAS STORAGE RECEIPT',JSON.stringify({phase,storageKey,rendererBytes:rendererRaw?.length??null,backendBytes:backendRaw?.length??null,exact:rendererRaw===backendRaw,received,documentStartBytes:after.documentStartRaw?.length??null,seeded:after.seededRaw!==null}))
    return {...after,rendererRaw,backendRaw,received,storageKey}
  }
  const seal=async()=>{
    if(sealed)throw Error('Initial fixture already disarmed')
    await page.close()
    if(!page.isClosed())throw Error('Initial fixture page did not close')
    sealed=true
  }
  return {
    async admit(reload){
      if(!seedMode||sealed)throw Error('Initial fixture admission unavailable')
      let storageKey
      const result=await admitFixtureStorage({read:async()=>{
        const receipt=await storageReceipt('initial-admission')
        if(typeof receipt.storageKey!=='string'||!receipt.storageKey)throw Error('Initial storage key missing')
        if(storageKey!==undefined&&receipt.storageKey!==storageKey)throw Error('Initial storage key changed')
        storageKey=receipt.storageKey;return receipt
      },reload,seal,earnedRaw:JSON.stringify(earned)})
      console.log('VEREDAS INITIAL STORAGE ADMITTED',JSON.stringify({...result,storageKey}))
      return {...result,storageKey}
    },
    async requirePrepared(earned,expectedStorageKey){
      if(seedMode)throw Error('Only the read-only proof page can admit prepared storage')
      const receipt=await storageReceipt('prepared-proof-page')
      if(typeof expectedStorageKey!=='string'||receipt.storageKey!==expectedStorageKey)throw Error('Prepared fixture storage key changed')
      requirePreparedFixture(receipt,JSON.stringify(earned))
      preparedKey=receipt.storageKey
      console.log('VEREDAS PREPARED FIXTURE SURVIVED PAGE CLOSE')
    },
    async requireReceipt(phase){
      if(seedMode||!sealed)throw Error('Initial fixture not disarmed')
      const receipt=await storageReceipt(phase)
      if(preparedKey!==undefined&&receipt.storageKey!==preparedKey)throw Error('Proof storage key changed')
      requireStorageReceipt(receipt)
    },
    async requireReopened(){
      if(seedMode||!sealed)throw Error('Initial fixture not disarmed')
      const receipt=await storageReceipt('reopened')
      if(preparedKey!==undefined&&receipt.storageKey!==preparedKey)throw Error('Proof storage key changed')
      if(typeof receipt.documentStartRaw!=='string'||receipt.seededRaw!==null)throw Error('Saved bytes missing at document start; no fixture restore permitted')
      requireStorageReceipt(receipt)
    },
    sample,frame,
    async late(){
      await page.evaluate(()=>{
        addEventListener('pagehide',()=>globalThis.__veredasStorageSample('pagehide-after-app'))
        document.addEventListener('visibilitychange',()=>{if(document.hidden)globalThis.__veredasStorageSample('hidden-after-app')})
      })
      await sample('after-boot')
      await frame('after-boot')
    }
  }
}

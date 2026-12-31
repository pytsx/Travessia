// Read-only test instrumentation. The only write is the ground-tool fixture's
// pre-existing conditional earnedStart seed, never used by the real journey.
export async function installStorageDiagnostic(page,cdp,slot,{earned}={}){
  const seedMode=earned!==undefined
  const install=seedMode?page.context():page
  await install.addInitScript(({slot,seedMode,earned})=>{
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
    if(seedMode&&raw===null)localStorage.setItem(slot,JSON.stringify(earned))
    if(seedMode)sample('document-start-after-fixture')
    addEventListener('pagehide',()=>sample('pagehide-before-app'))
    document.addEventListener('visibilitychange',()=>{if(document.hidden)sample('hidden-before-app')})
  },{slot,seedMode,earned})
  page.on('console',m=>{const text=m.text();if(text.startsWith('VEREDAS STORAGE '))console.log(text)})
  page.on('crash',()=>console.log('VEREDAS PAGE CRASH',page.url()))
  page.on('framenavigated',frame=>{if(frame===page.mainFrame())console.log('VEREDAS NAVIGATION',frame.url())})
  try{
    await cdp.send('DOMStorage.enable')
    for(const type of ['domStorageItemAdded','domStorageItemUpdated','domStorageItemRemoved','domStorageItemsCleared']){
      cdp.on('DOMStorage.'+type,({storageId,key,newValue,oldValue})=>{
        if(storageId?.isLocalStorage===false||key&&key!==slot)return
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
  return {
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

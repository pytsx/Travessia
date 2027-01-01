// Optional durability proof, using the existing native all-bridges driver.
// One initial fixture writer, then exclusively real game saves and reloads.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {mkdtemp,rm,mkdir,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {installNativeSilentSink} from '../../../tools/native-browser-audio.mjs'
import {completedCampaignFixture} from './campaign-link-fixtures.mjs'

const digest=raw=> typeof raw==='string'?createHash('sha256').update(raw).digest('hex'):null
export function installBridgeFixture({key,raw,names,settings}){
  if(localStorage.getItem(key)!==null||localStorage.getItem('comedia.names')!==null)throw Error('Initial bridge fixture slot already occupied')
  localStorage.setItem(key,raw)
  localStorage.setItem('comedia.names',names)
  localStorage.setItem('comedia.settings',settings)
}
export function installBridgeReadOnly(key){
  window.__bridgeStartRaw=localStorage.getItem(key)
  Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})
  const raf=window.requestAnimationFrame.bind(window)
  const heartbeat=window.__bridgeProofHeartbeat={callbacks:0,held:0,last:null,ready:null}
  window.requestAnimationFrame=fn=>raf(function pending(t){
    heartbeat.callbacks++;heartbeat.last=t
    // The actual UI completes startup/film before freezing at the first
    // eligible native frame. No native step is injected or model rewritten.
    const l=window.lab
    if(window.bridgeFreezeOnReady&&l?.game?.mode==='play'&&l.view&&!l.film&&document.querySelector('#loading')?.hidden&&document.querySelector('#hud')?.hidden===false){
      heartbeat.ready={at:t,chapter:l.game.i,time:l.game.time,viewAge:l.view.age,active:!!l.view.campaignBridge?.active}
      window.bridgeFixtureFrozen=true;window.bridgeFreezeOnReady=false
    }
    if(window.bridgeFixtureFrozen){heartbeat.held++;raf(pending)}else fn(t)
  })
}
export function requireBridgeRaw({renderer,backend},expected,label){
  assert.equal(typeof expected,'string',label+' expected bytes missing')
  assert.equal(renderer,expected,label+' renderer mismatch')
  assert.equal(backend,expected,label+' browser storage backend mismatch')
}
export function assertBridgeCheckpoint(raw,c,defeated,phase){
  assert.equal(typeof raw,'string','durable bridge slot missing')
  const data=JSON.parse(raw)
  assert.equal(data.chapter,phase==='arrival'?c.to:c.from)
  assert.equal(data.free,false)
  if(phase==='arrival'){assert.equal(data.connection,undefined);return data}
  const checkpoint=data.connection
  assert.ok(checkpoint,'missing persisted connection')
  assert.equal(checkpoint.id,c.id);assert.equal(checkpoint.version,1)
  assert.equal(checkpoint.checkpoint,phase==='cleared'?'cleared':'entry')
  assert.deepEqual(checkpoint.seeds,[data.seeds[c.from],data.seeds[c.to]])
  assert.deepEqual([...checkpoint.defeated].sort((a,b)=>a-b),[...defeated].sort((a,b)=>a-b))
  return data
}
function requireStable(before,after,c,defeated,phase){
  const a=assertBridgeCheckpoint(before,c,defeated,phase),b=assertBridgeCheckpoint(after,c,defeated,phase)
  // No world progress is permitted between the frozen checkpoint and reload.
  for(const key of ['name','chapter','origin','difficulty','seeds','kills','assists','deaths','choices','blessing','stars'])assert.deepEqual(b[key],a[key],key)
  assert.deepEqual(b.connection,a.connection,'persisted bridge authority changed before reload')
  assert.deepEqual(b.levels,a.levels,'durable regional state changed before reload')
}
async function browserRaw(page,cdp,key){
  const {frameTree}=await cdp.send('Page.getFrameTree')
  const {storageKey}=await cdp.send('Storage.getStorageKeyForFrame',{frameId:frameTree.frame.id})
  const renderer=await page.evaluate(key=>localStorage.getItem(key),key)
  const {entries}=await cdp.send('DOMStorage.getDOMStorageItems',{storageId:{storageKey,isLocalStorage:true}})
  return {renderer,backend:entries.find(([id])=>id===key)?.[1]??null,storageKey}
}
export async function runBridgeReopen(c,{url,driveBatch}){
  const profile=await mkdtemp(join(tmpdir(),'travessia-bridge-reopen-'))
  let context,primary
  const data=completedCampaignFixture(c.from),key='comedia.1.campanha.'+data.name.toLocaleLowerCase('pt-BR')
  const fixture=JSON.stringify(data),errors=[],receipts=[],out=process.env.SNAP_DIR
  const log=(phase,row={})=>console.log('BRIDGE DURABLE '+JSON.stringify({id:c.id,phase,...row}))
  try{
    context=await chromium.launchPersistentContext(profile,{executablePath:process.env.CHROME_BIN||undefined,offline:true,
      viewport:{width:860,height:520},args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
    // Keep the context's idle page independent of the disposable writer.
    if(!context.pages().length)await context.newPage()
    const prep=await context.newPage()
    await installNativeSilentSink(prep)
    await prep.addInitScript(installBridgeFixture,{key,raw:fixture,names:JSON.stringify([data.name]),settings:JSON.stringify({quality:0,vol:0,music:0,voices:false,motion:false})})
    await prep.goto(url,{waitUntil:'domcontentloaded'})
    const prepCdp=await context.newCDPSession(prep),seeded=await browserRaw(prep,prepCdp,key)
    requireBridgeRaw(seeded,fixture,'initial writer')
    await prepCdp.detach();await prep.close();assert.equal(prep.isClosed(),true)
    const page=await context.newPage(),cdp=await context.newCDPSession(page)
    await installNativeSilentSink(page)
    await page.addInitScript(installBridgeReadOnly,key)
    page.setDefaultTimeout(180000)
    let pagehideRaw=null
    page.on('console',m=>{
      const msg=m.text()
      if(msg.startsWith('BRIDGE-PAGEHIDE-RAW '))pagehideRaw=JSON.parse(msg.slice('BRIDGE-PAGEHIDE-RAW '.length))
      else if(m.type()==='error')errors.push(msg.slice(0,500))
    })
    page.on('pageerror',error=>errors.push(error.message))
    page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('Unexpected network request')})
    async function beforeMenu(expected,label){
      await page.waitForFunction(()=>window.lab,null,{polling:100})
      assert.equal(page.url(),url)
      const actual=await browserRaw(page,cdp,key)
      assert.equal(actual.storageKey,seeded.storageKey,'file storage origin changed')
      const started=await page.evaluate(()=>window.__bridgeStartRaw)
      log(label+'-document-start',{bytes:started?.length??null,sha256:digest(started),backendSha:digest(actual.backend)})
      requireBridgeRaw(actual,expected,label);assert.equal(started,expected,label+' actual document-start bytes differ')
    }
    async function startup(label,chapter){
      const state=await Promise.race([page.evaluate(()=>{
        const l=window.lab,g=l?.game,v=l?.view,loading=document.querySelector('#loading'),hud=document.querySelector('#hud'),panel=document.querySelector('#panel')
        return {chapter:g?.i,mode:g?.mode,time:g?.time,view:!!v,viewAge:v?.age,bridge:v?.campaignBridge?.link?.id,
          active:v?.campaignBridge?.active,loading:loading?{hidden:loading.hidden,text:loading.textContent?.slice(0,300)}:null,
          hudHidden:hud?.hidden,film:l?.film?.lines,rankQueued:l?.rankQueued,panel:panel?.textContent.slice(0,300),
          frozen:!!window.bridgeFixtureFrozen,armed:!!window.bridgeFreezeOnReady,heartbeat:window.__bridgeProofHeartbeat}
      }).catch(e=>({diagnostic:e.message})),new Promise(resolve=>setTimeout(()=>resolve({diagnostic:'startup sample unavailable'}),5000))])
      log(label,{expectedChapter:chapter,state,errors:errors.slice(0,8)})
    }
    async function openMenu(chapter){
      await page.evaluate(()=>{window.bridgeFreezeOnReady=true})
      await page.getByRole('button',{name:'Campanha',exact:true}).click()
      const region=chapter===c.from?c.region:c.destination
      await page.getByRole('button',{name:'Continuar · '+region,exact:true}).click()
      await startup('native-continue-clicked',chapter)
      // Playwright's main-world RAF polling can capture the test-controlled
      // wrapper on document reload. Observe with its normal numeric polling
      // (same timeout, same real readiness predicate as the canonical driver).
      try{
        await page.waitForFunction(chapter=>lab.game?.i===chapter&&lab.view&&document.querySelector('#loading').hidden,chapter,{polling:100})
        if(await page.locator('#skip').isVisible())await page.keyboard.press('Space')
        await page.waitForFunction(()=>lab.game.mode==='play'&&!lab.film&&!document.querySelector('#hud').hidden,null,{polling:100})
      }catch(error){await startup('native-continue-failed',chapter);throw error}
      await startup('native-continue-ready',chapter)
      await page.evaluate(key=>{
        window.bridgeFixtureFrozen=true
        // Register after production pagehide handler, record its final real
        // save, never write a byte or seed from this proof page.
        window.addEventListener('pagehide',()=>console.info('BRIDGE-PAGEHIDE-RAW '+JSON.stringify(localStorage.getItem(key))),{once:true})
      },key)
    }
    async function bindDriver(){
      await page.evaluate(c=>{
        const g=lab.game,v=lab.view,b=v.campaignBridge
        window.bridgeProof={actor:g.p,camera:v.cam,game:g,book:g.book,profile:g.book.profile,loadout:g.loadout,hero:v.cast.hero,
          bridge:b,ids:c.encounterIds,seen:new Set(),maxStep:0,cameraOriginDelta:0,rebases:0,rebaseDrawMs:[],loading:false,
          premature:false,sawLockedEncounter:false,sourceBest:g.p.z,sourceStall:0,jumps:0}
      },c)
    }
    let last,farewell=0
    async function drive(stage,third,budget){
      let used=0
      for(let batch=0;batch<Math.ceil(budget/600)+3&&used<budget;batch++){
        last=await page.evaluate(driveBatch,{stage,third,limit:Math.min(600,budget-used)})
        used+=last.ticks
        assert.equal(last.glError,0);assert.equal(last.contextLost,false)
        assert(last.sameActor&&last.sameCamera&&last.sameGame&&last.sameBook&&last.sameProfile&&last.sameLoadout&&last.sameHero)
        assert(last.hp>0&&last.maxStep<.42&&!last.loading&&!last.premature&&last.cameraOriginDelta<1e-5)
        if(last.film){
          assert(c.farewell&&last.film.exit&&last.film.lines.includes('v10')&&farewell===0)
          farewell++;await page.keyboard.press('Space')
          await page.waitForFunction(()=>!lab.film&&lab.game.mode==='play',null,{polling:100});continue
        }
        if(last.needsJump){
          await page.keyboard.press('Space')
          assert.equal(await page.evaluate(()=>{const p=window.bridgeProof;p.sourceStall=0;p.jumps++;return lab.game.p.vy>0}),true)
          continue
        }
        assert.equal(last.rankQueued,false);assert.equal(last.mode,'play')
        if(stage==='entry'&&last.active||stage==='partial'&&last.checkpoint?.defeated?.length>0||
          stage==='encounters'&&last.checkpoint?.checkpoint==='cleared'||stage==='arrival'&&last.committed)return used
        assert(last.ticks>0,'native driver made no progress')
      }
      throw Error(c.id+': '+stage+' not achieved using the original tick budget')
    }
    async function reopen(phase,defeated){
      const raw=(await browserRaw(page,cdp,key)).renderer,at=assertBridgeCheckpoint(raw,c,defeated,phase)
      if(phase==='cleared'){
        const live=await page.evaluate(()=>{
          const g=lab.game,regions=g.materialState.regions,a=regions.find(r=>r.environment===g.environment),b=regions.find(r=>r!==a)
          const read=r=>({wet:r.environment.wet,tick:Math.round(r.climate.fieldTime*60)})
          return {source:read(a),destination:read(b),clock:Math.round(g.climate.fieldTime*60)}
        })
        for(const [chapter,row] of [[c.from,live.source],[c.to,live.destination]]){
          const marker=at.levels[chapter].props.materialWet
          assert.equal(marker.version,1);assert.equal(marker.chapter,chapter);assert.equal(marker.seed,at.seeds[chapter])
          assert.equal(marker.weatherSeed,at.seeds[0]);assert.equal(marker.wet,row.wet);assert.equal(marker.tick,row.tick);assert.equal(marker.tick,live.clock)
        }
      }
      const prior=await browserRaw(page,cdp,key);requireBridgeRaw(prior,raw,phase+' before reload')
      log(phase+'-commit',{sha256:digest(raw),connection:at.connection??null,kills:at.kills,assists:at.assists})
      pagehideRaw=null
      await page.reload({waitUntil:'domcontentloaded'})
      assert.equal(typeof pagehideRaw,'string','production pagehide receipt missing')
      requireStable(raw,pagehideRaw,c,defeated,phase)
      await beforeMenu(pagehideRaw,phase)
      const chapter=phase==='arrival'?c.to:c.from
      await openMenu(chapter)
      const actual=await page.evaluate(()=>{
        const g=lab.game,b=lab.view.campaignBridge
        return {chapter:g.i,seed:g.seed,kills:g.data.kills,assists:g.data.assists,deaths:g.data.deaths,
          checkpoint:structuredClone(b?.active?b.checkpoint:null),active:!!b?.active,
          hp:g.p.hp,mana:g.p.mana,energy:g.p.energy,equipped:g.p.equipped,grounded:g.p.grounded,
          x:g.p.x,z:g.p.z,alive:g.alive.map(m=>m.id),connection:structuredClone(g.data.connection??null)}
      })
      log(phase+'-reopened',actual)
      assert.equal(actual.chapter,chapter);assert.equal(actual.seed,at.seeds[chapter])
      for(const k of ['kills','assists','deaths'])assert.equal(actual[k],at[k])
      if(phase!=='arrival'){
        assert.equal(actual.active,true);assert.equal(actual.checkpoint.checkpoint,phase==='cleared'?'cleared':'entry')
        assert.deepEqual([...actual.checkpoint.defeated].sort((a,b)=>a-b),[...defeated].sort((a,b)=>a-b))
        assert.ok(defeated.every(id=>!actual.alive.includes(id)),'defeated encounter replayed')
        const expected=JSON.parse(pagehideRaw).connection.player
        for(const k of ['hp','mana','energy','equipped'])assert.equal(actual[k],expected[k],k)
        await bindDriver()
      }else{
        assert.equal(actual.active,false);assert.equal(actual.connection,null);assert.ok(actual.hp>0)
        const resumed=await page.evaluate(()=>{
          const g=lab.game,initial=g.time
          for(let i=0;i<12;i++)g.tick(1/60,{})
          return {initial,time:g.time,grounded:g.p.grounded,chapter:g.i}
        })
        assert.equal(resumed.chapter,chapter);assert.ok(resumed.time>resumed.initial);assert.equal(resumed.grounded,true)
        actual.nativeResume=resumed
      }
      receipts.push({phase,hash:digest(raw),pagehideHash:digest(pagehideRaw),actual})
      return at
    }
    await page.goto(url,{waitUntil:'domcontentloaded'});await beforeMenu(fixture,'initial')
    await openMenu(c.from);await page.keyboard.press('1');await bindDriver()
    const entryTicks=await drive('entry',false,2400)
    assert.equal(last.active,true);assert.equal(last.committed,false);assert(last.pos[1]<=-43&&last.pos[1]>-45)
    assert.equal(farewell,c.farewell?1:0)
    await reopen('entry',[])
    const partialTicks=await drive('partial',true,7200)
    const defeated=last.checkpoint.defeated
    assert.equal(defeated.length,1,'one real defeat must persist before cleared')
    assert.equal(last.committed,false);assert.equal(last.checkpoint.checkpoint,'entry');assert.ok(c.encounterIds.includes(defeated[0]))
    await reopen('partial',defeated)
    const finishTicks=await drive('encounters',true,7200)
    assert.equal(last.committed,false);assert.equal(last.checkpoint.checkpoint,'cleared')
    const cleared=await reopen('cleared',c.encounterIds)
    const arrivalTicks=await drive('arrival',false,4400)
    assert.equal(last.committed,true);assert.equal(last.chapter,c.to)
    const arrived=await reopen('arrival',[])
    assert.equal(arrived.kills+arrived.assists,cleared.kills+cleared.assists,'duplicate encounter credit')
    assert.deepEqual(errors,[])
    const proof={id:c.id,from:c.from,to:c.to,entryTicks,partialTicks,finishTicks,arrivalTicks,receipts,errors}
    if(out){await mkdir(out,{recursive:true});await writeFile(join(out,c.id+'.json'),JSON.stringify(proof,null,2))}
    return proof
  }catch(error){primary=error;throw error}
  finally{
    try{if(context)await context.close();await rm(profile,{recursive:true,force:true})}
    catch(cleanup){if(primary)throw new AggregateError([primary,cleanup],'Bridge proof and cleanup failed');throw cleanup}
  }
}

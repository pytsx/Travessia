import { launchNativeAudioBrowser, newNativeAudioPage } from '../../../tools/native-browser-audio.mjs'
import {checkSceneAtmosphere} from '../../../tools/check-scene-atmosphere.mjs'
// Actual original campaign, independent valid saved missions for every link.
// Run after `node tools/build.mjs --test divina-comedia`; BRIDGE_CASES=all
// (default), or 0,1,...,6 to select exact cases. No position/HP/victory mutation.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { bridgeCases, completedCampaignFixture, selectBridgeCases } from './campaign-link-fixtures.mjs'

const url=pathToFileURL(process.env.BRIDGE_TEST_HTML||'dist/test-index.html').href
const profile=process.env.BRIDGE_PROFILE==='1'
// Normal activation must exercise real lease ownership; historical fixtures may explicitly opt out.
const terrainProof=process.env.BRIDGE_PROCEDURAL!=='0'
const out=process.env.SNAP_DIR
const cases=selectBridgeCases(process.env.BRIDGE_CASES)
if(out)mkdirSync(out,{recursive:true})

// Existing Game.tick input contract - same movement/guard/attack and motion
// pipeline as normal keyboard/gamepad. Control the clock for deterministic
// physical traversal, not positions, damage, gates, or mission flags.
function driveBatch({stage,third,limit}){
  const g=lab.game,v=lab.view,p=g.p,proof=window.bridgeProof,b=proof.bridge,dt=1/60
  lab.settings.third=third
  let ticks=0,needsJump=false
  for(;ticks<limit; ticks++){
    if(g.mode!=='play'||lab.film||lab.rankQueued||b.committed)break
    b.update(true)
    if(g.mode!=='play'||lab.film||b.committed)break
    if(stage==='entry'&&b.active)break
    if(stage==='approachEntry'&&p.z<=b.link.entry+2.5)break
    // Native Purgatory ascent contains a short grade above the walking
    // capsule limit. Ask the normal keyboard handler for a jump only after
    // physical progress stalls; never rewrite actor height or coordinates.
    if(stage==='entry'&&!b.active){
      if(p.z<proof.sourceBest-.1){proof.sourceBest=p.z;proof.sourceStall=0}else proof.sourceStall++
      if(proof.sourceStall>60&&p.grounded&&proof.jumps<3){needsJump=true;break}
    }
    if(stage==='encounters'&&b.checkpoint?.checkpoint==='cleared')break
    if(stage==='partial'&&b.checkpoint?.defeated?.length>0)break
    if(stage==='approach'&&b.origin&&p.z<=b.link.arrival+2.5)break
    if(stage==='rebaseAhead'&&b.origin)break
    if(stage==='reverse'&&!b.origin)break
    const active=b.active, globalZ=p.z+b.origin
    for(const m of g.mobs)if(proof.ids.includes(m.id))proof.seen.add(m.id)
    const enemy=active?g.alive.filter(m=>proof.ids.includes(m.id)&&Math.hypot(m.x-p.x,m.z-p.z)<22)
      .sort((a,c)=>Math.hypot(a.x-p.x,a.z-p.z)-Math.hypot(c.x-p.x,c.z-p.z))[0]:null
    let target
    if(!active){
      // Original central river bridge and canonical walkable exit corridor.
      target={x:0,z:p.z>25?20:p.z>9?3:p.z>0?-5:p.z>-30?-35:b.link.entry-6}
    }else if(globalZ>b.route.stations[0].point.z){
      const a=b.route.stations[0].point;target={x:a.x,z:a.z-b.origin-1}
    }else if(globalZ<b.route.stations.at(-1).point.z){
      target={x:0,z:b.link.arrival-1}
    }else{
      const a=b.route.stationAt(b.progress+2).point;target={x:a.x,z:a.z-b.origin}
    }
    if(stage==='reverse'){const a=b.route.stationAt(Math.max(0,b.progress-2)).point;target={x:a.x,z:a.z-b.origin}}
    if(enemy)target=enemy
    const distance=Math.hypot(target.x-p.x,target.z-p.z)
    const wanted=Math.atan2(target.x-p.x,p.z-target.z)
    const delta=Math.atan2(Math.sin(wanted-p.yaw),Math.cos(wanted-p.yaw))
    const guard=!!enemy&&enemy.wind>0&&distance<4&&p.swing<=0
    const old={x:p.x,z:globalZ,origin:b.origin},camera=v.cam.position.clone();camera.z+=old.origin
    g.tick(dt,{look:Math.max(-1,Math.min(1,delta/(dt*2.15))),z:Math.abs(delta)<.65&&(!enemy||distance>1.9)?1:0,
      run:!enemy,primary:!!enemy&&distance<2.8&&Math.abs(delta)<.55&&!guard,secondary:guard})
    b.update(true)
    if(old.origin!==b.origin){
      const after=v.cam.position.clone();after.z+=b.origin
      proof.cameraOriginDelta=Math.max(proof.cameraOriginDelta,after.distanceTo(camera));proof.rebases++
      const started=performance.now();v.draw(dt,null);proof.rebaseDrawMs?.push(performance.now()-started)
    }
    proof.maxStep=Math.max(proof.maxStep,Math.hypot(p.x-old.x,p.z+b.origin-old.z))
    if(b.checkpoint?.checkpoint==='entry')proof.sawLockedEncounter=true
    if(b.committed&&b.checkpoint?.checkpoint!=='cleared')proof.premature=true
    if(ticks%100===0&&!lab.film&&!b.committed)v.draw(.1,null)
    proof.loading||=!document.querySelector('#loading').hidden
  }
  if(!lab.film)v.draw(.016,null)
  const gl=v.display.gl.getContext()
  return {ticks,needsJump,mode:g.mode,film:lab.film?{exit:lab.film.exit,lines:[...lab.film.lines]}:null,
    rankQueued:lab.rankQueued,progress:b.progress,routeLength:b.route.length,arrivalZ:b.link.arrival,entryZ:b.link.entry,origin:b.origin,pos:[p.x,p.z],hp:p.hp,
    active:b.active,committed:b.committed,chapter:g.i,checkpoint:b.checkpoint?structuredClone(b.checkpoint):null,
    seen:[...proof.seen],remaining:g.alive.map(m=>m.id),kills:g.data.kills+g.data.assists,
    sameActor:g.p===proof.actor,sameCamera:v.cam===proof.camera,sameGame:g===proof.game,
    sameBook:g.book===proof.book,sameProfile:g.book.profile===proof.profile,sameLoadout:g.loadout===proof.loadout,
    sameHero:v.cast.hero===proof.hero,maxStep:proof.maxStep,cameraOriginDelta:proof.cameraOriginDelta,
    rebases:proof.rebases,loading:proof.loading,premature:proof.premature,sawLockedEncounter:proof.sawLockedEncounter,
    glError:gl.getError(),contextLost:gl.isContextLost()}
}

async function run(c){
  // Software Chromium retains graphics resources between contexts; fully
  // close the previous browser before each new regional proof.
  const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,
    args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
  const page=await newNativeAudioPage(browser,{viewport:{width:860,height:520},offline:true})
  const errors=[],workerEvents=[],diagnosticStart=performance.now()
  const diagnosticPath=process.env.BRIDGE_DIAGNOSTIC_JSON
  const hostWorker=(type,w)=>{const event={type,url:w.url(),ms:performance.now()-diagnosticStart};workerEvents.push(event);console.log('BRIDGE WORKER EVENT',JSON.stringify(event))}
  page.on('worker',w=>{hostWorker('created',w);w.on('close',()=>hostWorker('closed',w))})
  page.on('console',m=>{if(m.text().startsWith('BRIDGE NEXT STAGING '))console.log(m.text())})
  async function diagnostic(status){
    const trace=await Promise.race([page.evaluate(status=>{
      const p=window.bridgeProof;if(!p?.sampleStaging)return null
      p.sampleStaging(status);return p.stagingTrace
    },status).catch(()=>null),new Promise(resolve=>setTimeout(()=>resolve(null),3000))])
    const row={id:c.id,status,trace,workerEvents:workerEvents.slice(),errors:errors.slice()}
    if(diagnosticPath)writeFileSync(diagnosticPath,JSON.stringify(row,null,2)+'\n')
    console.log('BRIDGE NEXT DIAGNOSTIC',JSON.stringify({status,tail:trace?.slice(-2),workers:workerEvents}))
  }
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,450))})
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('Unexpected network request')})
  page.setDefaultTimeout(process.env.BRIDGE_SAVE_PREFIX?420000:180000)
  const data=completedCampaignFixture(c.from)
  let last=null
  const prefix=process.env.BRIDGE_SAVE_PREFIX??''
  const saved=()=>page.evaluate(([name,prefix])=>JSON.parse(localStorage.getItem(prefix+'comedia.1.campanha.'+name.toLocaleLowerCase('pt-BR'))),[data.name,prefix])
  const snap=async stage=>{
    if(!out)return
    const png=await page.evaluate(()=>{lab.view.draw(.016,null);return document.querySelector('#world').toDataURL('image/png')})
    const bytes=Buffer.from(png.split(',')[1],'base64');assert.ok(bytes.length>10000,'native canvas readback')
    writeFileSync(join(out,c.id+'-'+stage+'.png'),bytes)
  }
  try{
    await page.addInitScript(([profile,prefix])=>{
      // Normal persisted profile and menu entry, no bridge checkpoint or test URL.
      localStorage.setItem(prefix+'comedia.names',JSON.stringify([profile.name]))
      localStorage.setItem(prefix+'comedia.1.campanha.'+profile.name.toLocaleLowerCase('pt-BR'),JSON.stringify(profile))
      localStorage.setItem('comedia.settings',JSON.stringify({quality:0,vol:0,music:0,voices:false,motion:false}))
      Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})
      const raf=window.requestAnimationFrame.bind(window)
      // Preserve pending callbacks so actual loop/async staging can resume on
      // arrival; never manually invoke application rendering from a fake clock.
      window.requestAnimationFrame=fn=>raf(function pending(t){if(window.bridgeFixtureFrozen)raf(pending);else fn(t)})
    },[data,prefix])
    console.log('Opening native campaign',c.id)
    await page.goto(url,{waitUntil:'domcontentloaded'})
    console.log('Document loaded',c.id)
    assert.equal(new URL(page.url()).search,'')
    await page.getByRole('button',{name:'Campanha',exact:true}).click()
    console.log('Campaign menu opened',c.id)
    await page.getByRole('button',{name:'Continuar · '+c.region,exact:true}).click()
    console.log('Saved campaign selected',c.id)
    await page.waitForFunction(id=>window.lab?.view?.campaignBridge?.link?.id===id&&document.querySelector('#loading').hidden,c.id,{polling:100})
    console.log('Native link ready',c.id)
    if(await page.locator('#skip').isVisible())await page.keyboard.press('Space')
    await page.waitForFunction(()=>lab.game.mode==='play'&&!lab.film&&!document.querySelector('#hud').hidden)
    await page.keyboard.press('1') // native slot selection; no direct equip/state mutation
    const initial=await page.evaluate(c=>{
      window.bridgeFixtureFrozen=true
      const g=lab.game,v=lab.view,b=v.campaignBridge
      // Capture live references before walking the genuine mission gate.
      const proof=window.bridgeProof={actor:g.p,camera:v.cam,game:g,book:g.book,profile:g.book.profile,loadout:g.loadout,hero:v.cast.hero,
        sourceFriends:g.friends.slice(1),guide:g.guide,bridge:b,ids:c.encounterIds,seen:new Set(),maxStep:0,cameraOriginDelta:0,
        rebases:0,rebaseDrawMs:[],loading:false,premature:false,sawLockedEncounter:false,sourceBest:g.p.z,sourceStall:0,jumps:0}
      const loading=document.querySelector('#loading')
      proof.observer=new MutationObserver(()=>{if(!loading.hidden)proof.loading=true});proof.observer.observe(loading,{attributes:true,attributeFilter:['hidden','class','style']})
      return {mission:g.mission.finished,chapter:g.i,from:b.link.from,to:b.link.to,id:b.link.id,
        encounterIds:b.link.encounter.map(e=>e.id),seed:g.seed,x:g.p.x,z:g.p.z,active:b.active,committed:b.committed,
        ranks:Object.fromEntries(g.order.map(id=>[id,g.book.rank(id)])),next:g.order[c.to],equipped:g.p.equipped,killCount:g.data.kills+g.data.assists}
    },c)
    assert.equal(initial.mission,true);assert.equal(initial.chapter,c.from)
    assert.deepEqual([initial.id,initial.from,initial.to],[c.id,c.from,c.to]);assert.deepEqual(initial.encounterIds,c.encounterIds)
    assert.equal(initial.seed,data.seeds[c.from]);assert.equal(initial.active,false);assert.equal(initial.committed,false)
    assert.equal(initial.equipped,'sword');assert.equal(initial.ranks[initial.next],0)
    if(terrainProof){
      const source=await page.evaluate(()=>{
        const v=lab.view,p=window.bridgeProof
        const inspect=()=>{
          let ground
          v.scene.traverse(o=>{if(o.isMesh&&o.geometry.attributes.position?.count===193**2&&o.geometry.attributes.color)ground=o})
          if(!ground)throw Error('Native chapter terrain absent')
          const mat=Array.isArray(ground.material)?ground.material[0]:ground.material
          const uniforms=v.display.gl.properties.get(mat).uniforms
          const maps=[mat.map,mat.normalMap,mat.roughnessMap,...['terrainTrailColor','terrainRockColor','terrainTrailNormal','terrainRockNormal','terrainTrailRoughness','terrainRockRoughness'].map(k=>uniforms?.[k]?.value)]
          if(mat.name!=='Procedural terrain · mineral layers'||maps.some(m=>!m?.isDataTexture)||new Set(maps).size!==9)throw Error('Native material or its nine maps missing')
          let signature=2166136261
          for(const map of maps)for(const byte of map.image.data)signature=Math.imul(signature^byte,16777619)>>>0
          return {mat,maps,signature}
        }
        p.inspectTerrain=inspect
        v.draw(.016,null)
        const {mat,maps,signature}=inspect(),disposed=Array(10).fill(0)
        p.terrainSource={mat,maps,signature,disposed}
        ;[mat,...maps].forEach((resource,i)=>resource.addEventListener('dispose',()=>disposed[i]++))
        return {maps:maps.length,disposed,glError:v.display.gl.getContext().getError()}
      })
      assert.deepEqual(source,{maps:9,disposed:Array(10).fill(0),glError:0})
    }
    assert(Math.abs(initial.x)<2&&initial.z>40,'actual central spawn, not exit teleport')
    const persisted=await saved();assert.equal(persisted.chapter,c.from);assert.equal(persisted.connection,undefined)
    await snap('01-source')
    let farewell=0
    async function drive(stage,third,budget){
      let used=0
      for(let batch=0;batch<Math.ceil(budget/600)+3&&used<budget;batch++){
        last=await page.evaluate(driveBatch,{stage,third,limit:Math.min(600,budget-used)})
        used+=last.ticks
        assert.equal(last.glError,0);assert.equal(last.contextLost,false)
        assert(last.sameActor&&last.sameCamera&&last.sameGame&&last.sameBook&&last.sameProfile&&last.sameLoadout&&last.sameHero,'live identity changed')
        assert(last.hp>0&&last.maxStep<.42&&!last.loading&&!last.premature,'invalid traversal state')
        assert(last.cameraOriginDelta<1e-5,'camera jumps when origin rebases')
        if(last.film){
          assert(c.farewell&&last.film.exit&&last.film.lines.includes('v10')&&farewell===0,'unexpected or repeated film')
          farewell++
          // Existing narrative film acknowledgement goes through keyboard.
          await page.keyboard.press('Space')
          await page.waitForFunction(()=>!lab.film&&lab.game.mode==='play',null,{polling:100})
          const progress=await saved();assert.equal(progress.chapter,c.from);assert.equal(progress.levels[c.from].farewell,true)
          continue
        }
        if(last.needsJump){
          await page.keyboard.press('Space')
          const jumped=await page.evaluate(()=>{const p=window.bridgeProof;p.sourceStall=0;p.jumps++;return lab.game.p.vy>0})
          assert.equal(jumped,true,'normal keyboard jump must reach actual player');continue
        }
        assert.equal(last.rankQueued,false,'unexpected rank modal (sword fixture)')
        assert.equal(last.mode,'play')
        if(stage==='entry'&&last.active||stage==='encounters'&&last.checkpoint?.checkpoint==='cleared'||stage==='arrival'&&last.committed||stage==='approach'&&last.origin&&last.pos[1]<=last.arrivalZ+2.5||stage==='approachEntry'&&last.pos[1]<=last.entryZ+2.5||stage==='rebaseAhead'&&last.origin||stage==='reverse'&&!last.origin)return used
        assert(last.ticks>0,'driver made no progress')
      }
      throw Error(`${c.id}: ${stage} not achieved within ${budget} native fixed steps`)
    }
    let entryTicks
    if(profile){
      entryTicks=await drive('approachEntry',false,2400)
      await page.evaluate(()=>{window.bridgeFixtureFrozen=false;window.entryFrames=[];let prior=null;const loop=t=>{if(prior!==null)window.entryFrames.push({ms:t-prior,active:lab.view.campaignBridge.active});prior=t;if(window.entryFrames.length<150&&!lab.view.campaignBridge.active)requestAnimationFrame(loop)};requestAnimationFrame(loop)})
      await page.keyboard.down('w');await page.waitForFunction(()=>lab.view.campaignBridge.active,null,{polling:50});await page.keyboard.up('w')
      await page.evaluate(()=>{window.bridgeFixtureFrozen=true})
      last=await page.evaluate(driveBatch,{stage:'entry',third:false,limit:0})
      console.log('ENTRY PROFILE',JSON.stringify(await page.evaluate(()=>({stages:window.bridgeProof.bridge.timing,frames:window.entryFrames}))))
    }else entryTicks=await drive('entry',false,2400)
    assert.equal(last.chapter,c.from);assert.equal(last.active,true);assert.equal(last.committed,false)
    assert.equal(last.checkpoint.id,c.id);assert.equal(last.checkpoint.checkpoint,'entry');assert.deepEqual(last.checkpoint.defeated,[])
    assert(last.pos[1]<=-43&&last.pos[1]>-45,'physical gate crossing, not E or teleport')
    const entrySave=await saved();assert.equal(entrySave.chapter,c.from);assert.equal(entrySave.connection.id,c.id)
    assert.deepEqual(entrySave.connection.seeds,[data.seeds[c.from],data.seeds[c.to]])
    assert.deepEqual(entrySave.connection.defeated,[])
    assert.equal(farewell,c.farewell?1:0)
    await snap('02-gate')
    const fightTicks=await drive('encounters',true,7200)
    assert.equal(last.chapter,c.from);assert.equal(last.committed,false)
    assert.equal(last.sawLockedEncounter,true);assert.deepEqual(last.seen.sort((a,b)=>a-b),c.encounterIds)
    assert.deepEqual(last.checkpoint.defeated.sort((a,b)=>a-b),c.encounterIds)
    assert(last.kills>=initial.killCount+c.encounterIds.length,'native kills or assists')
    const clearedSave=await saved();assert.equal(clearedSave.chapter,c.from);assert.equal(clearedSave.connection.checkpoint,'cleared')
    assert.deepEqual(clearedSave.connection.defeated.sort((a,b)=>a-b),c.encounterIds)
    // The existing cleared checkpoint was captured by the active native
    // bridge. Read its two receiver observations without ticking or saving
    // again, changing weather, or rewriting either visit.
    const bridgeWetness=await page.evaluate(()=>{
      const g=lab.game,regions=g.materialState.regions,source=regions.find(r=>r.environment===g.environment),destination=regions.find(r=>r!==source)
      const observe=r=>({wet:r.environment.wet,tick:Math.round(r.climate.fieldTime*60)})
      return {source:observe(source),destination:observe(destination),clock:Math.round(g.climate.fieldTime*60)}
    })
    const sourceWet=clearedSave.levels[c.from].props.materialWet,destinationWet=clearedSave.levels[c.to].props.materialWet
    for(const [marker,observed,chapter] of [[sourceWet,bridgeWetness.source,c.from],[destinationWet,bridgeWetness.destination,c.to]]){
      assert.equal(marker?.version,1,'active bridge must retain both material owners')
      assert.equal(marker.chapter,chapter);assert.equal(marker.seed,data.seeds[chapter])
      assert.equal(marker.weatherSeed,data.seeds[0])
      assert.equal(marker.wet,observed.wet);assert.equal(marker.tick,observed.tick)
      assert.equal(marker.tick,bridgeWetness.clock)
    }
    await snap('03-cleared')
    const optics=await checkSceneAtmosphere(page,'#world',c.id+'-bridge',{out,frozen:true,minimum:.7})
    assert.ok(optics.far<30,'bridge envelope preserves severe local obscuration')
    assert.equal(optics.worldOffset[2],last.origin,'optical noise uses the same absolute source/target world origin')
    async function proveCoResident(){
      const state=await page.evaluate(()=>{
        const p=window.bridgeProof
        lab.view.draw(.016,null)
        const {mat,maps,signature}=p.inspectTerrain(),old=p.terrainSource
        return {destinationMaps:maps.length,separate:mat!==old.mat&&maps.every(m=>!old.maps.includes(m)),
          distinct:signature!==old.signature,sourceDisposed:old.disposed,glError:lab.view.display.gl.getContext().getError()}
      })
      assert.deepEqual(state,{destinationMaps:9,separate:true,distinct:true,sourceDisposed:Array(10).fill(0),glError:0},'co-resident native destination must differ while source material lease stays intact')
      console.log('REGIONAL TERRAIN CO-RESIDENCE',c.id,state)
    }
    // Selva's source scene is actually evicted while away. Reverse through
    // the same physical bridge and render the old scene again before final
    // arrival; no teleport, no state replacement, no phantom second win.
    if(c.from===0&&!profile&&await page.evaluate(()=>!!lab.view.campaignBridge.lifecycle)){
      await drive('rebaseAhead',true,1800)
      if(terrainProof)await proveCoResident()
      await page.evaluate(()=>{window.bridgeFixtureFrozen=false})
      await page.waitForFunction(()=>window.bridgeProof.bridge.sourceEvicted>0,null,{polling:100})
      await page.evaluate(()=>{window.bridgeFixtureFrozen=true})
      await drive('reverse',true,1800)
      assert.equal(last.origin,0);assert(last.rebases>=2);assert.equal(last.committed,false)
      assert.equal(await page.evaluate(()=>window.bridgeProof.bridge.returnable),true)
      if(terrainProof)assert.deepEqual(await page.evaluate(()=>{
        const p=window.bridgeProof,{mat,maps}=p.inspectTerrain()
        return {same:mat===p.terrainSource.mat&&maps.every((m,i)=>m===p.terrainSource.maps[i]),disposed:p.terrainSource.disposed}
      }),{same:true,disposed:Array(10).fill(0)},'reverse keeps source material/maps leased')
    }else if(terrainProof&&!profile){
      await drive('rebaseAhead',true,1800)
      await proveCoResident()
    }
    let arrivalTicks
    if(profile){
      arrivalTicks=await drive('approach',false,4400)
      await page.evaluate(()=>{window.bridgeFixtureFrozen=false;window.bridgeFrames=[];let previous=null;const loop=t=>{if(previous!==null)window.bridgeFrames.push({ms:t-previous,chapter:lab.game.i});previous=t;if(window.bridgeFrames.length<150)requestAnimationFrame(loop)};requestAnimationFrame(loop)})
      await page.keyboard.down('w');await page.waitForFunction(to=>lab.game.i===to,c.to,{polling:50});await page.keyboard.up('w');await page.waitForTimeout(1000)
      last=await page.evaluate(driveBatch,{stage:'arrival',third:false,limit:0})
      console.log('BRIDGE PROFILE',JSON.stringify(await page.evaluate(()=>({stages:window.bridgeProof.bridge.timing,firstRebaseDrawMs:window.bridgeProof.rebaseDrawMs,queue:window.bridgeProof.bridge.lifecycle?.metrics,sourceEvicted:window.bridgeProof.bridge.sourceEvicted,upcoming:!!window.bridgeProof.bridge.upcoming,frames:window.bridgeFrames,stats:lab.view.display.profile?.snapshot()}))))
    }else arrivalTicks=await drive('arrival',false,4400)
    assert.equal(last.chapter,c.to);assert.equal(last.committed,true);assert(last.rebases>=1)
    assert(last.kills>=initial.killCount+c.encounterIds.length)
    const arrived=await page.evaluate(c=>{
      const g=lab.game,v=lab.view,p=window.bridgeProof,b=p.bridge
      return {name:g.region.name,chapter:g.i,seed:g.seed,guide:g.guide.face,
        oldNPCs:g.friends.filter(x=>p.sourceFriends.includes(x)).length,
        oldGuideSlot:v.cast.slots.some(s=>s.actor===p.guide),sameGuide:g.guide===p.guide,
        friendSlotsMatch:v.cast.friends.length===g.friends.length&&v.cast.friends.every((s,i)=>s.actor===g.friends[i]),
        sameActor:g.p===p.actor,sameCamera:v.cam===p.camera,sameBook:g.book===p.book,
        ranks:Object.fromEntries(g.order.map(id=>[id,g.book.rank(id)])),loading:p.loading,
        arrived:b.events.filter(e=>e[0]==='arrival').length,next:v.campaignBridge?.link?.id??null,
        pos:[g.p.x,g.p.z],missionFinished:g.mission.finished,alive:g.alive.map(x=>x.id)}
    },c)
    assert.deepEqual([arrived.chapter,arrived.name,arrived.seed,arrived.guide],[c.to,c.destination,data.seeds[c.to],c.guide])
    assert.equal(arrived.oldNPCs,0,'source residents must not become destination allies')
    assert.equal(arrived.oldGuideSlot,arrived.sameGuide,'stale source guide must leave native cast')
    assert.equal(arrived.friendSlotsMatch,true,'destination friend-slot ownership must match actual actors')
    assert(arrived.sameActor&&arrived.sameCamera&&arrived.sameBook&&!arrived.loading)
    assert.equal(arrived.arrived,1);assert.equal(arrived.missionFinished,false)
    assert(Math.abs(arrived.pos[0])<3&&arrived.pos[1]>40&&arrived.pos[1]<44,'actual destination entry')
    assert.equal(arrived.ranks[initial.next],1,'next gift unlocked exactly after arrival')
    for(const [id,rank] of Object.entries(initial.ranks))if(rank)assert.equal(arrived.ranks[id],rank,'existing gift ranks preserved')
    assert(!arrived.alive.some(id=>c.encounterIds.includes(id)),'old encounter must not respawn')
    const finalSave=await saved();assert.equal(finalSave.chapter,c.to);assert.equal(finalSave.connection,undefined)
    assert.equal(finalSave.levels[c.from].dead.includes(data.levels[c.from].dead[0]),true)
    for(const [i,choice] of Object.entries(data.choices))assert.equal(finalSave.choices[i],choice)
    // Arrival presentation is genuine; unfreeze the retained loop so the
    // next link's native staging can finish. No further movement is issued.
    await page.evaluate(()=>{
      const p=window.bridgeProof
      p.stagingTrace=[]
      p.sampleStaging=phase=>{
        const old=p.bridge,v=lab.view,g=lab.game,current=v.campaignBridge
        const q=old.lifecycle,worker=v.pbrWorkerFactory?.stats??null
        const row={phase,wall:performance.now(),gameTime:g.time,viewAge:v.age,
          chapter:g.i,mode:g.mode,film:!!lab.film,rankQueued:!!lab.rankQueued,
          hidden:document.hidden,frozen:!!window.bridgeFixtureFrozen,
          sameOld:current===old,currentLink:current?.link?.id??null,currentActive:current?.active??null,
          currentCommitted:current?.committed??null,oldPending:q?.pending??null,
          oldMetrics:q?.metrics??null,oldUpcoming:!!old.upcoming,oldEvicted:old.sourceEvicted,
          oldTimingLength:old.timing.length,oldTimingTail:old.timing.slice(-5),
          oldHeightfield:old.heightfieldPreparation,worker,
          renderMemory:{...v.display.gl.info.memory}}
        p.stagingTrace.push(row)
        console.info('BRIDGE NEXT STAGING '+JSON.stringify(row))
      }
      // Same frozen frame, prior to releasing the original application's
      // retained RAF callbacks. Only diagnostic data is captured.
      p.sampleStaging('before-unfreeze')
      window.bridgeFixtureFrozen=false
    })
    if(c.to<7){
      const next=bridgeCases[c.to]
      await page.waitForFunction(id=>{
        const current=lab.view.campaignBridge,p=window.bridgeProof
        const done=current?.link?.id===id&&!current.active
        const prior=p.stagingTrace.at(-1)
        if(done||performance.now()-prior.wall>=5000)p.sampleStaging(done?'next-link-ready':'waiting')
        return done
      },next.id,{polling:100}) // release suite keeps its 180 s limit
    }
    if(await page.evaluate(()=>!!window.bridgeProof.bridge.lifecycle))await page.waitForFunction(()=>window.bridgeProof.bridge.lifecycle.pending.length===0,null,{polling:100})
    if(profile)console.log('STAGING PROFILE',JSON.stringify(await page.evaluate(()=>({old:window.bridgeProof.bridge.lifecycle?.metrics,next:lab.view.campaignBridge?.timing,renderMemory:lab.view.display.gl.info.memory,evicted:window.bridgeProof.bridge.sourceEvicted,upcoming:!!window.bridgeProof.bridge.upcoming}))))
    const after=await page.evaluate(()=>{window.bridgeFixtureFrozen=true;const p=window.bridgeProof,g=lab.game,v=lab.view
      return {loading:p.loading||!document.querySelector('#loading').hidden,actor:g.p===p.actor,camera:v.cam===p.camera,book:g.book===p.book,chapter:g.i}})
    assert(after.actor&&after.camera&&after.book&&!after.loading);assert.equal(after.chapter,c.to)
    await snap('04-destination')
    let terrain
    if(terrainProof){
      terrain=await page.evaluate(()=>{
        const p=window.bridgeProof
        lab.view.draw(.016,null)
        const {mat,maps,signature}=p.inspectTerrain(),old=p.terrainSource
        return {destinationMaps:maps.length,separate:mat!==old.mat&&maps.every(m=>!old.maps.includes(m)),distinct:signature!==old.signature,sourceDisposed:old.disposed,glError:lab.view.display.gl.getContext().getError()}
      })
      assert.deepEqual(terrain,{destinationMaps:9,separate:true,distinct:true,sourceDisposed:Array(10).fill(1),glError:0},'committed destination owns independent maps; source lease releases each resource exactly once')
      console.log('REGIONAL TERRAIN LEASE',c.id,terrain)
    }
    const arrivedOptics=await checkSceneAtmosphere(page,'#world',c.id+'-arrival',{out,frozen:true})
    assert.equal(arrivedOptics.worldOffset[2],last.origin,'optical origin persists into destination fade')
    assert.deepEqual(errors,[])
    const proof={id:c.id,from:c.from,to:c.to,seed:initial.seed,destinationSeed:arrived.seed,entryTicks,fightTicks,arrivalTicks,
      encounters:last.checkpoint.defeated,ranksPreserved:true,guide:arrived.guide,departureFilm:farewell,
      maxStep:last.maxStep,cameraOriginDelta:last.cameraOriginDelta,rebases:last.rebases,jumps:await page.evaluate(()=>window.bridgeProof.jumps),health:last.hp,loading:false,arrivals:1,...(terrain?{terrain}:{})}
    if(out)writeFileSync(join(out,c.id+'.json'),JSON.stringify(proof,null,2))
    console.log('Native campaign link:',proof)
    await diagnostic('passed')
    return proof
  }catch(error){
    await diagnostic('failed')
    const startup=await Promise.race([page.evaluate(()=>({chapter:window.lab?.game?.i,mode:window.lab?.game?.mode,
      view:!!window.lab?.view,link:window.lab?.view?.campaignBridge?.link?.id,loading:!document.querySelector('#loading')?.hidden,
      film:window.lab?.film?.lines,panel:document.querySelector('#panel')?.textContent.slice(0,200)})).catch(()=>null),
      new Promise(resolve=>setTimeout(()=>resolve({unavailable:true}),5000))])
    console.error('Link failure',c.id,last,startup,errors.slice(0,8));throw error
  }
  finally{await browser.close()}
}
const proofs=[]
if(process.env.BRIDGE_REOPEN==='1'){
  const {runBridgeReopen}=await import('./campaign-bridge-reopen-proof.mjs')
  for(const c of cases)proofs.push(await runBridgeReopen(c,{url,driveBatch}))
}else for(const c of cases)proofs.push(await run(c))
assert.deepEqual(proofs.map(p=>p.id),cases.map(c=>c.id))
console.log('Actual campaign crossings:',proofs.length,'/',cases.length)

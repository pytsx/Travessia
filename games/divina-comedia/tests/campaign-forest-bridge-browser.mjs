import { launchNativeAudioBrowser, newNativeAudioPage } from '../../../tools/native-browser-audio.mjs'
// Actual persisted bridge entry -> real enemy death -> native retry UI ->
// combat victory -> persisted cleared checkpoint -> browser reload -> arrival.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {bridgeCases,completedCampaignFixture} from './campaign-link-fixtures.mjs'
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const page=await newNativeAudioPage(browser,{viewport:{width:1024,height:640},offline:true})
const errors=[]
page.on('pageerror',e=>errors.push(e.message))
page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,500))})
page.setDefaultTimeout(180000)
const out=process.env.SNAP_DIR
if(out)mkdirSync(out,{recursive:true})
const url=pathToFileURL('dist/test-index.html').href
const NAME='Prova Ponte Checkpoint'
const from=Number(process.env.BRIDGE_CASE??0),link=bridgeCases[from]
assert.ok(Number.isInteger(from)&&link,'BRIDGE_CASE must be an index 0..6')
const seed=[234890+from,234891+from]
// Explicit persisted entry checkpoint of a real completed source mission.
// Low health exercises actual death; no bridge encounter is pre-defeated.
const initial={...completedCampaignFixture(from),name:NAME,difficulty:1,
  connection:{id:link.id,version:1,seeds:seed,checkpoint:'entry',defeated:[],player:{hp:1,mana:37,energy:41,yaw:0,pitch:-.04,equipped:'ice',cooldowns:[['ice',2]]}}}
if(link.farewell)initial.levels[from].farewell=true
const readSave=()=>page.evaluate(name=>Object.keys(localStorage).map(k=>{try{return JSON.parse(localStorage.getItem(k))}catch{return null}}).find(d=>d?.name===name&&d.free===false),NAME)
const snap=async name=>{if(out){const image=await page.evaluate(()=>{lab.view.draw(0,null);return document.querySelector('#world').toDataURL('image/png')});const bytes=Buffer.from(image.split(',')[1],'base64');assert.ok(bytes.length>10000);writeFileSync(join(out,name+'.png'),bytes)}}
async function boot(data){
  await page.goto(url)
  await page.waitForFunction(()=>window.lab)
  await page.evaluate(data=>{lab.settings.quality=0;document.querySelector('#world').requestPointerLock=undefined;void lab.begin(data)},data)
  await page.waitForFunction(()=>lab.view?.campaignBridge?.active&&document.querySelector('#loading').hidden)
  return page.evaluate(()=>{window.bridgeFixtureFrozen=true;const g=lab.game,b=lab.view.campaignBridge;return {hp:g.p.hp,mana:g.p.mana,energy:g.p.energy,remaining:g.book.remaining('ice',g.time),time:g.time,checkpoint:b.checkpoint,deaths:g.data.deaths,progress:b.progress}})
}
async function drive({die=false,arrival=false}={}){
  return page.evaluate(async({die,arrival})=>{
    const g=lab.game,v=lab.view,b=v.campaignBridge,p=g.p,dt=1/60
    if(!die)g.equip('sword')
    let n=0
    for(;n<10000&&g.mode==='play'&&!b.committed;n++){
      b.update();if(n%12===0)await Promise.resolve()
      if(!die&&!arrival&&b.checkpoint.checkpoint==='cleared')break
      const globalZ=p.z+b.origin
      const enemy=g.alive.filter(m=>Math.hypot(m.x-p.x,m.z-p.z)<22).sort((a,c)=>Math.hypot(a.x-p.x,a.z-p.z)-Math.hypot(c.x-p.x,c.z-p.z))[0]
      const station=b.route.stationAt(b.progress+2).point
      const target=enemy??(globalZ>-72?{x:0,z:-72-b.origin}:globalZ<b.route.stations.at(-1).point.z?{x:0,z:43}:{x:station.x,z:station.z-b.origin})
      const d=Math.hypot(target.x-p.x,target.z-p.z),yaw=Math.atan2(target.x-p.x,p.z-target.z)
      const delta=Math.atan2(Math.sin(yaw-p.yaw),Math.cos(yaw-p.yaw))
      const guard=!die&&enemy&&enemy.wind>0&&d<4&&p.swing<=0
      g.tick(dt,{look:Math.max(-1,Math.min(1,delta/(dt*2.15))),z:Math.abs(delta)<.65&&(!enemy||d>1.9)?1:0,run:!enemy,primary:!die&&!!enemy&&d<2.8&&Math.abs(delta)<.55&&!guard,secondary:!!guard})
      b.update()
    }
    v.draw(0,null)
    return {ticks:n,mode:g.mode,hp:p.hp,deaths:g.data.deaths,kills:g.data.kills,assists:g.data.assists,chapter:g.i,committed:b.committed,checkpoint:b.checkpoint,progress:b.progress,alive:g.alive.map(m=>m.id)}
  },{die,arrival})
}
try{
  await page.addInitScript(()=>{const raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(t=>{if(!window.bridgeFixtureFrozen)fn(t)})})
  // Ordinary death before entering the bridge preserves the resident scene
  // and prewarmed cast, while recreating visit state and the gate exactly once.
  if(from===0){
  const ordinary={...initial,levels:{0:{taken:[0],dead:[],heard:false}}};delete ordinary.connection
  await page.goto(url);await page.waitForFunction(()=>window.lab)
  await page.evaluate(data=>{lab.settings.quality=0;document.querySelector('#world').requestPointerLock=undefined;void lab.begin(data)},ordinary)
  await page.waitForFunction(()=>lab.film&&document.querySelector('#loading').hidden)
  await page.keyboard.press('Space')
  await page.waitForFunction(()=>lab.game.mode==='play')
  const resident=await page.evaluate(()=>{const {view:v,game:g}=lab;const r={scene:v.scene.uuid,slots:v.cast.slots.length};if(!g.forestVisit||g.forestVisit.reaction!==g.vegetationResponse)throw Error('Missing normal forest owner');window.retryForest=g.forestVisit;g.hurt(g.p,5000,true);return r})
  await page.getByRole('button',{name:'Retomar o capítulo',exact:true}).click()
  await page.waitForFunction(()=>lab.film&&document.querySelector('#loading').hidden)
  const reused=await page.evaluate(()=>{const {view:v,game:g}=lab;return {scene:v.scene.uuid,slots:v.cast.slots.length,gate:v.scene.children.filter(o=>o.name==='Portão da Selva').length,completed:g.mission.completed}})
  assert.deepEqual(reused,{...resident,gate:1,completed:1});console.log('ordinary Selva retry reused scene and cast',reused)
  const retryOwner=await page.evaluate(()=>({oldRetired:retryForest.retired,oldDisposed:retryForest.reaction.state.disposed,oldBorrows:retryForest.borrows,newOwner:lab.game.forestVisit!==retryForest,newBorrows:lab.game.forestVisit?.borrows,newReaction:lab.game.forestVisit?.reaction===lab.game.vegetationResponse}))
  assert.deepEqual(retryOwner,{oldRetired:true,oldDisposed:true,oldBorrows:0,newOwner:true,newBorrows:1,newReaction:true});console.log('Native resident retry forest owner PASS',retryOwner)

  }
  const loaded=await boot(initial);console.log('entry restored',loaded)
  assert.equal(loaded.checkpoint.player.mana,37);assert.equal(loaded.checkpoint.player.energy,41);assert.equal(loaded.checkpoint.player.equipped,'ice')
  const dead=await drive({die:true});console.log('native death',dead)
  assert.equal(dead.mode,'dead');assert.equal(dead.hp,0);assert.equal(dead.deaths,1)
  const deathSave=await readSave();assert.equal(deathSave.connection.player.hp,0);assert.equal(deathSave.chapter,from)
  // Native death modal and standard chapter retry, not external player reset.
  await page.evaluate(()=>{window.bridgeFixtureFrozen=false})
  await page.getByRole('button',{name:'Retomar o capítulo',exact:true}).click()
  await page.waitForFunction(()=>lab.view?.campaignBridge?.active&&document.querySelector('#loading').hidden&&lab.game.mode==='play')
  const retry=await page.evaluate(()=>{window.bridgeFixtureFrozen=true;const g=lab.game,b=lab.view.campaignBridge;return {hp:g.p.hp,max:g.p.max,chapter:g.i,deaths:g.data.deaths,checkpoint:b.checkpoint}})
  console.log('native retry',retry);assert.equal(retry.hp,retry.max);assert.equal(retry.deaths,1);assert.equal(retry.chapter,from)
  const cleared=await drive();console.log('actual encounter clear',cleared)
  assert.equal(cleared.checkpoint.checkpoint,'cleared');assert.deepEqual([...cleared.checkpoint.defeated].sort(),link.encounterIds);assert.equal(cleared.chapter,from)
  const saved=await readSave();assert.equal(saved.connection.checkpoint,'cleared')
  // Actual page navigation/reload and rehydrate the exact persisted profile.
  const reloaded=await boot(saved);console.log('cleared reload',reloaded)
  const sourceOwner=await page.evaluate(()=>{const g=lab.game,b=lab.view.campaignBridge,v=g.forestVisit;if(!v||v.retired||v.reaction!==g.vegetationResponse||!b.active)throw Error('Missing retained forest owner at actual bridge reload');window.bridgeForest={visit:v,bridge:b};return {tick:v.reaction.state.tick,borrows:v.borrows,disposed:v.reaction.state.disposed}})
  assert.equal(sourceOwner.disposed,false);assert.equal(sourceOwner.borrows,1)

  assert.equal(reloaded.deaths,1);assert.deepEqual([...reloaded.checkpoint.defeated].sort(),link.encounterIds);assert.equal(reloaded.checkpoint.checkpoint,'cleared')
  const arrive=await drive({arrival:true});console.log('arrival after reload',arrive)
  assert.equal(arrive.chapter,link.to);assert.equal(arrive.committed,true);assert.equal(arrive.kills+arrive.assists,cleared.kills+cleared.assists,'encounters not replayed or counted twice')
  const retiredOwner=await page.evaluate(()=>{const v=bridgeForest.visit,g=lab.game,b=bridgeForest.bridge;let work=0;for(;!v.reaction.state.disposed&&work<2000;work++)b.work();return {retired:v.retired,disposed:v.reaction.state.disposed,borrows:v.borrows,newOwner:g.forestVisit,chapter:g.i,work}})
  assert.equal(retiredOwner.retired,true);assert.equal(retiredOwner.disposed,true);assert.equal(retiredOwner.borrows,0);assert.equal(retiredOwner.newOwner,null);assert.equal(retiredOwner.chapter,1);console.log('Native bridge source forest retirement PASS',retiredOwner)

  const after=await readSave();assert.equal(after.chapter,link.to);assert.ok(!after.connection);assert.equal(after.deaths,1)
  await snap('07-reload-real-arrival')
  await page.evaluate(()=>{const g=lab.game,v=lab.view;for(let i=0;i<360;i++){g.tick(1/60,{});v.age+=1/60}v.draw(0,null)})
  await snap('08-destination-native-fog')
  assert.deepEqual(errors,[])
}finally{await browser.close()}

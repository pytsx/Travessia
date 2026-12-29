// Real normal campaign and active bridge. Test hooks only freeze the ordinary
// simulation, position the player beside an existing crate, and witness state.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {fresh,key} from '../src/memoria.js'
import {completedCampaignFixture,bridgeCases} from './campaign-link-fixtures.mjs'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
const out=resolve(process.env.SNAP_DIR||'dist/commit7-proof/native');mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const page=await newNativeAudioPage(browser,{viewport:{width:840,height:520},offline:true})
const errors=[],network=[]
page.on('pageerror',e=>{errors.push(e.message);console.error('PAGE ERROR',e.message)});page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text().slice(0,500))});page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
page.setDefaultTimeout(180000)
const url=pathToFileURL(resolve('dist/test-index.html')).href
const snap=async name=>{const uri=await page.evaluate(()=>{lab.view.draw(0,null);return document.querySelector('#world').toDataURL('image/png')});const bytes=Buffer.from(uri.split(',')[1],'base64');assert.ok(bytes.length>10000);writeFileSync(join(out,name+'.png'),bytes)}
const normal={...fresh('Material local'),origin:'fire',difficulty:.57,seeds:{0:41,1:42}}
try{
 await page.addInitScript(({data,k})=>{
  if(!localStorage.getItem(k)){localStorage.setItem(k,JSON.stringify(data));localStorage.setItem('comedia.names',JSON.stringify([data.name]));localStorage.setItem('comedia.settings',JSON.stringify({quality:0}))}
  document.addEventListener('DOMContentLoaded',()=>{document.querySelector('#world').requestPointerLock=undefined})
  const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(t=>{if(!window.materialFixtureFrozen)fn(t)})
 },{data:normal,k:key(normal.name,false)})
 let before,hit
 if(!process.argv.includes('--bridge-only')){
 await page.goto(url);assert.equal(new URL(page.url()).search,'')
 await page.getByRole('button',{name:'Campanha',exact:true}).click()
 await page.evaluate(()=>lab.settings.quality=0)
 await page.getByRole('button',{name:'Continuar · Selva Escura',exact:true}).click()
 await page.waitForFunction(()=>document.querySelector('#loading').hidden)
 await page.keyboard.press('Space');await page.waitForFunction(()=>lab.game?.mode==='play')
 before=await page.evaluate(()=>{
  window.materialFixtureFrozen=true
  const g=lab.game,gift='fire',o=g.crate
  g.climate.set('clear');for(let i=0;i<180;i++)g.tick(1/60)
  Object.assign(g.p,{x:o.x,z:o.z+1.6,y:0,support:0,vx:0,vz:0,vy:0,yaw:0,pitch:-.25,cast:0,mana:100});g.equip(gift)
  return {strength:o.strength,heat:o.heat,spells:g.data.spells,coord:g.materialRegion.receiverId,weather:g.materialRegion.weatherAt(o)}
 })
 assert.ok(before.strength>0);assert.equal(before.heat,0);await snap('01-caixa-fria')
 hit=await page.evaluate(()=>{
  const g=lab.game,o=g.crate
  g.action('primary');for(let i=0;i<20;i++)g.tick(1/60)
  const thermal=g.materialState.thermal.sample(g.materialRegion.receiverId)
  return {receipts:g.materialState.receipts,spells:g.data.spells,mana:g.p.mana,heat:o.heat,strength:o.strength,temperatureRiseK:thermal.temperatureRiseK}
 })
 assert.equal(hit.receipts.length,1);assert.equal(hit.receipts[0].status,'committed');assert.equal(hit.receipts[0].inputJ,600);assert.equal(hit.spells,before.spells+1);assert.ok(hit.mana<100&&hit.heat>0)
 await snap('02-brasa-caixa')
 for(let i=0;i<12;i++){
  await page.evaluate(()=>{for(let i=0;i<5;i++)lab.game.tick(1/60)})
  await snap('motion-'+String(i).padStart(2,'0'))
 }
 }
 // Real checkpoint already supports a completed source mission. Use its
 // existing persisted bridge-entry path, not a duplicate synthetic bridge.
 const link=bridgeCases[0],fixture={...completedCampaignFixture(0),name:'Prova material ponte',connection:{id:link.id,version:1,seeds:[234890,234891],checkpoint:'entry',defeated:[],player:{hp:100,mana:100,energy:100,yaw:0,pitch:-.04,equipped:'ice',cooldowns:[]}}}
 async function boot(data){
  await page.goto(url);await page.waitForFunction(()=>window.lab)
  await page.evaluate(data=>{lab.settings.quality=0;void lab.begin(data)},data)
  await page.waitForFunction(()=>lab.view?.campaignBridge?.active&&document.querySelector('#loading').hidden)
  await page.evaluate(()=>window.materialFixtureFrozen=true)
 }
 await boot(fixture)
 const bridge=await page.evaluate(()=>{
  const g=lab.game,b=lab.view.campaignBridge,dest=g.materialState.regions[1]
  if(!dest?.crate?.strength)throw Error('Authored destination crate required')
  g.climate.set('clear')
  for(let i=0;i<180;i++){g.tick(1/60);b.update()}
  // Establish a partial burn through the existing accepted environmental
  // action only. The normal corridor cast above independently proves paid heat.
  if(!dest.environment.react({type:'ignite',object:dest.crate}))throw Error('Destination crate ignition not admitted')
  for(let i=0;i<24;i++){g.tick(1/60);b.update()}
  g.save()
  return {saved:structuredClone(g.data),prop:dest.environment.snapshot().objects[0],regionCount:g.materialState.regions.length,fieldTick:g.materialState.thermal.tick}
 })
 assert.ok(bridge.prop.strength>0&&bridge.prop.strength<2);assert.ok(bridge.prop.heat>0)
 assert.equal(bridge.regionCount,2);assert.deepEqual(bridge.saved.levels[1].props.objects[0],bridge.prop)
 assert.ok(bridge.saved.regionalMaterialState.moisture.active.length>0)
 console.log('Active bridge first save',bridge.prop,bridge.fieldTick)
 assert.deepEqual(bridge.saved.levels[1].taken,[]);assert.deepEqual(bridge.saved.levels[1].dead,[])
 await snap('03-ponte-atual')
 await boot(bridge.saved)
 const restored=await page.evaluate(()=>{const g=lab.game,dest=g.materialState.regions[1];return {prop:dest.environment.snapshot().objects[0],saved:g.data.levels[1].props.objects[0],regionCount:g.materialState.regions.length,fieldTick:g.materialState.thermal.tick}})
 assert.equal(restored.regionCount,2);assert.deepEqual(restored.saved,bridge.prop)
 assert.ok(restored.prop.strength<=bridge.prop.strength+1e-8&&restored.prop.strength>0&&restored.prop.heat>0)
 assert.ok(restored.fieldTick>=bridge.fieldTick)
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 writeFileSync(join(out,'receipt.json'),JSON.stringify({before,hit,bridge:{...bridge,saved:undefined},restored,errors,network},null,2))
 console.log('Native campaign thermal and active bridge save/reopen passed',JSON.stringify({hit,bridge:{...bridge,saved:undefined},restored}))
}finally{await browser.close()}

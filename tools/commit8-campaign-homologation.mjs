// Matched native production journey; no feature switches or debug mutations.
// Frame intervals measured by an independent rAF observer, and default F9
// diagnostics exported at the end. Software SwiftShader is not a hardware FPS claim.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {Game} from '../games/divina-comedia/src/jogo.js'
import {worldClimate} from '@travessia/engine'
import {gameSpec} from '../games/divina-comedia/game.js'
import {fresh,key} from '../games/divina-comedia/src/memoria.js'
import {launchNativeAudioBrowser,newNativeAudioPage} from './native-browser-audio.mjs'
const out=resolve(process.env.SNAP_DIR||'dist/commit8-campaign-proof'),file=resolve(process.env.HOMOLOGATION_HTML||'dist/index.html'),n=Number(process.env.HOMOLOGATION_FRAMES??0)
mkdirSync(out,{recursive:true})
const data={...fresh('Homologação integrada'),origin:'fire',difficulty:.57,seeds:{0:41,1:42}}
const fixture=new Game(data);fixture.mode='play';fixture.time=52;fixture.climate.update(52,fixture.p.x,fixture.p.z,52);fixture.save();fixture.disposeMotion()
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const page=await newNativeAudioPage(browser,{viewport:{width:780,height:500},offline:true,acceptDownloads:true})
page.setDefaultTimeout(180000)
const errors=[],requests=[],phases=[],route=[]
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop|VALIDATE_STATUS false/i.test(m.text()))errors.push(m.text())});page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
function quantiles(values){const sorted=[...values].sort((a,b)=>a-b),q=p=>sorted[Math.ceil(p*sorted.length)-1]??null;return {n:sorted.length,p50:q(.5),p95:q(.95),p99:q(.99),max:q(1)}}
try{
 await page.addInitScript(({data,k})=>{
   if(!localStorage.getItem(k)){localStorage.setItem(k,JSON.stringify(data));localStorage.setItem('comedia.names',JSON.stringify([data.name]));localStorage.setItem('comedia.settings',JSON.stringify({quality:0,vol:0,music:0,voices:false,third:false,postprocessing:true}))}
   Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})
   const p=window.homologationObserver={samples:[],enabled:false,prior:null,inputs:0}
   const tick=t=>{if(p.enabled){if(p.prior!==null&&p.samples.length<2048)p.samples.push(t-p.prior);p.prior=t}else p.prior=null;requestAnimationFrame(tick)};requestAnimationFrame(tick)
   for(const type of ['keydown','keyup','pointerdown','pointerup'])document.addEventListener(type,e=>{if(e.isTrusted)p.inputs++},true)
 },{data,k:key(data.name,false)})
 await page.goto(pathToFileURL(file).href);assert.equal(new URL(page.url()).search,'');assert.equal(await page.evaluate(()=>typeof window.lab),'undefined')
 const boot=async()=>{
  await page.getByRole('button',{name:'Campanha',exact:true}).click()
  await page.getByRole('button',{name:'Continuar · Selva Escura',exact:true}).click()
  await page.waitForFunction(()=>document.querySelector('#loading').hidden)
  await page.keyboard.press('Space')
  await page.waitForFunction(()=>!document.querySelector('#hud').hidden)
 }
 await boot()
 const chart=async()=>{
  await page.keyboard.press('Tab')
  const map=page.locator('canvas[aria-label^="Mapa topográfico"]');await map.waitFor({state:'visible'})
  const observed=await map.evaluate((canvas,k)=>{
    const rgba=canvas.getContext('2d').getImageData(0,0,560,560).data;let x=0,z=0,count=0
    for(let j=0;j<560;j++)for(let i=0;i<560;i++){const k=(j*560+i)*4;if(rgba[k]>=250&&rgba[k+1]>=250&&rgba[k+2]>=250&&rgba[k+3]===255){x+=i;z+=j;count++}}
    return {x:(x/count-280)/5,z:(z/count-280)/5,count,save:JSON.parse(localStorage.getItem(k))}
  },key(data.name,false))
  assert.ok(observed.count>10)
  const s=observed.save,clock=worldClimate({...gameSpec.world,seed:41},{spatial:{seed:41,phaseTime:s.weatherFieldTime,frontProfile:'coherent-v1',checkpoint:s.weatherFieldCheckpoint.value,x:observed.x,z:observed.z}})
  const origin=clock.sampleAt(route[0]?.x??observed.x,route[0]?.z??observed.z)
  let material=null
  if(s.regionalMaterialState){
   const {createRegionalMaterialState}=await import('@travessia/engine/regional-material-state')
   const checkpoint=s.regionalMaterialState,moisture=createRegionalMaterialState({checkpoint:checkpoint.moisture})
   material={moistureTick:checkpoint.moisture.tick,thermalTick:checkpoint.thermal.tick,resident:checkpoint.moisture.active.length,retained:checkpoint.moisture.cells.length,atPlayer:moisture.moistureAt(observed.x,observed.z),atOrigin:moisture.moistureAt(route[0]?.x??observed.x,route[0]?.z??observed.z),seen:[...checkpoint.thermal.seen],receivers:checkpoint.thermal.receivers.map(r=>({id:r.id,heatJ:r.heatJ,updatedTick:r.updatedTick}))}
  }
  const row={time:s.weatherFieldTime,x:observed.x,z:observed.z,rain:clock.state.rain,wind:[clock.state.windX,clock.state.windZ],pressure:clock.state.pressure,humidity:clock.state.humidity,mode:clock.state.mode,sameTimeOrigin:{rain:origin.rain,wind:[origin.windX,origin.windZ],humidity:origin.humidity},spells:s.spells,kills:s.kills,deaths:s.deaths,chapter:s.chapter,material}
  await page.getByRole('button',{name:'Retomar',exact:true}).click()
  return row
 }
 const startTiming=()=>page.evaluate(()=>{const p=homologationObserver;p.samples.length=0;p.prior=null;p.enabled=true})
 const stopTiming=async name=>{const raw=await page.evaluate(()=>{const p=homologationObserver;p.enabled=false;return [...p.samples]});const result={name,...quantiles(raw),raw};phases.push(result);console.log('phase',name,result.n,result.p50,result.p95,result.p99)}
 const waitFrames=()=>page.waitForFunction(n=>homologationObserver.samples.length>=n,n)
 const photo=async name=>{if(process.env.HOMOLOGATION_PHOTOS==='1')await page.screenshot({path:join(out,name+'.png')})}
 async function f9(name){const download=page.waitForEvent('download');await page.keyboard.press('F9');const d=await download;const path=join(out,name+'.json');await d.saveAs(path);return JSON.parse(readFileSync(path,'utf8'))}
 const first=await chart();route.push(first);assert.ok(first.rain>.35,JSON.stringify(first));console.log('wet origin',first);await photo('01-rain')
 // Don't delay the authored moving front. Any idle samples are a separate
 // post-route phase; 300 SwiftShader frames can advance climate by 34+ seconds.
 // 300 rAF samples vs fixed elapsed wall time would change route as
 // software FPS changes. Use real map checkpoints and report actual clock.
 const crossed=()=>{const a=route[0],b=route.at(-1);return a.z-b.z>20&&b.rain<=.005&&b.sameTimeOrigin.rain>.30}
 let movingSamples=[]
 for(let i=0;i<12&&!crossed();i++){
   await startTiming();await page.keyboard.down('KeyW');try{await page.waitForTimeout(4200)}finally{await page.keyboard.up('KeyW')}
   const raw=await page.evaluate(()=>{const p=homologationObserver;p.enabled=false;return [...p.samples]});movingSamples.push(...raw)
   const row=await chart();route.push(row);console.log('walk',row.z,row.rain,row.sameTimeOrigin.rain,row.time)
 }
 phases.push({name:'wet-to-dry-travel',...quantiles(movingSamples),raw:movingSamples})
 assert.ok(crossed(),JSON.stringify(route));assert.ok(route.every(r=>r.mode==='auto'));await photo('02-dry')
 const dst=route.at(-1);assert.ok(Math.hypot(dst.wind[0]-dst.sameTimeOrigin.wind[0],dst.wind[1]-dst.sameTimeOrigin.wind[1])>.1)
 if(dst.material){
   assert.ok(dst.material.resident<=1024&&dst.material.retained<=2048)
   assert.ok(Number.isFinite(dst.material.atPlayer)&&Number.isFinite(dst.material.atOrigin)&&dst.material.atOrigin>dst.material.atPlayer+.05,JSON.stringify(dst.material))
   console.log('Actual saved regional material contrast',JSON.stringify(dst.material))
 }
 if(n>0){await startTiming();await waitFrames();await stopTiming('post-front-stationary')}
 // Real paid Brasa, no edited heightfield and no fabricated terrain receipt.
 await startTiming();await page.keyboard.press('Digit2');await page.waitForTimeout(450)
 await page.mouse.move(390,250);await page.mouse.down();await page.mouse.up()
 await page.waitForTimeout(1500);await stopTiming('paid-brasa')
 const after=await chart();assert.equal(after.spells,dst.spells+1);route.push(after);await photo('03-paid-brasa')
 const diagnostic=await f9('default-f9');writeFileSync(join(out,'pre-reload.json'),JSON.stringify({route,phases,diagnostic},null,2))
 const beforeReload=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key(data.name,false))
 await page.reload();await boot()
 const reopened=await chart();assert.equal(reopened.spells,after.spells);assert.equal(reopened.chapter,after.chapter);assert.equal(reopened.deaths,after.deaths)
 assert.ok(reopened.time>=after.time)
 const afterReload=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key(data.name,false))
 assert.deepEqual(beforeReload.seeds,afterReload.seeds);assert.deepEqual(beforeReload.levels,afterReload.levels)
 if(beforeReload.regionalMaterialState){
   assert.ok(afterReload.regionalMaterialState)
   assert.equal(afterReload.regionalMaterialState.seed,beforeReload.regionalMaterialState.seed)
   assert.deepEqual(afterReload.regionalMaterialState.thermal.seen,beforeReload.regionalMaterialState.thermal.seen)
   assert.ok(afterReload.regionalMaterialState.thermal.tick>=beforeReload.regionalMaterialState.thermal.tick)
   assert.ok(afterReload.regionalMaterialState.moisture.tick>=beforeReload.regionalMaterialState.moisture.tick)
 }
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
 const report={production:true,software:'ANGLE SwiftShader; wall rAF not hardware FPS',viewport:[780,500],quality:0,frontSeed:41,frontTime:52,phases,route,reopened,keys:Object.keys(afterReload).sort(),diagnostic:{frames:diagnostic.frames,p50:diagnostic.p50FrameMs,p95:diagnostic.p95FrameMs,p99:diagnostic.p99FrameMs,heapBytes:diagnostic.heapBytes,last:diagnostic.last,resources:diagnostic.resources},inputs:await page.evaluate(()=>homologationObserver.inputs),errors,requests,classicTerrainEditable:false}
 writeFileSync(join(out,'proof.json'),JSON.stringify(report,null,2));console.log('Commit8 production campaign PASS',JSON.stringify({phases:phases.map(({raw,...r})=>r),origin:first,dst,reopened,diagnostic:report.diagnostic.frames}))
}finally{await browser.close()}

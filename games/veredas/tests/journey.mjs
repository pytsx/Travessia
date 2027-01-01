// Run against the real offline bundle. Only keyboard and pointer events write
// game state. The test bridge exposes projection and observation only.
import {pressControl,pressPin,waitForVoxelFrame,workCell,walkPosition,chopTree,pressResourceSequence} from './input.mjs'
import {installStorageDiagnostic,openGroundPersistenceContext} from './storage-diagnostic.mjs'
import {interior} from './interior.mjs'
import {waitForPredictedCrop} from './crop-timing.mjs'
import {advanceBed} from '../src/farming.js'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {writeFileSync,mkdirSync,readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'

const out=process.env.VEREDAS_PROOF,capture=out&&process.env.VEREDAS_VIDEO==='1'
let proofContext,b,page,cdp,storageDiagnostic,proofFailure
const errors=[],events=[],video=[],metricEpochs=[]
const slot='travessia:veredas:3:4172:regional-v1'
const persistedKeys=['seed','version','generator','recipe','climatologyKey','climatology','matter','bag','plan','removed','flask','buildings']
let awayReceipt
// Observe the actual last storage bytes BEFORE boot or any new frame. The
// explicit save can be followed by pagehide/visibilitychange persistence.
// No slot or runtime state is modified by this probe.
async function bootFromSaved(){
 const raw=await page.evaluate(()=>globalThis.__veredasSaveAtDocumentStart)
 assert.equal(typeof raw,'string')
 const saved=JSON.parse(raw),loaded=await page.evaluate(()=>veredas.loaded())
 assert.deepEqual(loaded,saved,'Boot snapshot must equal document-start persisted bytes')
 return {raw,saved}
}
function continuousBed(saved,last,seed,climatology){
 const bed=structuredClone(saved)
 assert(last>=bed.last)
 for(let tick=bed.last+60;tick<=last;tick+=60)advanceBed(seed,bed,tick,climatology)
 return bed
}
const wait=ms=>page.waitForTimeout(ms)
const ready=()=>page.waitForFunction(()=>window.veredas?.state().player.grounded)
const click=k=>pressControl(page,'#'+k,60000)
const pin=(k,operation)=>pressPin(page,k,60000,operation)
const read=()=>page.evaluate(()=>veredas.state())
const point=(x,z)=>page.evaluate(([x,z])=>veredas.screen(x,z),[x,z])
const move=async(x,z)=>{
 const p=await point(x,z)
 await page.mouse.move(p.x,p.y)
 await wait(680)
 return p
}
const use=async(x,z,operation=null)=>{
 const p=await move(x,z)
 await waitForVoxelFrame(page,x,z,operation)
 await page.mouse.click(p.x,p.y)
 await wait(420)
}
async function go(x,fast=false){
 const right=x>(await read()).player.x,key=right?'d':'a'
 if(fast)await page.keyboard.down('Shift')
 await page.keyboard.down(key)
 try{
  await page.waitForFunction(([x,s])=>(veredas.state().player.x-x)*s>=0,[x,right?1:-1])
 }finally{
  await page.keyboard.up(key)
  if(fast)await page.keyboard.up('Shift')
 }
 await page.waitForFunction(()=>!veredas.state().pending)
}
async function log(name){
 const {player,tick,bag,plan,beds,active,removed,matter,flask}=await read()
 const height=await page.evaluate(()=>veredas.height(3,5.25))
 const home=active.includes('0,0')
 console.log(name,tick,player.x.toFixed(2),player.z.toFixed(2),home,plan?.parts.length,bag)
 events.push({name,player,tick,bag,plan,beds,home,removed,matter,flask,height})
 if(out)await page.screenshot({path:out+'/'+name+'.jpg',quality:86})
 return events.at(-1)
}
function stats(a){
 const r=a.slice().sort((x,y)=>x-y),q=p=>r[Math.ceil(r.length*p)-1]??null
 return {count:r.length,p50:q(.5),p95:q(.95),p99:q(.99)}
}
async function report(){
 const current=await page.evaluate(()=>veredas.metrics()),{heap,renderer}=current
 const epochs=[...metricEpochs,current]
 // A reload resets metrics and terrain timing history. Preserve every
 // previous epoch; retain the original editMesh>=2 and peak budget gates.
 const frames=epochs.flatMap(e=>e.frames),regions=epochs.flatMap(e=>e.regions),times=epochs.flatMap(e=>e.times)
 const samples=frames.filter(f=>f.dt>0)
 const ms=samples.map(q=>q.dt)
 const memory=await cdp.send('Runtime.getHeapUsage')
 let browserRss=null
 if(['linux','win32'].includes(process.platform)){
  const chrome=await b.newBrowserCDPSession()
  try{
   const {processInfo}=await chrome.send('SystemInfo.getProcessInfo')
   const ids=processInfo.map(p=>p.id).filter(id=>Number.isSafeInteger(id)&&id>0)
   if(process.platform==='linux'){
    const rss=ids.map(id=>Number(readFileSync('/proc/'+id+'/status','utf8').match(/VmRSS:\s+(\d+)/)[1]))
    browserRss=rss.reduce((a,b)=>a+b,0)*1024
   }else if(ids.length){
    // Process working sets include the browser and may double-count shared pages.
    const sum=Number(execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',
      '(Get-Process -Id '+ids.join(',')+' -ErrorAction Stop | Measure-Object -Property WorkingSet64 -Sum).Sum'],
      {windowsHide:true,encoding:'utf8',timeout:5000}))
    if(Number.isSafeInteger(sum)&&sum>0)browserRss=sum
   }
  }catch{}finally{await chrome.detach()}
 }
 const result={stage:5,renderer,heap,memory,browserRss,viewport:page.viewportSize(),metricEpochs:epochs.map(e=>({frames:e.frames.length,regions:e.regions.length})),
  fps:samples.length*1000/ms.reduce((a,b)=>a+b,0),fpsQuantiles:stats(ms.map(n=>1000/n)),
  ...Object.fromEntries(['dt','cpu','triangles','calls','native','active','cache'].map(k=>[k,stats(samples.map(f=>f[k]))])),
  gpu:stats(times),regionMeshMs:stats(regions.filter(q=>!q.edit).map(q=>q.ms)),
  editMeshMs:stats(regions.filter(q=>q.edit).map(q=>q.ms)),
  peak:Object.fromEntries(['native','active','cache'].map(k=>[k,Math.max(...samples.map(f=>f[k]))]))}
 assert.ok(result.peak.native<=9&&result.peak.active<=25&&result.peak.cache<=12)
 assert.ok(result.editMeshMs.count>=2)
 return result
}
try{
 if(out)mkdirSync(out,{recursive:true})
 // Reuse the proven isolated disk-backed context. The full journey starts
 // from an empty profile and never owns a fixture writer or a save copy.
 proofContext=await openGroundPersistenceContext(chromium,{executablePath:process.env.CHROME_BIN||undefined,
   args:['--enable-unsafe-swiftshader','--enable-webgl','--enable-precise-memory-info'],viewport:{width:1100,height:700},offline:true})
 const context=proofContext.context
 b=context.browser();assert.ok(b,'Persistent Chromium browser required for original process diagnostics')
 page=context.pages()[0];assert.ok(page,'Fresh profile page required')
 cdp=await context.newCDPSession(page)
 storageDiagnostic=await installStorageDiagnostic(page,cdp,slot)
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,500))})
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,300))})
 page.setDefaultTimeout(60000)
 await page.goto(pathToFileURL('dist/test-veredas.html').href)
 await ready()
 await storageDiagnostic.late()
 assert.deepEqual(await page.evaluate(()=>[globalThis.__veredasSaveAtDocumentStart,globalThis.__veredasFixtureSeededRaw]),[null,null])
 if(capture){
  mkdirSync(out+'/frames',{recursive:true})
  cdp.on('Page.screencastFrame',({data,metadata,sessionId})=>{
   const name='frames/'+String(video.length).padStart(5,'0')+'.jpg'
   writeFileSync(out+'/'+name,Buffer.from(data,'base64'))
   video.push([name,metadata.timestamp])
   cdp.send('Page.screencastFrameAck',{sessionId}).catch(()=>{})
  })
  await cdp.send('Page.startScreencast',{format:'jpeg',quality:89,everyNthFrame:1})
 }
 assert.deepEqual((await log('inicio')).bag,{})
 const generated=await read();assert.equal(generated.version,3);assert.equal(generated.climatologyKey,'regional-v1')
 await pressResourceSequence(page,[0,1,2,4,5].map(i=>'0:0:'+i),60000)
 await click('inventory')
 for(const k of ['axe','hoe','pick'])await click('craft-'+k)
 await log('oficina')
 await page.keyboard.press('Escape')
 await click('axe')
 await chopTree(page,'0:0:3')
 await click('pick')
 // A click in the same event turn as a pointer move has no submitted
 // frame. Also click between ui.tick() and the next render, when the
 // simulation already sees a new cell but the screen still shows the old.
 const race=await page.evaluate(async()=>{
  const canvas=document.querySelector('#world'),result=[]
  const next=()=>new Promise(requestAnimationFrame)
  const at=(name,x,z)=>{
   const p=veredas.screen(x,z)
   canvas.dispatchEvent(new PointerEvent(name,{clientX:p.x,clientY:p.y,bubbles:true}))
  }
  const check=(x,z)=>{
   const before=veredas.state().matter
   at('click',x,z)
   result.push(JSON.stringify(before)===JSON.stringify(veredas.state().matter))
  }
  if(veredas.presentedSelection())throw Error('unexpected cube')
  at('pointermove',3,5.25)
  check(3,5.25)
  await next()
  await next()
  const old=veredas.presentedSelection()
  if(!old?.allowed)throw Error('missing initial cube')
  at('pointermove',1.5,4.5)
  await next()
  const shown=veredas.presentedSelection(),queued=veredas.selection()
  if(!queued?.allowed||shown.cells[0].home===queued.cells[0].home)throw Error('no frame gap')
  check(1.5,4.5)
  return result
 })
 assert.deepEqual(race,[true,true])
 await workCell(page,1.5,4.5,'pick')
 assert.equal((await read()).matter.carried.length,1)
 await click('place')
 await use(1.5,4.5,'fill')
 assert.deepEqual((await read()).matter.deltas,[])
 await click('hoe')
 await move(3,5.25)
 await page.waitForFunction(()=>veredas.selection()?.allowed)
 const before=await log('antes')
 await workCell(page,3,5.25,'hoe')
 await walkPosition(page,3,3)
 await page.mouse.move(5,5)
 const after=await log('depois')
 assert.ok(after.height<before.height-.15)
 await click('hand')
 await go(.04)
 await log('oeste')
 await pressResourceSequence(page,[2,5].map(i=>'-1:0:'+i),60000)
 await click('axe')
 await chopTree(page,'-1:0:0')
 await go(2.87)
 await click('inventory')
 for(let i=0;i<8;i++)await click('craft-board')
 await page.keyboard.press('Escape')
 await click('architect')
 await click('overhead')
 await wait(750)
 await move(-.75,.75)
 await page.mouse.down()
 const end=await point(.75,2.25)
 await page.mouse.move(end.x,end.y,{steps:5})
 await page.waitForFunction(()=>veredas.estimate()===16)
 await log('planta')
 await page.mouse.up()
 await page.waitForFunction(()=>veredas.state().plan?.parts.length===16)
 await click('undo')
 assert.equal((await read()).bag.board,16)
 await click('redo')
 assert.equal((await read()).bag.board,undefined)
 await click('overhead')
 await click('roofs')
 await log('interior')
 await page.keyboard.press('b')
 await page.mouse.move(3,4)
 await wait(850)
 const built=await log('casa')
 assert.equal(built.plan.parts.length,16)
 await click('till')
 await use(3,1.5)
 await click('seed')
 await pin('bed0','sow')
 await go(4.86)
 await page.keyboard.press('r')
 assert.equal((await read()).flask,3)
 await click('flask')
 await pin('bed0','water')
 assert.equal((await read()).flask,2)
 await log('irrigado')
 await click('mapBtn')
 await log('mapa')
 await page.keyboard.press('Escape')
 await go(18.45,true)
 const awayBefore=await log('outro-lado')
 assert.equal(awayBefore.home,false)
 assert.equal(await page.evaluate(()=>veredas.height(3,5.25))??null,null)
 assert(awayBefore.matter.deltas.length>0&&awayBefore.matter.carried.length>0)
 assert(awayBefore.beds[0].planted&&awayBefore.flask===2)
 await storageDiagnostic.sample('pre-explicit-save')
 await storageDiagnostic.frame('before-reload')
 await click('save')
 const atClick=JSON.parse(await page.evaluate(key=>localStorage.getItem(key),slot))
 await storageDiagnostic.sample('post-explicit-save')
 await storageDiagnostic.requireReceipt('post-explicit-save-receipt')
 for(const key of ['matter','bag','plan','removed','beds','flask'])assert.deepEqual(atClick[key],awayBefore[key])
 metricEpochs.push(await page.evaluate(()=>veredas.metrics()))
 await page.reload()
 await ready();await page.waitForFunction(()=>!veredas.state().pending)
 await storageDiagnostic.late()
 await storageDiagnostic.requireReopened()
 const awayBoot=await bootFromSaved(),away=awayBoot.saved
 assert(away.tick>=atClick.tick&&away.player.x>=18)
 for(const key of persistedKeys)assert.deepEqual(away[key],atClick[key])
 assert.deepEqual(away.beds,atClick.beds)
 const awayReloaded=await log('reaberto-outro-lado')
 assert.equal(awayReloaded.home,false)
 assert.equal(await page.evaluate(()=>veredas.height(3,5.25))??null,null)
 for(const key of ['matter','bag','plan','removed','beds','flask'])assert.deepEqual(awayReloaded[key],away[key])
 await go(3.64,true)
 const back=await log('retorno')
 assert.ok(back.home&&back.removed.includes('0:0:3')&&back.removed.includes('-1:0:0'))
 assert.equal(back.height,after.height)
 assert.deepEqual(back.plan,built.plan)
 for(const key of ['matter','bag','plan','removed','flask'])assert.deepEqual(back[key],away[key])
 assert.deepEqual(back.beds,away.beds.map((bed,i)=>continuousBed(bed,back.beds[i].last,away.seed,away.climatology)))
 assert(back.beds[0].last>away.beds[0].last&&back.tick>away.tick)
 awayReceipt={clickedTick:atClick.tick,bootTick:away.tick,bootPlayer:away.player,saveBytes:Buffer.byteLength(awayBoot.raw),
   homeAbsent:true,returnedTick:back.tick,editedHeight:back.height,bedAway:away.beds[0],bedReturned:back.beds[0],flask:away.flask,
   exactBoot:true,continuousReplay:true}
 console.log('Unloaded home save receipt',JSON.stringify(awayReceipt))
 if(out)writeFileSync(out+'/away-save-receipt.json',JSON.stringify(awayReceipt,null,2)+'\n')
 await waitForPredictedCrop(page,{seed:generated.seed,bed:back.beds[0],climatology:generated.climatology,returnTick:back.tick})
 await page.mouse.move(3,3)
 await log('step-5')
 await storageDiagnostic.sample('pre-final-save')
 await storageDiagnostic.frame('before-final-reload')
 await click('save')
 const result=await report()
 const atFinalClick=JSON.parse(await page.evaluate(key=>localStorage.getItem(key),slot))
 await storageDiagnostic.sample('post-final-save')
 await storageDiagnostic.requireReceipt('post-final-save-receipt')
 await page.reload()
 await ready();await page.waitForFunction(()=>!veredas.state().pending)
 await storageDiagnostic.late()
 await storageDiagnostic.requireReopened()
 const finalBoot=await bootFromSaved(),saved=finalBoot.saved
 result.saveBytes=Buffer.byteLength(finalBoot.raw)
 assert(saved.tick>=atFinalClick.tick)
 for(const key of persistedKeys)assert.deepEqual(saved[key],atFinalClick[key])
 assert.deepEqual(saved.beds,atFinalClick.beds.map((bed,i)=>continuousBed(bed,saved.beds[i].last,saved.seed,saved.climatology)))
 const reloaded=await log('reaberto')
 assert.deepEqual((await read()).climatology,generated.climatology)
 for(const key of ['bag','matter','plan','removed','flask'])assert.deepEqual(reloaded[key],saved[key])
 assert.deepEqual(reloaded.beds,saved.beds.map((bed,i)=>continuousBed(bed,reloaded.beds[i].last,saved.seed,saved.climatology)))
 assert.equal(reloaded.height,after.height)
 assert.equal(reloaded.beds[0].growth,1)
 result.awayPersistence=awayReceipt
 await pin('bed0','harvest')
 const harvest=await log('colheita')
 assert.ok(harvest.bag.grain>0)
 await page.mouse.move(3,3)
 await page.keyboard.press('v')
 await wait(900)
 await log('terceira-pessoa')
 await interior(page,out)
 assert.deepEqual(errors,[])
 console.log(JSON.stringify(result))
 if(out){
  writeFileSync(out+'/step-5.json',JSON.stringify(result,null,2)+'\n')
  writeFileSync(out+'/events.json',JSON.stringify(events,null,2)+'\n')
 }
} catch(error) {
 proofFailure=error
 if(page){
  console.error(await page.evaluate(()=>window.veredas?.state().player).catch(()=>null))
  console.error(await page.locator('#message').textContent().catch(()=>''),await page.locator('#estimate').textContent().catch(()=>''))
  if(out)await page.screenshot({path:out+'/failure.jpg'}).catch(()=>{})
 }
 throw error
}finally{
 const cleanup=[]
 if(capture&&cdp){
  try{await cdp.send('Page.stopScreencast').catch(()=>{});writeFileSync(out+'/frames.json',JSON.stringify(video))}
  catch(error){cleanup.push(error)}
 }
 try{await proofContext?.close()}catch(error){cleanup.push(error)}
 if(cleanup.length){
  if(!proofFailure&&cleanup.length===1)throw cleanup[0]
  throw new AggregateError(proofFailure?[proofFailure,...cleanup]:cleanup,'Journey proof or profile cleanup failed')
 }
}

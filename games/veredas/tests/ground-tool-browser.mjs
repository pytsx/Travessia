// Production browser proof. All game writes use real controls; probes read.
import {pressControl,aimReachableWork} from './input.mjs'
import {installStorageDiagnostic,openGroundPersistenceContext} from './storage-diagnostic.mjs'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync,copyFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {farm} from '../src/farming.js'
import {generate} from '../src/world.js'
// This fixture tests ordinary work, not collection. Prepare the same earned
// tools through real game APIs at the original stance, as the catalogue
// fixture does. Pickup and joint admission have independent native proofs.
const seed=4172,slot='travessia:veredas:3:4172:regional-v1'
async function earnedStart(){
 const g=await farm(generate(seed,{climatologyKey:'regional-v1'})),w=g.world
 try{await g.settle();for(const i of [0,1,2,4,5])g.gather('0:0:'+i);g.craft('hoe');g.craft('pick');
  for(let i=0;i<60;i++)w.step(0,0);const save=w.snapshot();assert.equal(save.bag.hoe,1);assert.equal(save.bag.pick,1);assert.equal(save.removed.length,5);assert(Math.hypot(save.player.x-3,save.player.z-3)<.02);return save
 }finally{w.dispose()}
}
const earned=await earnedStart()
const out=process.env.VEREDAS_PROOF
if(out)mkdirSync(out,{recursive:true})
let proofContext,context,page,cdp,storageDiagnostic,proofFailure
const errors=[],network=[],frames=[],events=[];let final={}
function observe(page){
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
 page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 page.setDefaultTimeout(60000)
}
async function prepareFixture(testUrl){
 // Only this temporary page owns the synthetic fixture writer. The shared
 // context has no init script, and the page closes before proof input.
 const prep=await context.newPage(),prepCDP=await context.newCDPSession(prep)
 observe(prep)
 try{
   const diagnostic=await installStorageDiagnostic(prep,prepCDP,slot,{earned})
   await prep.goto(testUrl)
   await prep.waitForFunction(()=>window.veredas?.state().player.grounded)
   await diagnostic.late()
   const admitted=await diagnostic.admit(async()=>{
     await prep.reload();await prep.waitForFunction(()=>window.veredas?.state().player.grounded)
     await diagnostic.late()
   })
   assert(prep.isClosed(),'fixture writer page must close before proof page')
   return admitted.storageKey
 }finally{if(!prep.isClosed())await prep.close()}
}
const state=()=>page.evaluate(()=>veredas.state()),click=id=>pressControl(page,'#'+id,60000),pin=i=>pressControl(page,'[data-id="0:0:'+i+'"]',60000)
const work=()=>page.evaluate(()=>veredas.work())
async function capture(name){const s=await state();events.push({name,tick:s.tick,player:s.player,matter:s.matter,work:await work()});if(out)await page.screenshot({path:out+'/'+name+'.jpg',quality:91})}
try{
 proofContext=await openGroundPersistenceContext(chromium,{executablePath:process.env.CHROME_BIN||undefined,args:['--enable-webgl','--enable-unsafe-swiftshader'],viewport:{width:1280,height:800},offline:true})
 context=proofContext.context
 const testUrl=new URL(pathToFileURL('dist/test-veredas.html'));if(process.env.VEREDAS_MATTER==='2')testUrl.searchParams.set('matter','2')
 const preparedStorageKey=await prepareFixture(testUrl.href)
 page=await context.newPage();cdp=await context.newCDPSession(page);observe(page)
 storageDiagnostic=await installStorageDiagnostic(page,cdp,slot)
 await page.goto(testUrl.href)
 await page.waitForFunction(()=>window.veredas?.state().player.grounded)
 await storageDiagnostic.late()
 await storageDiagnostic.requirePrepared(earned,preparedStorageKey)
 const loaded=await state();assert.deepEqual(loaded.bag,earned.bag);assert.deepEqual(loaded.removed,earned.removed);assert.deepEqual(loaded.matter,earned.matter)
 await click('hoe')
 await page.keyboard.press('KeyV')
 await page.waitForTimeout(300)
 const {q,chosen}=await aimReachableWork(page,'hoe',.65,Math.PI*5/24,{material:'dry-loam',minCellDistance:1.02})
 const old=await state()
 assert.equal(await page.evaluate(()=>veredas.workFeedback().drawCalls),0)
 assert.equal(chosen.cells[0].material,'dry-loam')
 if(out){mkdirSync(out+'/frames',{recursive:true});cdp.on('Page.screencastFrame',({data,metadata,sessionId})=>{const name='frames/'+String(frames.length).padStart(5,'0')+'.jpg';writeFileSync(out+'/'+name,Buffer.from(data,'base64'));frames.push([name,metadata.timestamp]);cdp.send('Page.screencastFrameAck',{sessionId}).catch(()=>{})});await cdp.send('Page.startScreencast',{format:'jpeg',quality:90,everyNthFrame:1})}
 await page.evaluate(()=>{
   const log=[];window.workObservations=log
   function frame(){const work=veredas.work();if(work)log.push({wall:(performance.timeOrigin+performance.now())/1000,...work,tick:veredas.state().tick,feedback:veredas.workFeedback()});requestAnimationFrame(frame)}
   requestAnimationFrame(frame)
 })
 await page.mouse.click(q.x,q.y)
 await page.waitForFunction(()=>veredas.workRecord()?.startTick!=null)
 await page.waitForFunction(()=>veredas.workRecord()?.finishTick!=null)
 const first=await state(),record=await page.evaluate(()=>veredas.workRecord()),observations=await page.evaluate(()=>window.workObservations)
 final={old,first,record,observations}
 assert.equal(record.finishReason,'complete')
 assert.equal(record.finishTick-record.startTick,108)
 assert(record.committed)
 assert(record.contact.tick-record.startTick>=108*.4&&record.contact.tick-record.startTick<=108*.75)
 assert.equal(record.afterRevision,old.matter.revision+1)
 assert.deepEqual(first.matter.carried,[[1,chosen.cells[0].home]])
 const lots=await page.evaluate(()=>veredas.lots());assert.equal(lots.length,1);assert.equal(lots[0].home,chosen.cells[0].home);assert.equal(lots[0].massKg,653.90625);final={...final,lots}
 assert(observations.some(q=>q.phase<.4))
 assert(observations.some(q=>q.phase>.75))
 const active=observations.filter(q=>q.phase>=.4&&q.phase<=.75)
 assert(active.length&&active.every(q=>q.rendered?.error<.002),'rendered mounted head and physical pose mismatch')
 assert(observations.filter(q=>q.tick<record.contact.tick).every(q=>q.feedback.accepted===0))
 const soilImpact=observations.find(q=>q.feedback.particles>0)
 assert(soilImpact&&soilImpact.tick>=record.contact.tick&&soilImpact.feedback.accepted===1)
 assert.equal(soilImpact.feedback.receipt.material,chosen.cells[0].material)
 assert.deepEqual(soilImpact.feedback.receipt.point,record.contact.event.contactPoint)
 assert.equal(soilImpact.feedback.droppedParticles+soilImpact.feedback.droppedEffects+soilImpact.feedback.droppedInstances,0)
 final={...final,soilImpact}
 if(out){
   await cdp.send('Page.stopScreencast')
   for(const [label,phase]of [['preparo',.18],['apoio',.38],['impacto',record.contact.phase],['recuperacao',.87]]){
     const row=observations.reduce((a,b)=>Math.abs(b.phase-phase)<Math.abs(a.phase-phase)?b:a)
     const pic=frames.reduce((a,b)=>Math.abs(b[1]-row.wall)<Math.abs(a[1]-row.wall)?b:a)
     copyFileSync(out+'/'+pic[0],out+'/'+label+'.jpg')
     events.push({name:label,phase:row.phase,error:row.rendered?.error,frame:pic[0],wallDelta:pic[1]-row.wall})
   }
 }
 await capture('recuperou')
 await click('pick')
 await page.keyboard.press('KeyV')
 await page.waitForTimeout(800)
 const another=await aimReachableWork(page,'pick',.65,Math.PI*.75,{minCellDistance:1.02})
 await page.mouse.click(another.q.x,another.q.y)
 await page.waitForFunction(()=>veredas.work()?.phase>=.15&&veredas.work()?.phase<.4)
 await page.keyboard.press('Escape')
 await page.waitForFunction(()=>!veredas.work())
 const cancelled=await state(),cancelRecord=await page.evaluate(()=>veredas.workRecord());assert.deepEqual(cancelled.matter,first.matter);assert.equal(cancelRecord.finishReason,'cancelled');assert.equal(cancelRecord.committed,false);assert.equal(await page.evaluate(()=>veredas.workFeedback().accepted),1)
 await click('pick')
 const repeat=await aimReachableWork(page,'pick',.65,Math.PI*.75,{home:another.chosen.cells[0].home,minCellDistance:1.02})
 await page.evaluate(()=>window.workObservations.length=0)
 await page.mouse.click(repeat.q.x,repeat.q.y)
 await page.waitForFunction(start=>veredas.workRecord()?.startTick>start,cancelRecord.startTick)
 await page.waitForFunction(()=>veredas.workRecord()?.finishTick!=null)
 const second=await state(),pickRecord=await page.evaluate(()=>veredas.workRecord()),secondLots=await page.evaluate(()=>veredas.lots())
 const pickObservations=await page.evaluate(()=>window.workObservations)
 final={...final,second,pickRecord,secondLots,pickObservations}
 assert.equal(pickRecord.finishReason,'complete');assert.equal(pickRecord.finishTick-pickRecord.startTick,108);assert(pickRecord.committed)
 assert(pickRecord.contact.tick-pickRecord.startTick>=108*.4&&pickRecord.contact.tick-pickRecord.startTick<=108*.75)
 assert.equal(second.matter.revision,2);assert.equal(secondLots.length,2)
 assert.equal(secondLots[1].home,another.chosen.cells[0].home)
 assert(pickObservations.some(q=>q.phase<.4));assert(pickObservations.some(q=>q.phase>.75))
 const activePick=pickObservations.filter(q=>q.phase>=.4&&q.phase<=.75)
 assert(activePick.length&&activePick.every(q=>q.rendered?.error<.002))
 const pickImpact=pickObservations.find(q=>q.feedback.accepted===2&&q.feedback.particles>0)
 assert(pickImpact&&pickImpact.tick>=pickRecord.contact.tick)
 assert.equal(pickImpact.feedback.receipt.material,repeat.chosen.cells[0].material)
 assert.deepEqual(pickImpact.feedback.receipt.point,pickRecord.contact.event.contactPoint)
 assert.equal(pickImpact.feedback.droppedParticles+pickImpact.feedback.droppedEffects+pickImpact.feedback.droppedInstances,0)
 final={...final,pickImpact}
 await capture('picareta')
 await page.waitForFunction(()=>veredas.workFeedback().effects===0&&veredas.workFeedback().particles===0&&veredas.workFeedback().drawCalls===0)
 await storageDiagnostic.sample('pre-explicit-save')
 await storageDiagnostic.frame('before-reload')
 await click('save');await storageDiagnostic.sample('post-explicit-save')
 await storageDiagnostic.requireReceipt('post-explicit-save-receipt')
 await page.reload();await page.waitForFunction(()=>window.veredas?.state().player.grounded)
 await storageDiagnostic.late()
 await storageDiagnostic.requireReopened()
 const restored=await state();assert.deepEqual(restored.matter,second.matter)
 assert.equal(await page.evaluate(()=>veredas.workFeedback().accepted),0);assert.equal(await page.evaluate(()=>veredas.workFeedback().drawCalls),0)
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 console.log('AIMED WORK browser PASS',JSON.stringify({oldTick:old.tick,firstTick:first.tick,lot:lots[0],events:events.map(e=>({name:e.name,tick:e.tick,phase:e.work?.phase})),errors,network}))
 final={...final,events,cancelled,cancelRecord,restored}
}catch(error){proofFailure=error;throw error}
finally{
 const cleanup=[]
 try{if(out)writeFileSync(out+'/receipt.json',JSON.stringify({...final,events,errors,network,frames},null,2))}catch(error){cleanup.push(error)}
 try{await proofContext?.close()}catch(error){cleanup.push(error)}
 if(cleanup.length){
   if(!proofFailure&&cleanup.length===1)throw cleanup[0]
   throw new AggregateError(proofFailure?[proofFailure,...cleanup]:cleanup,'Ground proof or cleanup failed')
 }
}

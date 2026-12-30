// Actual default offline game: no authored save or gameplay override.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync,copyFileSync} from 'node:fs'
import {pressControl,pressPin,approachTree,chopTree} from './input.mjs'
const dir=process.env.VEREDAS_PROOF
if(dir)mkdirSync(dir,{recursive:true})
const b=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--enable-webgl','--enable-unsafe-swiftshader']})
const page=await b.newPage({viewport:{width:1280,height:800},offline:true}),cdp=await page.context().newCDPSession(page)
const errors=[],network=[],frames=[]
page.on('pageerror',e=>errors.push(e.message))
page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
page.setDefaultTimeout(60000)
const click=id=>pressControl(page,'#'+id,60000),read=()=>page.evaluate(()=>veredas.state())
const id='0:0:3',pin=()=>pressControl(page,'[data-id="'+id+'"]',60000)
try{
 await page.goto(pathToFileURL('dist/test-veredas.html').href)
 await page.waitForFunction(()=>window.veredas?.state().player.grounded)
 for(const n of [0,1,2])await pressPin(page,'0:0:'+n,60000)
 await click('inventory');await click('craft-axe');await page.keyboard.press('Escape');await click('axe')
 const before=await read()
 await pin()
 await page.waitForFunction(()=>document.getElementById('message').textContent.includes('Aproxime-se'))
 const denied=await read();assert.deepEqual(denied.bag,before.bag);assert.deepEqual(denied.removed,before.removed)
 assert.equal(await page.evaluate(()=>veredas.workRecord()),null)
 await approachTree(page,id)
 await page.keyboard.press('KeyV');await page.waitForTimeout(500)
 const near=await read()
 await pin()
 await page.waitForFunction(()=>veredas.work()?.phase>=.10&&veredas.work()?.phase<.4)
 await page.keyboard.press('Escape')
 await page.waitForFunction(()=>!veredas.work())
 const cancelled=await page.evaluate(()=>veredas.workRecord())
 assert.equal(cancelled.finishReason,'cancelled');assert.equal(cancelled.committed,false)
 assert.deepEqual((await read()).bag,near.bag);assert.deepEqual((await read()).removed,near.removed)
 await click('axe')
 if(dir){
  mkdirSync(dir+'/frames',{recursive:true})
  cdp.on('Page.screencastFrame',({data,metadata,sessionId})=>{
   const name='frames/'+String(frames.length).padStart(5,'0')+'.jpg'
   writeFileSync(dir+'/'+name,Buffer.from(data,'base64'));frames.push([name,metadata.timestamp])
   cdp.send('Page.screencastFrameAck',{sessionId}).catch(()=>{})
  })
  await cdp.send('Page.startScreencast',{format:'jpeg',quality:90,everyNthFrame:1})
 }
 await page.evaluate(()=>{
  window.axeObservations=[]
  function sample(){const w=veredas.work(),s=veredas.state();if(w)window.axeObservations.push({wall:(performance.timeOrigin+performance.now())/1000,phase:w.phase,rendered:w.rendered,tick:s.tick,wood:s.bag.wood??0,removed:s.removed.includes('0:0:3')});requestAnimationFrame(sample)}
  requestAnimationFrame(sample)
 })
 const result=await chopTree(page,id,60000,false)
 const record=result.record,observations=await page.evaluate(()=>window.axeObservations)
 assert(observations.some(q=>q.phase<.4))
 assert(observations.some(q=>q.phase>.75))
 const active=observations.filter(q=>q.phase>=.4&&q.phase<=.75)
 assert(active.length&&active.every(q=>q.rendered?.error<.002),'mounted blade differs from physical tool')
 assert(observations.filter(q=>q.tick<record.contact.tick).every(q=>q.wood===0&&!q.removed))
 assert(observations.filter(q=>q.tick>=record.contact.tick).every(q=>q.wood===4&&q.removed))
 if(dir){
  await cdp.send('Page.stopScreencast')
  for(const [name,phase]of [['preparo',.18],['impacto',record.contact.phase],['recuperacao',.87]]){
   const row=observations.reduce((a,b)=>Math.abs(b.phase-phase)<Math.abs(a.phase-phase)?b:a)
   const frame=frames.reduce((a,b)=>Math.abs(b[1]-row.wall)<Math.abs(a[1]-row.wall)?b:a)
   copyFileSync(dir+'/'+frame[0],dir+'/'+name+'.jpg')
  }
  await page.screenshot({path:dir+'/feito.jpg',quality:91})
 }
 await click('save');await page.reload();await page.waitForFunction(()=>window.veredas?.state().player.grounded)
 const restored=await read()
 assert.equal(restored.bag.wood,4);assert(restored.removed.includes(id));assert.deepEqual(restored.matter,before.matter)
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 const proof={before,denied,cancelled,record,observations,restored,errors,network}
 if(dir){writeFileSync(dir+'/axe.json',JSON.stringify(proof,null,2));writeFileSync(dir+'/frames.json',JSON.stringify(frames))}
 console.log('ACTUAL AXE',record.id,record.contact.tick-record.startTick,observations.length,Math.max(...active.map(q=>q.rendered.error)))
}finally{await b.close()}

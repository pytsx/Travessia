// Real offline Veredas, only native clicks/keys. Test ports are read-only.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {pressControl,walkPosition} from './input.mjs'
const dir=process.env.VEREDAS_PROOF
if(dir)mkdirSync(dir,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--enable-webgl','--enable-unsafe-swiftshader']})
const page=await browser.newPage({viewport:{width:1366,height:768},offline:true})
const errors=[],network=[],frames=[],proof=[]
page.on('pageerror',e=>errors.push(e.message))
page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
page.setDefaultTimeout(60000)
const read=()=>page.evaluate(()=>veredas.state()),record=()=>page.evaluate(()=>veredas.pickupRecord())
const pin=id=>pressControl(page,'[data-id="'+id+'"]',60000)
const cdp=await page.context().newCDPSession(page)
async function snap(name){
 if(dir)await page.screenshot({path:dir+'/'+name+'.png'})
}
try{
 await page.goto(pathToFileURL('dist/test-veredas.html').href)
 await page.waitForFunction(()=>window.veredas?.state().player.grounded)
 await page.evaluate(()=>{
  window.pickupProof={rows:[],clicks:[]}
  document.addEventListener('click',e=>{const id=e.target.closest?.('[data-id]')?.dataset.id
   if(id&&e.isTrusted)pickupProof.clicks.push({id,tick:veredas.state().tick})},true)
  function observe(){
   const s=veredas.state(),r=veredas.pickupRecord(),frame=veredas.pickup()
   if(veredas.pickupActive()&&r)pickupProof.rows.push({tick:s.tick,id:r.id,removed:s.removed.includes(r.id),
    started:r.startTick,contact:r.contact?.tick??null,frame,player:s.player})
   requestAnimationFrame(observe)
  }
  requestAnimationFrame(observe)
 })
 const initial=await read();assert.deepEqual(initial.bag,{})
 await snap('01-antes')
 if(dir){
  mkdirSync(dir+'/frames',{recursive:true})
  cdp.on('Page.screencastFrame',({data,metadata,sessionId})=>{
   if(frames.length<600){const id=frames.length,name='frames/'+String(id).padStart(5,'0')+'.jpg'
    writeFileSync(dir+'/'+name,Buffer.from(data,'base64'));frames.push([name,metadata.timestamp])}
   cdp.send('Page.screencastFrameAck',{sessionId}).catch(()=>{})
  })
  await cdp.send('Page.startScreencast',{format:'jpeg',quality:68,maxWidth:900,maxHeight:506,everyNthFrame:2})
 }
 for(const [i,id] of ['0:0:0','0:0:1'].entries()){
  const before=await read()
  await pin(id)
  if(i===0){
   await page.waitForFunction(()=>{const r=veredas.pickup();return r&&r.phase>=.25&&r.phase<.62})
   await snap('02-agachando')
  }
  await page.waitForFunction(id=>veredas.pickupRecord()?.id===id&&veredas.pickupRecord().finishTick!=null,id)
  const r=await record(),after=await read()
  assert.equal(r.finishReason,'complete');assert(r.committed&&r.contact?.event.contactPoint)
  assert.equal(r.finishTick-r.contact.tick,24);assert(r.contact.tick>=r.startTick+Math.ceil(60*.12)&&r.contact.tick<=r.startTick+Math.ceil(60*.8))
  assert.deepEqual(after.removed,[...before.removed,id].sort())
  assert.equal(after.bag[i?'stone':'twig'],3)
  assert.deepEqual(after.matter,before.matter)
  assert(r.finishTick-r.startTick<=60);proof.push({record:r,before,after})
  await snap(i?'04-pedra-recolhida':'03-recuperou')
 }
 const observed=await page.evaluate(()=>pickupProof)
 for(const {record:r}of proof){
  const rows=observed.rows.filter(x=>x.id===r.id),active=rows.filter(x=>x.frame&&x.frame.phase>=.12&&x.frame.phase<=.8)
  assert.equal(observed.clicks.filter(x=>x.id===r.id).length,1)
  assert(rows.some(x=>!x.removed&&x.tick<r.contact.tick),'material stays visible before marker')
  assert(rows.every(x=>!x.removed||x.tick>=r.contact.tick))
  assert(active.length&&active.every(x=>x.frame.rendered?.error<.002),'same displayed and native palm')
  assert(active.some(x=>x.frame.rendered.pelvisM<.65),'real lowered pelvis')
 }
 // A distant item leaves a genuine approach window in which native
 // movement cancels. No rewinding clocks or substituting a click.
 await walkPosition(page,3,3)
 const beforeCancel=await read(),id='0:0:5'
 await pin(id)
 await page.keyboard.down('KeyW')
 try{await page.waitForFunction(()=>!veredas.pickupActive())}finally{await page.keyboard.up('KeyW')}
 const cancelled=await record(),afterCancel=await read()
 assert.equal(cancelled.id,id);assert.equal(cancelled.finishReason,'cancelled');assert.equal(cancelled.committed,false)
 assert.deepEqual(afterCancel.removed,beforeCancel.removed);assert.deepEqual(afterCancel.bag,beforeCancel.bag)
 await page.reload()
 await page.waitForFunction(()=>window.veredas?.state().player.grounded)
 assert.deepEqual((await read()).bag,{twig:3,stone:3})
 assert.deepEqual((await read()).removed,['0:0:0','0:0:1'])
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 if(dir){await cdp.send('Page.stopScreencast');writeFileSync(dir+'/pickup.json',JSON.stringify({proof,observed,cancelled,frames},null,2))}
 console.log({proof:proof.map(p=>p.record),cancelled,frames:frames.length})
}finally{await browser.close()}

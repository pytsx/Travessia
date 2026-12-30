// Reproduce the western hillside pickup from ordinary new Veredas.
// Every state change is via trusted keyboard/pointer controls.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {pressPin,walkPosition} from './input.mjs'
const dir=process.env.VEREDAS_PROOF
if(dir)mkdirSync(dir,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--enable-webgl','--enable-unsafe-swiftshader']})
const page=await browser.newPage({viewport:{width:1100,height:700},offline:true})
page.setDefaultTimeout(60000)
const errors=[],network=[]
page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
const read=()=>page.evaluate(()=>veredas.state())
let proof={}
try{
 await page.goto(pathToFileURL('dist/test-veredas.html').href)
 await page.waitForFunction(()=>window.veredas?.state().player.grounded)
 const x=-.48463096556750446,z=3.190746009155897
 await walkPosition(page,x,z,.17)
 const anchor=(await read()).player
 await pressPin(page,'-1:0:2',60000)
 await page.waitForFunction(()=>!veredas.pickupActive())
 const first=await read()
 assert(first.removed.includes('-1:0:2'))
 await walkPosition(page,anchor.x,anchor.z,.17)
 const before=await read()
 if(dir)await page.screenshot({path:dir+'/before.jpg',quality:91})
 await page.evaluate(()=>{
  const rows=[];window.westPickupRows=rows
  function sample(){const r=veredas.pickupRecord(),s=veredas.state(),frame=veredas.pickup()
   if(r?.id==='-1:0:5')rows.push({tick:s.tick,record:r,stone:s.bag.stone??0,removed:s.removed.includes(r.id),frame})
   requestAnimationFrame(sample)
  }
  requestAnimationFrame(sample)
 })
 await pressPin(page,'-1:0:5',60000)
 await page.waitForFunction(()=>!veredas.pickupActive())
 const record=await page.evaluate(()=>veredas.pickupRecord()),after=await read(),rows=await page.evaluate(()=>window.westPickupRows)
 proof={anchor,before,first,record,after,rows}
 assert(record.committed&&record.finishReason==='complete')
 assert.equal(record.targetMode,'volume')
 assert.equal(record.contact.event.id,'-1:0:5')
 assert.equal(record.finishTick-record.contact.tick,24)
 assert(record.finishTick-record.startTick<=60);assert(record.reach<=.397)
 assert(rows.some(r=>r.record.contact===null)&&rows.some(r=>r.record.contact))
 assert(rows.filter(r=>r.tick<record.contact.tick).every(r=>r.stone===(before.bag.stone??0)&&!r.removed))
 assert.equal(after.bag.stone,(before.bag.stone??0)+3)
 assert(after.removed.includes('-1:0:5'));assert.deepEqual(after.matter,before.matter)
 if(dir)await page.screenshot({path:dir+'/after.jpg',quality:91})
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 console.log('Actual western pickup PASS',JSON.stringify({anchor,before:before.player,record,after:after.player,rows:rows.length}))
}finally{if(dir)writeFileSync(dir+'/proof.json',JSON.stringify({...proof,errors,network},null,2));await browser.close()}

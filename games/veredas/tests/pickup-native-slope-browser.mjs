// Actual normal seed selection, keyboard route, one clicked pin; test ports read-only.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import {mkdirSync,writeFileSync} from 'node:fs'
import {pressControl,walkPosition} from './input.mjs'
const dir=process.env.VEREDAS_PROOF??'dist/pickup-slope-proof', html=process.env.VEREDAS_TEST_HTML??'dist/test-veredas.html'
mkdirSync(dir,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--enable-webgl','--enable-unsafe-swiftshader']})
const cases=[{seed:4174,id:'-1:0:4',kind:'twig',x:-4.814657583497662,z:3.767613203877617},{seed:4175,id:'-1:-1:2',kind:'stone',x:-1.7912541677119076,z:-.21592370945275663}]
const baseline=process.env.VEREDAS_PICKUP_EXPECT==='baseline',reports=[]
try{
 for(const c of cases){
  const page=await browser.newPage({viewport:{width:1366,height:768},offline:true})
  const errors=[],network=[],report={c,errors,network}
  reports.push(report);page.setDefaultTimeout(60000)
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  try{
   const u=pathToFileURL(resolve(html));u.searchParams.set('seed',c.seed);u.searchParams.set('climatology','regional-v1')
   await page.goto(u.href);await page.waitForFunction(()=>window.veredas?.state().player.grounded)
   // Segment the long trusted route: walkPosition budgets 16 pulses per segment.
   await walkPosition(page,0,3,.30)
   if(c.seed===4174)await walkPosition(page,-2.5,3.5,.30)
   await walkPosition(page,c.x,c.z,.20)
   const before=await page.evaluate(()=>veredas.state());report.before=before
   assert.equal(before.seed,c.seed);assert.deepEqual(before.removed,[]);assert.deepEqual(before.bag,{})
   await page.screenshot({path:dir+'/'+c.seed+'-before.jpg'})
   await page.evaluate(id=>{
    window.slopeTrace={rows:[],clicks:0}
    document.addEventListener('click',e=>{if(e.isTrusted&&e.target.closest?.('[data-id]')?.dataset.id===id)slopeTrace.clicks++},true)
    function sample(){const s=veredas.state(),r=veredas.pickupRecord(),f=veredas.pickup()
     if(r?.id===id)slopeTrace.rows.push({tick:s.tick,player:s.player,record:r,frame:f,removed:s.removed.includes(id),bag:s.bag})
     requestAnimationFrame(sample)
    }requestAnimationFrame(sample)
   },c.id)
   await pressControl(page,'[data-id="'+c.id+'"]',60000)
   await page.waitForFunction(id=>veredas.pickupRecord()?.id===id&&veredas.pickupRecord().finishTick!=null,c.id)
   const record=await page.evaluate(()=>veredas.pickupRecord()),after=await page.evaluate(()=>veredas.state()),trace=await page.evaluate(()=>slopeTrace)
   Object.assign(report,{record,after,trace});await page.screenshot({path:dir+'/'+c.seed+'-after.jpg'})
   assert.equal(trace.clicks,1);assert.deepEqual(errors,[]);assert.deepEqual(network,[]);assert.deepEqual(after.matter,before.matter)
   if(baseline&&!record.committed){assert.deepEqual(after.bag,before.bag);assert.deepEqual(after.removed,before.removed);continue}
   assert(record.committed&&record.finishReason==='complete'&&record.contact.event.id===c.id)
   assert.equal(record.finishTick-record.contact.tick,24)
   assert(record.finishTick-record.startTick<=60)
   assert.deepEqual(after.removed,[c.id]);assert.deepEqual(after.bag,{[c.kind]:3})
   const starts=new Set(trace.rows.filter(r=>r.record.startTick!==null).map(r=>r.record.startTick));assert.equal(starts.size,1)
   assert(trace.rows.every(r=>!r.removed||r.tick>=record.contact.tick))
   assert(trace.rows.filter(r=>r.frame&&r.frame.phase>=.12&&r.frame.phase<=.8).every(r=>r.frame.rendered?.error<.002))
   await page.reload();await page.waitForFunction(()=>window.veredas?.state().player.grounded)
   assert.deepEqual((await page.evaluate(()=>veredas.state())).bag,after.bag)
  }finally{await page.close()}
 }
 console.log('Slope native receipts',JSON.stringify(reports.map(r=>({seed:r.c.seed,record:r.record}))))
 if(!baseline)console.log('Native stance retries observed',reports.reduce((n,r)=>n+(r.record?.stanceAttempts??0),0),'(exact CPU repro requires 1 and 2; keyboard route may land differently)')
}finally{writeFileSync(dir+'/receipt.json',JSON.stringify(reports,null,2));await browser.close()}

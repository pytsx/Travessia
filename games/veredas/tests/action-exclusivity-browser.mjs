// Trusted controls exercise single physical authority in both directions.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {pressControl,pressPin,walkPosition,aimReachableWork} from './input.mjs'
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--enable-webgl','--enable-unsafe-swiftshader']})
const page=await browser.newPage({viewport:{width:1366,height:768},offline:true}),errors=[]
page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(90000)
const state=()=>page.evaluate(()=>veredas.state()),click=s=>pressControl(page,s,90000)
async function target(){return (await aimReachableWork(page,'hoe',.65,Math.PI/2)).q}
try{
 await page.goto(pathToFileURL('dist/test-veredas.html').href);await page.waitForFunction(()=>window.veredas?.state().player.grounded)
 for(const id of ['0:0:0','0:0:1'])await pressPin(page,id,90000)
 await click('#inventory');await click('#craft-hoe');await page.keyboard.press('Escape');await click('#hoe');await walkPosition(page,3,3)
 const before=await state(),q=await target()
 await page.keyboard.press('KeyE');await page.waitForFunction(()=>veredas.pickupActive())
 await page.mouse.click(q.x,q.y);assert.equal(await page.evaluate(()=>veredas.workRecord()),null)
 await page.waitForFunction(()=>veredas.pickupRecord()?.finishTick!=null)
 const collect=await page.evaluate(()=>veredas.pickupRecord()),gathered=await state();assert(collect.committed);assert.equal(collect.finishReason,'complete');assert.deepEqual(gathered.matter,before.matter)
 await walkPosition(page,3,3);const q2=await target();await page.mouse.click(q2.x,q2.y)
 await page.waitForFunction(()=>veredas.workRecord()?.startTick!=null&&veredas.workRecord()?.finishTick==null)
 await page.keyboard.press('KeyE');assert.equal(await page.evaluate(()=>veredas.pickupActive()),false)
 assert.deepEqual(await page.evaluate(()=>veredas.pickupRecord()),collect)
 await page.waitForFunction(()=>veredas.workRecord()?.finishTick!=null)
 const work=await page.evaluate(()=>veredas.workRecord()),after=await state();assert(work.committed);assert.equal(after.matter.revision,gathered.matter.revision+1)
 assert.deepEqual(errors,[]);console.log('ACTION EXCLUSIVITY PASS',JSON.stringify({collect,work,before:before.matter.revision,after:after.matter.revision}))
}finally{await browser.close()}

import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright-core'
execFileSync(process.execPath,['tools/build-hand-pose-lab.mjs'],{stdio:'inherit'})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,
 args:process.env.TRAVESSIA_SOFTWARE_GL==='1'?['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']:[]})
try{
 const page=await browser.newPage({offline:true,viewport:{width:1280,height:900}})
 const errors=[],requests=[]
 page.on('pageerror',error=>errors.push(String(error)))
 page.on('console',msg=>{if(msg.type()==='error'||/GL_INVALID|WebGL context lost/i.test(msg.text()))errors.push(msg.text())})
 page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
 await page.goto(pathToFileURL(resolve('dist/hand-pose-lab.html')).href)
 await page.waitForFunction(()=>document.body.dataset.ready==='true')
 const phase=page.locator('#phase'),canvas=page.locator('canvas')
 const at=async value=>{await phase.fill(String(value));await page.waitForFunction(v=>Math.abs(Number(document.body.dataset.phase)-v)<.002,value)}
 const pose0=await canvas.screenshot();await at(.21);const pose1=await canvas.screenshot()
 assert.notDeepEqual(pose0,pose1,'Catalog must actually render distinct authored poses')
 await page.selectOption('#motion','left');await at(.5)
 const left=await canvas.screenshot();assert.notDeepEqual(left,pose1)
 await page.selectOption('#model','woman');await at(.5)
 const female=await canvas.screenshot();assert.notDeepEqual(female,left)
 await page.selectOption('#motion','divina');await at(.31)
 const near=await canvas.screenshot();await at(.70);const directed=await canvas.screenshot()
 assert.notDeepEqual(near,directed,'Game-owned pipeline changes native hand pose')
 await page.click('#play');await page.waitForFunction(()=>Number(document.body.dataset.phase)>.71)
 await page.click('#play');assert.equal(await page.locator('#play').textContent(),'Reproduzir')
 assert.deepEqual(requests,[],'Lab must remain local and offline')
 assert.deepEqual(errors,[])
 console.log('Hand pose lab: offline native Chrome, catalog right/left, both rigs, game pipeline, scrub/play/pause PASS')
}finally{await browser.close()}

import {openStudioWorkspace,studioDrawer,studioPane,studioControl,studioChoose,studioCommand,studioTerrainClick,studioInsert,studioGameDocument,studioSceneDocument} from './studio-workspace-test.mjs'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { readFile } from 'node:fs/promises'
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
 const page=await browser.newPage({offline:true,viewport:{width:1100,height:740}}),errors=[],external=[]
 page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))external.push(r.url())});page.setDefaultTimeout(120000)
 await openStudioWorkspace(page);await page.getByText(/Plano de 64/).waitFor()
 const authored={version:1,world:'travessia-studio',relief:'flat',seed:42,amplitude:3,entities:[{id:1,kind:'actor',x:0,y:0,z:0,scale:1,yaw:0,solid:true,model:'man',action:'idle'}]}
 await page.setInputFiles('#lab-file',{name:'pose.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(authored))});await page.getByText('Mundo carregado.').waitFor()
 const save=async()=>{const [d]=await Promise.all([page.waitForEvent('download'),page.click('#lab-save')]);return JSON.parse(await readFile(await d.path(),'utf8'))}
 const initial=await save();await studioChoose(page,'1');await (await studioControl(page,'#lab-preview-action','inspector')).selectOption('interact')
 const state=()=>page.locator('#lab-pose-status').evaluate(o=>({...o.dataset}))
 await (await studioControl(page,'#lab-run','world')).click();await page.waitForFunction(()=>document.querySelector('#lab-run').textContent==='Pausar')
 await (await studioControl(page,'#lab-pose-preview','inspector')).click();await page.waitForFunction(()=>{const d=document.querySelector('#lab-pose-status').dataset;return d.state==='active'&&Number(d.poseDelta)>.05&&Number(d.progress)>.1})
 const pose=await state();await page.keyboard.down('Space');for(let i=0;i<4;i++)await page.keyboard.down('Space')
 await page.waitForFunction(()=>document.querySelector('#lab-pose-status').dataset.markers==='1');const midpoint=await state();assert.equal(midpoint.tick,pose.tick)
 await page.waitForFunction(()=>document.querySelector('#lab-pose-status').dataset.state==='done');const done=await state();assert.equal(done.markers,'1');assert.equal(done.tick,pose.tick);assert.equal(Number(done.restoreError),0)
 // Prior running state returns, yet repeated physically held Space cannot toggle.
 assert.equal(await page.locator('#lab-run').textContent(),'Pausar');await page.keyboard.down('Space');assert.equal(await page.locator('#lab-run').textContent(),'Pausar');await page.keyboard.up('Space')
 await (await studioControl(page,'#lab-run','world')).click();assert.deepEqual(await save(),initial)
 await (await studioControl(page,'#lab-pose-preview','inspector')).click();await page.waitForFunction(()=>document.querySelector('#lab-pose-status').dataset.state==='active');await page.keyboard.press('Escape');await page.waitForFunction(()=>document.querySelector('#lab-pose-status').dataset.state==='cancelled');assert.equal(Number((await state()).restoreError),0)
 assert.deepEqual(await save(),initial);assert.deepEqual(errors,[]);assert.deepEqual(external,[])
 console.log('Studio native presentation: actual pose, midpoint, frozen tick, restore/cancel, held input and unchanged document',JSON.stringify({pose,midpoint,done}))
}finally{await browser.close()}

import {openStudioWorkspace,studioDrawer,studioPane,studioControl,studioChoose,studioCommand,studioTerrainClick,studioInsert,studioGameDocument,studioSceneDocument} from './studio-workspace-test.mjs'
// Real authoring, offline save/reopen/export and playable scene; no simulated
// UI or unrelated game imports. Native shader compilation must remain clean.
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {readFile,copyFile} from 'node:fs/promises'
import {resolve} from 'node:path'
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-webgl','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
try{
 const context=await browser.newContext({offline:true,viewport:{width:1280,height:800},acceptDownloads:true})
 const errors=[],watch=page=>{page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});return page}
 const page=watch(await context.newPage());page.setDefaultTimeout(90000)
 await openStudioWorkspace(page)
 await page.locator('#lab-status').getByText(/Plano de 64/).waitFor()
 const snapshot=()=>page.evaluate(()=>__studioVegetationTest.snapshot())
 const species=['tree_small_02','shrub_02','grass_bermuda_01','rock_07']
 for(const [i,id] of species.entries()){
   await studioInsert(page,id,(550+65*i)/1280,.54)
   await page.waitForFunction(n=>__studioVegetationTest.snapshot().objects.length===n,i+1)
   assert.equal(await page.locator('#lab-solid').isDisabled(),true)
 }
 await studioPane(page,'world')
 await (await studioControl(page,'#lab-env-mode','world')).waitFor()
 await page.selectOption('#lab-env-mode','outdoor')
 await page.selectOption('#lab-env-weather','clear')
 await page.selectOption('#lab-env-surface','forest')
 await page.waitForFunction(()=>{const env=document.querySelector('#lab-canvas').__studioEnvironmentTest();return env.surface==='forest'&&env.texture})
 await page.waitForFunction(()=>__studioVegetationTest.snapshot().catalogueTime>0)
 const clear=await snapshot()
 assert.equal(clear.catalogueStrength,1)
 if(process.env.STUDIO_CATALOGUE_SCREENSHOT)await page.screenshot({path:process.env.STUDIO_CATALOGUE_SCREENSHOT})
 await page.selectOption('#lab-env-weather','storm')
 await page.waitForFunction(()=>__studioVegetationTest.snapshot().catalogueStrength>1.4)
 const planted=await snapshot()
 assert.deepEqual(planted.objects.map(v=>v.weighted),[2,1,1,0])
 assert.ok(planted.objects.every(v=>v.asset&&v.lod>=0))
 assert.equal(planted.gl,0)
 const [download]=await Promise.all([page.waitForEvent('download'),page.click('#lab-save')])
 const saved=await readFile(await download.path(),'utf8'),doc=JSON.parse(saved)
 assert.deepEqual(doc.entities.map(e=>e.asset),species)
 assert.ok(doc.entities.every(e=>e.kind==='vegetation'&&!e.solid))
 assert.deepEqual(doc.models,{})
 assert.equal(doc.environment.mode,'outdoor')
 assert.equal(doc.environment.weather,'storm')
 assert.equal(doc.environment.surface,'forest')
 // Re-open same real document; stable IDs and catalogue-only assets decode
 // offline without an injected GLB or file path.
 await page.setInputFiles('#lab-file',{name:'catalogue-world.json',mimeType:'application/json',buffer:Buffer.from(saved)})
 await page.locator('#lab-status').getByText('Mundo carregado.').waitFor()
 assert.deepEqual((await snapshot()).objects.map(v=>v.weighted),[2,1,1,0])
 await (await studioControl(page,'#lab-run','world')).click()
 await page.waitForFunction(t=>__studioVegetationTest.snapshot().time>t+.6,planted.time)
 await (await studioControl(page,'#lab-run','world')).click()
 const after=await snapshot()
 assert.equal(after.gl,0)
 assert.ok(after.time>planted.time)
 assert.ok(after.catalogueStrength>1.4&&after.catalogueTime>planted.catalogueTime)
 const [html]=await Promise.all([page.waitForEvent('download'),page.click('#lab-publish')])
 const filename=resolve('dist/test-catalogue-world.html')
 await copyFile(await html.path(),filename)
 const published=watch(await context.newPage());published.setDefaultTimeout(90000)
 await published.goto(pathToFileURL(filename).href,{waitUntil:'domcontentloaded'})
 await published.waitForFunction(()=>window.__studioVegetationTest?.snapshot().objects.length===4)
 const reopened=await published.evaluate(()=>__studioVegetationTest.snapshot())
 assert.deepEqual(reopened.objects.map(v=>v.weighted),[2,1,1,0])
 assert.equal(reopened.gl,0)
 await published.getByText('Controle o jogador da Travessia dentro deste mundo.').waitFor()
 await published.waitForFunction(()=>__studioVegetationTest.snapshot().catalogueStrength>1.4)
 assert.equal(await published.locator('#lab-canvas').evaluate(c=>c.__studioEnvironmentTest().surface),'forest')
 assert.equal(await published.locator('#lab-canvas').evaluate(c=>c.__studioEnvironmentTest().texture),true)
 assert.deepEqual(errors,[])
 console.log('Actual offline catalogue authoring, save/re-open and HTML world',JSON.stringify({planted,after,reopened}))
}finally{await browser.close()}

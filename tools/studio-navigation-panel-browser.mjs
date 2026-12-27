import {build} from 'esbuild'
import {chromium} from 'playwright-core'
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
const dir=await mkdtemp(join(tmpdir(),'travessia-native-nav-'))
let browser
try{
 const {outputFiles}=await build({entryPoints:['tests/fixtures/studio-navigation-panel.js'],bundle:true,format:'esm',platform:'browser',target:'es2022',write:false,minify:true})
 const css=await readFile('studio/lab.css','utf8')
 const file=join(dir,'index.html')
 await writeFile(file,'<!DOCTYPE html><meta charset="UTF-8"><style>'+css+'</style><div id="tools" class="studio-panel"></div><output id="ready"></output><output id="count">0</output><button id="undo">Desfazer</button><button id="redo">Refazer</button><button id="save">Salvar JSON</button><button id="reopen">Reabrir JSON</button><button id="remove-wall">Remover obstáculos autorados</button><textarea id="json"></textarea><script type="module">'+outputFiles[0].text.replace(/<\/script/gi,'<\\/script')+'</script>')
 browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--disable-gpu','--disable-dev-shm-usage']})
 const page=await browser.newPage({offline:true,viewport:{width:1000,height:800}})
 const errors=[],requests=[]
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
 await page.goto(pathToFileURL(file).href,{waitUntil:'domcontentloaded'})
 await page.getByText('Native navigation fixture ready').waitFor()
 await page.getByText('Navegação e percepção').click()
 await page.check('#lab-nav-enabled')
 await page.click('#lab-nav-calculate')
 await page.waitForFunction(()=>document.querySelector('#lab-nav-result').dataset.state==='ready')
 const route=await page.locator('#lab-nav-result').evaluate(o=>({...o.dataset,text:o.value}))
 assert.equal(route.blocked,'true');assert.equal(route.staticSolids,'4');assert.ok(Number(route.distance)>20);assert.equal(Number(route.points),6)
 assert.equal(await page.locator('#count').inputValue().catch(()=>page.locator('#count').textContent()),'7')
 await page.click('#lab-nav-observe')
 assert.equal(await page.locator('#lab-nav-observation').getAttribute('data-mode'),'idle')
 const input=page.locator('#lab-nav-end-x')
 await input.fill('-4');await input.press('Tab')
 assert.equal(await page.locator('#lab-nav-result').getAttribute('data-state'),'invalidated')
 await page.click('#lab-nav-calculate')
 await page.waitForFunction(()=>document.querySelector('#lab-nav-result').dataset.state==='ready')
 assert.equal(await page.locator('#lab-nav-result').getAttribute('data-blocked'),'false')
 await page.click('#lab-nav-observe')
 assert.equal(await page.locator('#lab-nav-observation').getAttribute('data-mode'),'track')
 assert.deepEqual(JSON.parse(await page.locator('#lab-nav-observation').getAttribute('data-point')),{x:-4,z:0})
 await page.click('#undo')
 assert.equal(await input.inputValue(),'8')
 await page.click('#lab-nav-calculate');await page.waitForFunction(()=>document.querySelector('#lab-nav-result').dataset.state==='ready')
 assert.equal(await page.locator('#lab-nav-result').getAttribute('data-blocked'),'true')
 await page.click('#save')
 const saved=JSON.parse(await page.locator('#json').inputValue());assert.equal(saved.navigation.end.x,8);assert.equal(saved.entities.length,4)
 await page.click('#remove-wall');await page.click('#lab-nav-calculate');await page.waitForFunction(()=>document.querySelector('#lab-nav-result').dataset.state==='ready')
 assert.equal(await page.locator('#lab-nav-result').getAttribute('data-blocked'),'false')
 await page.click('#reopen');await page.click('#lab-nav-calculate');await page.waitForFunction(()=>document.querySelector('#lab-nav-result').dataset.state==='ready')
 assert.equal(await page.locator('#lab-nav-result').getAttribute('data-blocked'),'true')
 assert.equal(await page.locator('#lab-nav-result').getAttribute('data-points'),'6')
 await page.uncheck('#lab-nav-enabled');assert.equal(await page.locator('#lab-nav-result').getAttribute('data-state'),'disabled')
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
 console.log('Standalone native Studio navigation UI fixture PASS',JSON.stringify({route,network:requests.length,errors:errors.length,embeddedBytes:outputFiles[0].contents.length}))
}finally{await browser?.close();await rm(dir,{recursive:true,force:true})}

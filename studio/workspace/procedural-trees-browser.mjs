// Real production Studio catalog, authoring insertion, save/reopen/export.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {readFile,mkdir} from 'node:fs/promises'
import {blank} from '../world.js'
import {environmentDefaults} from '../environment.js'
import {proceduralTreeVariants} from '@travessia/engine/procedural-trees'
import {traceFramebuffers,framebufferCheckpoint} from './framebuffer-trace.mjs'
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const out=process.env.TREE_PROOF_DIR??'dist/procedural-tree-proof',errors=[],network=[];await mkdir(out,{recursive:true})
async function open(path){const p=await browser.newPage({viewport:{width:1366,height:768},offline:true,acceptDownloads:true});p.setDefaultTimeout(120000);await traceFramebuffers(p,path);p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())});await p.goto(pathToFileURL(path).href);return p}
const download=async(p,id)=>(await Promise.all([p.waitForEvent('download'),p.click('#'+id)]))[0],save=async p=>JSON.parse(await readFile(await(await download(p,'lab-save')).path(),'utf8'))
async function load(p,data){await p.setInputFiles('#lab-file',{name:'sylva.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});await p.waitForFunction(()=>document.querySelector('#lab-status').textContent==='Mundo carregado.'||document.querySelector('#lab-status').hasAttribute('data-error'));assert.equal(await p.locator('#lab-status').getAttribute('data-error'),null)}
const ids=Object.keys(proceduralTreeVariants)
try{
 const page=await open('dist/studio.html');await page.waitForSelector('#ws:not([inert])');await page.click('#ws-panels')
 const entities=['tree_small_02',...ids.slice(0,3)].map((asset,i)=>({id:i+1,kind:'vegetation',asset,x:(i%2)*7-3.5,z:Math.floor(i/2)*7-5,y:0,yaw:i*31,scale:1,solid:false}))
 await load(page,{...blank(),entities,environment:{...environmentDefaults,mode:'outdoor',surface:'forest',hour:15,weather:'clear',hdr:true}})
 await page.click('#ws-content');await page.selectOption('#ws-filter','Natureza');await page.fill('#ws-find','Carvalho');assert.equal(await page.locator('[data-insert^="forest_oak_"]').count(),4);assert.deepEqual(await page.locator('[data-insert^="forest_oak_"] span').allTextContents(),Object.values(proceduralTreeVariants).map(v=>v.label))
 await page.locator('[data-insert="'+ids[3]+'"]').click();await page.waitForFunction(()=>document.querySelector('#lab-status').textContent.includes('Clique no terreno'))
 await page.locator('#lab-canvas').click({position:{x:550,y:325}})
 await page.waitForFunction(()=>document.querySelectorAll('#ws-list [data-entity]').length===5)
 let doc=await save(page);assert.equal(doc.entities.at(-1).asset,ids[3]);assert.ok(doc.entities.every(e=>e.solid===false));assert.equal(Object.keys(doc.models).length,0)
 console.log('native catalogue insertion + save PASS');await page.click('[data-entity="4"]');await page.click('#ws-focus');await framebufferCheckpoint(page,'tree-close');await page.screenshot({path:out+'/01-carvalho-close.png'})
 await page.click('#ws-world');if(!await page.locator('#lab-env-mode').isVisible())await page.getByText('Ambiente e iluminação',{exact:true}).click()
 await page.selectOption('#lab-env-weather','storm');await page.waitForFunction(()=>document.querySelector('#lab-status').textContent==='Mundo editado. Simulação pronta para repetir o teste.');doc=await save(page);assert.equal(doc.environment.weather,'storm')
 await framebufferCheckpoint(page,'tree-storm');await page.screenshot({path:out+'/02-carvalho-tempestade.png'})
 await load(page,doc);assert.deepEqual(await save(page),doc)
 const file=out+'/bosque.html';await(await download(page,'lab-publish')).saveAs(file);await page.close();const play=await open(file);await play.waitForFunction(()=>document.querySelector('#lab-player-position')?.value.includes('X'));assert.deepEqual(await play.evaluate(()=>JSON.parse(document.getElementById('travessia-world').textContent)),doc);await framebufferCheckpoint(play,'tree-export');await play.screenshot({path:out+'/03-bosque-export.png'});assert.deepEqual(errors,[]);assert.deepEqual(network,[]);await play.close();console.log('Studio production: 4 procedural variants, native insertion, storm, JSON roundtrip, offline Play PASS')
}finally{await browser.close()}

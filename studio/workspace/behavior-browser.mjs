// Real production controls and exported runtime, no injected behavior/test hooks.
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {readFile,mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {blank} from '../world.js'
const dir=await mkdtemp(join(tmpdir(),'studio-behavior-')),errors=[],requests=[]
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,timeout:180000,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
async function open(file){const page=await browser.newPage({offline:true,acceptDownloads:true,viewport:{width:1440,height:900}});page.setDefaultTimeout(30000);page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())});page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())});await page.goto(pathToFileURL(file).href);return page}
const download=async(page,id)=>(await Promise.all([page.waitForEvent('download'),page.click(id)]))[0]
const save=async(page,id='#lab-save')=>JSON.parse(await readFile(await (await download(page,id)).path(),'utf8'))
const change=async(page,id,value)=>{await page.fill(id,String(value));await page.press(id,'Tab')}
async function load(page,doc){await page.setInputFiles('#lab-file',{name:'mundo.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});await page.waitForFunction(()=>document.querySelector('#lab-status').textContent==='Mundo carregado.')}
async function exercise(page,kind){
  await page.waitForFunction(()=>/#[1] · vigia \/ track → dance · transicao-1 @\d+/.test(document.querySelector('#lab-performance').value)&&document.querySelector('#lab-performance').value.includes('#2 · rest / idle → idle'))
  const receipt=await page.locator('#lab-performance').textContent();assert.match(receipt,/transicao-1 @\d+/);await page.screenshot({path:'dist/behavior-authoring-'+kind+'-active.png'})
  await page.focus('#lab-canvas');await page.keyboard.down('KeyS')
  try{await page.waitForFunction(()=>document.querySelector('#lab-performance').value.includes('#1 · rest / idle → idle')&&document.querySelector('#lab-performance').value.includes('transicao-2 @'),{},{timeout:30000})}finally{await page.keyboard.up('KeyS')}
  return receipt
}
try{
 const page=await open('dist/studio.html');await page.waitForSelector('#ws:not([inert])');await page.click('#ws-panels')
 const actor={id:1,kind:'actor',solid:true,x:0,y:0,z:3,yaw:180,scale:1},initial={...blank(),entities:[actor,{...actor,id:2,x:18,model:'woman'}]}
 await load(page,initial)
 await page.locator('#ws-project-files button',{hasText:'Comportamento'}).click();await page.waitForSelector('#ws[data-document=behavior] #behavior-graph')
 await page.click('#behavior-properties details summary');await change(page,'#behavior-sense-range',6);await change(page,'#behavior-sense-memory',.2)
 await page.click('#behavior-states [data-state=alert]');await page.click('#behavior-add-state');await change(page,'#behavior-state-id','vigia');await page.selectOption('#behavior-state-pose',['dance']);await change(page,'#behavior-state-hold',8)
 await page.click('#behavior-add-edge');await page.click('#behavior-edges [data-edge=transicao-1]');await change(page,'#behavior-edge-priority',8);await change(page,'#behavior-edge-after',30)
 // Add and remove an actual typed condition, then preserve the native transition.
 await page.click('#behavior-add-condition');await page.selectOption('#behavior-condition-1-fact','grounded');await page.selectOption('#behavior-condition-1-value','true');await page.click('#behavior-condition-1-remove')
 const graph=await save(page,'#behavior-save');assert.equal(graph.states.length,3);assert.equal(graph.transitions.length,4);assert.equal(graph.states.at(-1).id,'vigia');assert.equal(graph.states.at(-1).action.capabilities[0],'dance')
 await page.click('#ws-animation-inspector [data-editor-type=behavior] > details:last-child summary');const bad=structuredClone(graph);bad.transitions[0].to='absente';await page.fill('#behavior-json',JSON.stringify(bad));await page.click('#behavior-apply');await page.waitForSelector('#behavior-status[data-error]');assert.deepEqual(await save(page,'#behavior-save'),graph)
 await page.fill('#behavior-key','vigia');await page.click('#behavior-store');await page.waitForFunction(()=>document.querySelector('#behavior-status').textContent.includes('Salva no projeto'))
 await page.click('#ws-animation-inspector [data-editor-type=behavior] > details:last-child summary');await page.click('#behavior-edges [data-edge=transicao-1]');await page.screenshot({path:'dist/behavior-authoring-graph.png'});await page.click('#behavior-return');await page.waitForSelector('#ws:not([data-document])')
 await page.click('#recipe-library summary');await page.selectOption('#recipe-key','vigia');await page.selectOption('#recipe-target','1');await page.click('#recipe-bind');await page.selectOption('#recipe-target','2');await page.click('#recipe-bind')
 const world=await save(page);assert.deepEqual(world.studioRecipes.items[0].data,graph);assert.equal(world.studioRecipes.links.length,2)
 await load(page,world);assert.deepEqual(await save(page),world)
 await page.locator('#ws-project-files button',{hasText:'vigia'}).click();assert.deepEqual(await save(page,'#behavior-save'),graph);await page.click('#behavior-return')
 const html=join(dir,'jogo.html');await (await download(page,'#lab-publish')).saveAs(html)
 await page.click('#lab-play');await page.waitForSelector('#ws[data-play]');const a=await exercise(page,'preview');await page.screenshot({path:'dist/behavior-authoring-preview.png'});await page.keyboard.press('Escape');await page.waitForSelector('#ws:not([data-play])');assert.deepEqual(await save(page),world);await page.close()
 const offline=await open(html);await offline.waitForSelector('#lab-player-position');assert.equal(await offline.locator('#ws').count(),0);assert.deepEqual(await offline.locator('#travessia-world').evaluate(e=>JSON.parse(e.textContent)),world);const b=await exercise(offline,'offline');await offline.screenshot({path:'dist/behavior-authoring-offline.png'});await offline.close()
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);console.log('native graph edit, invalid rejection, independent actors, LOS/memory return and exact offline world OK',a,b)
}finally{console.log({errors,requests});await browser.close();await rm(dir,{recursive:true,force:true})}

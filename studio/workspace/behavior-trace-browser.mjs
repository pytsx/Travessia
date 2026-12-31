// Real ordinary Studio + published runtime. No simulation/test hooks.
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {resolve,join} from 'node:path'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {blank} from '../world.js'
import {saveRecipe,bindRecipe} from '../authoring/library.js'
import {postureRecipe} from '../authoring/behavior.js'

const dir=resolve(process.env.PROOF_DIR??'dist/behavior-trace-proof')
await mkdir(dir,{recursive:true})
const errors=[],requests=[],receipt={}
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,timeout:180000,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
async function open(file){
  const page=await browser.newPage({offline:true,acceptDownloads:true,viewport:{width:1440,height:900}})
  page.setDefaultTimeout(30000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())})
  page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
  await page.goto(pathToFileURL(resolve(file)).href)
  return page
}
const download=async(page,id)=>(await Promise.all([page.waitForEvent('download'),page.click(id)]))[0]
const save=async(page)=>JSON.parse(await readFile(await (await download(page,'#lab-save')).path(),'utf8'))
async function load(page,doc){await page.setInputFiles('#lab-file',{name:'trace-world.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});await page.waitForFunction(()=>document.querySelector('#lab-status').textContent==='Mundo carregado.')}
const text=async(page,id)=>page.locator(id).textContent()
const mode=async(page,status)=>page.waitForFunction(status=>document.querySelector('#lab-performance').value.includes(status),status)
async function inspect(page,id){
  await page.selectOption('#lab-behavior-trace-actor',String(id))
  await page.click('#lab-behavior-trace-capture')
  return {status:await text(page,'#lab-behavior-trace-status'),rows:await text(page,'#lab-behavior-trace-rows')}
}
async function pause(page){
  await page.click('#ws-pause')
  await page.waitForFunction(()=>!document.querySelector('#ws-behavior-trace').disabled)
  await page.click('#ws-behavior-trace')
  await page.waitForSelector('#ws-console-page:not([hidden])')
  if(!await page.locator('#lab-behavior-trace').evaluate(e=>e.open))await page.locator('#lab-behavior-trace summary').click()
}
async function resume(page){
  await page.click('#ws-pause')
  await page.waitForFunction(()=>document.querySelector('#ws-behavior-trace').disabled&&document.querySelector('#ws-drawer').hidden)
  await page.focus('#lab-canvas')
}
try{
  const page=await open('dist/studio.html')
  await page.waitForSelector('#ws:not([inert])');await page.click('#ws-panels')
  const initial=blank(),actor={id:1,kind:'actor',solid:true,x:0,y:0,z:3,yaw:180,scale:1}
  initial.entities.push(actor,{...actor,id:2,x:18,model:'woman'})
  saveRecipe(initial,'behavior','vigia',postureRecipe({range:6,halfAngle:1.35,memory:5,hold:0,priority:1,rest:'idle',alert:'talk'}))
  for(const id of [1,2])bindRecipe(initial,'vigia',id)
  await load(page,initial)
  const authored=await save(page)
  await page.click('#ws-timeline')
  await page.waitForSelector('#ws-timeline-page:not([hidden])')
  await page.click('#lab-play')
  await page.waitForSelector('#ws[data-play]')
  await mode(page,'#1 · alert / track')
  assert.equal(await page.locator('#ws-behavior-trace').isDisabled(),true)
  await pause(page)
  receipt.track=await inspect(page,1)
  assert.match(receipt.track.rows,/visão atual/)
  assert.match(receipt.track.rows,/Memória · vision \/ player/)
  assert.match(receipt.track.rows,/rest → alert/)
  const repeated=await inspect(page,1);assert.deepEqual(repeated,receipt.track)
  receipt.other=await inspect(page,2);assert.match(receipt.other.rows,/sem pista/);assert.doesNotMatch(receipt.other.rows,/Memória ·/)
  await inspect(page,1)
  await page.screenshot({path:join(dir,'trace-track.png')})
  if(process.env.TRACE_SCREENSHOT_ONLY==='1'){
    const bounds=await page.locator('#lab-behavior-trace-rows').evaluate(rows=>{
      const drawer=document.querySelector('#ws-drawer').getBoundingClientRect()
      return [...rows.querySelectorAll('dd')].slice(0,3).map(e=>{const r=e.getBoundingClientRect();return {text:e.textContent,within:r.top>=drawer.top&&r.bottom<=drawer.bottom}})
    })
    assert.ok(bounds.every(b=>b.within),'state/perception/evidence must fit the default drawer')
    receipt.visibleDefaultDrawer=bounds
    await page.locator('#lab-behavior-trace-rows dd').filter({hasText:'idade'}).scrollIntoViewIfNeeded()
    await page.screenshot({path:join(dir,'trace-evidence.png')})
    await page.close()
  }else{

  await resume(page)
  await page.keyboard.down('KeyS')
  try{await mode(page,'#1 · alert / investigate')}finally{await page.keyboard.up('KeyS')}
  await pause(page)
  // The details remains open across temporary drawer visibility, never reset it.
  if(!await page.locator('#lab-behavior-trace').evaluate(e=>e.open))await page.click('#lab-behavior-trace summary')
  receipt.memory=await inspect(page,1)
  assert.match(receipt.memory.rows,/última pista/);assert.match(receipt.memory.rows,/Memória · vision \/ player/)
  await page.screenshot({path:join(dir,'trace-memory.png')})
  await resume(page)
  await mode(page,'#1 · rest / idle')
  await pause(page)
  if(!await page.locator('#lab-behavior-trace').evaluate(e=>e.open))await page.click('#lab-behavior-trace summary')
  receipt.expired=await inspect(page,1)
  assert.match(receipt.expired.rows,/sem pista/);assert.doesNotMatch(receipt.expired.rows,/Memória ·/)
  assert.match(receipt.expired.rows,/alert → rest/)
  await page.click('#ws-stop')
  await page.waitForSelector('#ws:not([data-play])')
  await page.waitForSelector('#ws-timeline-page:not([hidden])')
  assert.deepEqual(await save(page),authored)
  await load(page,authored);assert.deepEqual(await save(page),authored)
  const html=join(dir,'trace-world.html')
  await (await download(page,'#lab-publish')).saveAs(html)
  await page.close()
  const offline=await open(html)
  await offline.waitForSelector('#lab-player-position:not([hidden])')
  assert.equal(await offline.locator('#ws-behavior-trace,#lab-behavior-trace').count(),0)
  assert.deepEqual(await offline.locator('#travessia-world').evaluate(e=>JSON.parse(e.textContent)),authored)
  await mode(offline,'#1 · alert / track')
  await offline.close()
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
  receipt.exportHasInspector=false;receipt.authoredUnchanged=true;receipt.layoutRestored=true
  }
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
  await writeFile(join(dir,'receipt.json'),JSON.stringify({...receipt,errors,requests},null,2)+'\n')
  console.log(process.env.TRACE_SCREENSHOT_ONLY==='1'?'Native paused inspector compact presentation and visible default drawer PASS':'Native paused inspector, exact repeated tick, two independent actors, actual LOS memory expiry, layout/save/reopen and offline no inspector PASS',receipt)
}finally{console.log({errors,requests});await browser.close()}

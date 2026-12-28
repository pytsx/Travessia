// Private native proof plan. Run only in an authorized browser slot on the
// ordinary production Studio and the actual exported document, no test hooks.
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {resolve,join} from 'node:path'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {blank} from '../world.js'
import {saveRecipe} from '../authoring/library.js'
import hands from '../../engine/examples/hand-sequence.json' with {type:'json'}
import ember from '../vfx/ember.json' with {type:'json'}

const dir=resolve(process.env.PROOF_DIR??'dist/tool-target-resource-proof')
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
async function load(page,doc){await page.setInputFiles('#lab-file',{name:'tool-resource.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});await page.waitForFunction(()=>document.querySelector('#lab-status').textContent==='Mundo carregado.')}
const change=async(page,id,value)=>{await page.fill(id,String(value));await page.press(id,'Tab')}
const details=async(page,id)=>{if(!await page.locator(id).evaluate(el=>el.open))await page.click(id+' > summary')}
const hud=async(page,value)=>page.waitForFunction(value=>document.querySelector('#lab-performance').value.includes(value),value)
async function exercise(page,name){
  await page.waitForSelector('#lab-player-position:not([hidden])')
  await hud(page,'alvo #7 · energia 10 pt')
  await page.focus('#lab-canvas')
  await page.keyboard.down('KeyF')
  try{
    // A repeated trusted KeyF while down cannot create another action edge.
    await page.keyboard.down('KeyF')
    await hud(page,'alvo #7 · energia 0 pt')
  }finally{await page.keyboard.up('KeyF')}
  await hud(page,'24 m/s')
  const accepted=await page.locator('#lab-performance').textContent()
  assert.match(accepted,/saldo 100.*alvo #7 · energia 0 pt/)
  await page.screenshot({path:join(dir,name+'-accepted.png')})
  await hud(page,'recarga 0')
  await page.keyboard.press('KeyF')
  await hud(page,'Saldo insuficiente no alvo ou limite da sessão')
  const denied=await page.locator('#lab-performance').textContent()
  assert.match(denied,/saldo 100.*alvo #7 · energia 0 pt/)
  return {accepted,denied}
}
try{
  const page=await open('dist/studio.html');await page.waitForSelector('#ws:not([inert])')
  const initial=blank()
  initial.entities.push({id:7,kind:'ball',x:1.3,y:0,z:6.6,yaw:0,scale:1,solid:true})
  saveRecipe(initial,'hands','gesture',hands);saveRecipe(initial,'vfx','effect',ember)
  await load(page,initial)
  await page.click('#ws-inspector')
  await details(page,'#recipe-action')
  await page.selectOption('#recipe-hands','gesture')
  await page.selectOption('#recipe-vfx','effect')
  await page.selectOption('#recipe-tool','7')
  await change(page,'#recipe-charge',12)
  await change(page,'#recipe-recovery',12)
  await change(page,'#recipe-cooldown',24)
  await details(page,'#recipe-attributes')
  await page.check('#recipe-target-charge')
  await change(page,'#recipe-target-initial',10)
  await change(page,'#recipe-target-cost',10)
  await page.click('#recipe-apply')
  const authored=await save(page)
  assert.equal(authored.studioRecipes.performance.version,2)
  assert.deepEqual(authored.studioRecipes.performance.toolCharge,{initial:10,cost:10})
  await change(page,'#recipe-target-cost',0)
  await page.click('#recipe-apply')
  await page.waitForSelector('#lab-recipes output[data-error]')
  assert.deepEqual(await save(page),authored)
  // History only contains the actual valid authoring operation.
  await page.click('#lab-undo')
  assert.equal((await save(page)).studioRecipes.performance,undefined)
  await page.click('#lab-redo')
  assert.deepEqual(await save(page),authored)
  await load(page,authored)
  assert.deepEqual(await save(page),authored)
  await page.screenshot({path:join(dir,'authoring.png')})
  await page.click('#lab-play')
  receipt.editor=await exercise(page,'editor')
  await page.keyboard.press('Escape');await page.waitForSelector('#ws:not([data-play])')
  assert.deepEqual(await save(page),authored)
  const html=join(dir,'tool-resource.html')
  await (await download(page,'#lab-publish')).saveAs(html)
  await page.close()
  const offline=await open(html)
  assert.deepEqual(await offline.locator('#travessia-world').evaluate(e=>JSON.parse(e.textContent)),authored)
  receipt.offline=await exercise(offline,'offline')
  await offline.close()
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
  receipt.authoredUnchanged=true
  await writeFile(join(dir,'receipt.json'),JSON.stringify({...receipt,errors,requests},null,2)+'\n')
  console.log('Native target resource author/save/reopen, actual F accepted once, depletion denies fresh edge, offline parity PASS',receipt)
}finally{console.log({errors,requests});await browser.close()}

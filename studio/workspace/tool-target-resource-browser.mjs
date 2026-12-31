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
import {newNativeAudioPage} from '../../tools/native-browser-audio.mjs'

const dir=resolve(process.env.PROOF_DIR??'dist/tool-target-resource-proof')
await mkdir(dir,{recursive:true})
const errors=[],requests=[],receipt={}
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,timeout:180000,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
async function open(file){
  const page=await newNativeAudioPage(browser,{offline:true,acceptDownloads:true,viewport:{width:1440,height:900}})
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
const audio=page=>page.locator('#lab-audio-runtime').evaluate(el=>({...el.dataset}))
const emitted=(page,count)=>page.waitForFunction(count=>document.querySelector('#lab-audio-runtime').dataset.emitted===String(count),count)
async function enable(page){
  await page.locator('#lab-audio-enable').focus();await page.keyboard.press('Enter')
  await page.waitForFunction(()=>document.querySelector('#lab-audio-runtime').dataset.enabled==='true')
  await page.focus('#lab-canvas')
}
async function exercise(page,name,{sphere=false,cancel=false}={}){
  await page.waitForSelector('#lab-player-position:not([hidden])')
  await hud(page,'alvo #7 · energia 20 pt')
  await enable(page)
  const records={}
  if(cancel){
    await page.keyboard.down('KeyF')
    await page.keyboard.press('Tab')
    await page.keyboard.up('KeyF')
    await page.waitForFunction(()=>document.activeElement!==document.querySelector('#lab-canvas'))
    await page.waitForFunction(()=>/Cancelada|Recusada/.test(document.querySelector('#lab-performance').value))
    assert.equal((await audio(page)).emitted,'0')
    assert.match(await page.locator('#lab-performance').textContent(),/saldo 100.*alvo #7 · energia 20 pt/)
    records.cancelled=await page.locator('#lab-performance').textContent()
    await page.focus('#lab-canvas')
  }
  await page.screenshot({path:join(dir,name+'-before.png')})
  await page.keyboard.down('KeyF')
  try{
    await page.keyboard.down('KeyF') // genuine repeat while held
    await hud(page,'alvo #7 · energia 10 pt')
  }finally{await page.keyboard.up('KeyF')}
  await emitted(page,1)
  await hud(page,'24 m/s')
  records.first=await page.locator('#lab-performance').textContent()
  assert.match(records.first,/saldo 100.*alvo #7 · energia 10 pt/)
  if(sphere){
    // The sphere retains its native momentum. Follow it using real player
    // input and resolved player coordinates; do not move the authored body.
    await page.focus('#lab-canvas');await page.keyboard.down('KeyW')
    try{await page.waitForFunction(()=>Number(document.querySelector('#lab-player-motion').dataset.z)<=5.9)}finally{await page.keyboard.up('KeyW')}
  }
  await page.waitForFunction(()=>{const t=document.querySelector('#lab-performance').value;return t.includes('recarga 0')&&t.includes('Pronto')})
  await page.focus('#lab-canvas')
  await page.keyboard.press('KeyF')
  await hud(page,'alvo #7 · energia 0 pt')
  await emitted(page,2)
  records.second=await page.locator('#lab-performance').textContent()
  assert.match(records.second,/saldo 100.*alvo #7 · energia 0 pt/)
  await page.screenshot({path:join(dir,name+'-accepted.png')})
  // Wait for the original modifier to genuinely expire; a depleted fresh
  // request may not create another physical receipt or renew the modifier.
  await page.waitForFunction(()=>{const t=document.querySelector('#lab-performance').value;return t.includes('recarga 0')&&t.includes('18 m/s')&&t.includes('Pronto')})
  await page.focus('#lab-canvas');await page.keyboard.press('KeyF')
  await hud(page,'Saldo insuficiente no alvo ou limite da sessão')
  records.denied=await page.locator('#lab-performance').textContent()
  assert.match(records.denied,/saldo 100.*18 m\/s.*recarga 0.*alvo #7 · energia 0 pt/)
  assert.equal((await audio(page)).emitted,'2')
  records.acceptedPhysicalAudioReceipts=2
  await page.screenshot({path:join(dir,name+'-denied.png')})
  return records
}
try{
  const page=await open('dist/studio.html');await page.waitForSelector('#ws:not([inert])');await page.click('#ws-panels')
  const initial=blank()
  initial.entities.push({id:7,kind:'block',x:0,y:0,z:5.75,yaw:0,scale:1,solid:true,dynamic:true})
  // Existing nonmusical push cue gives an independently observable count of
  // native physical acceptance, not a fabricated marker or input counter.
  initial.audio={version:1,cues:[{id:'push-signal',asset:'noise',category:'effects',priority:2,gain:.35,rate:1,reference:4,cutoff:4000,loop:false,anchor:'world',offset:0,duration:.12}],emitters:[{id:'push-emitter',cue:'push-signal',trigger:'push',target:'7',position:{x:0,y:0,z:5.75}}]}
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
  await change(page,'#recipe-target-initial',20)
  await change(page,'#recipe-target-cost',10)
  await page.click('#recipe-apply')
  const authored=await save(page)
  assert.equal(authored.studioRecipes.performance.version,2)
  assert.deepEqual(authored.studioRecipes.performance.toolCharge,{initial:20,cost:10})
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
  receipt.editor=await exercise(page,'editor-block',{cancel:true})
  await page.keyboard.press('Escape');await page.waitForSelector('#ws:not([data-play])')
  assert.deepEqual(await save(page),authored)
  const legacy=structuredClone(authored);legacy.studioRecipes.performance.version=1;delete legacy.studioRecipes.performance.toolCharge
  await load(page,legacy);assert.deepEqual(await save(page),legacy)
  await page.click('#lab-play');await page.waitForSelector('#lab-player-position:not([hidden])');await enable(page)
  await page.keyboard.press('KeyF');await emitted(page,1);await hud(page,'24 m/s')
  receipt.legacy=await page.locator('#lab-performance').textContent()
  assert.doesNotMatch(receipt.legacy,/alvo #7 · energia/)
  await page.keyboard.press('Escape');await page.waitForSelector('#ws:not([data-play])')
  assert.deepEqual(await save(page),legacy)
  // Distinct authored scene and physical shape; same validated action recipe.
  const sphere=structuredClone(authored)
  Object.assign(sphere.entities[0],{kind:'ball',z:6});delete sphere.entities[0].dynamic
  sphere.audio.emitters[0].position.z=6
  await load(page,sphere);const reopened=await save(page);assert.deepEqual(reopened,sphere)
  const html=join(dir,'tool-resource-sphere.html')
  await (await download(page,'#lab-publish')).saveAs(html)
  await page.close()
  const offline=await open(html)
  assert.deepEqual(await offline.locator('#travessia-world').evaluate(e=>JSON.parse(e.textContent)),reopened)
  receipt.offline=await exercise(offline,'offline-sphere',{sphere:true})
  await offline.close()
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
  receipt.authoredUnchanged=true
  await writeFile(join(dir,'receipt.json'),JSON.stringify({...receipt,errors,requests},null,2)+'\n')
  console.log('Native target resource author/save/reopen, actual F accepted exactly twice in both scenes, depletion denies fresh edge, offline parity PASS',receipt)
}finally{console.log({errors,requests});await browser.close()}

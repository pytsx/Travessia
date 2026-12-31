// The normal production Studio workspace and the exported offline HTML
// instantiate the same HUD document/runtime. No test hooks or fake goal/HP.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {traceFramebuffers,framebufferCheckpoint} from './framebuffer-trace.mjs'

const out=resolve(process.env.STUDIO_HUD_DIR??'dist/studio-hud-proof')
await mkdir(out,{recursive:true})
const errors=[],network=[],receipts=[]
let browser,current,stage='initial'
async function open(file,label){
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN,timeout:180000,
    args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
  const p=await browser.newPage({offline:true,acceptDownloads:true,viewport:{width:1366,height:860}})
  current=p;p.setDefaultTimeout(120000);await traceFramebuffers(p,label)
  p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())})
  p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  await p.goto(pathToFileURL(resolve(file)).href,{waitUntil:'domcontentloaded'})
  return p
}
const download=async(p,selector)=>(await Promise.all([p.waitForEvent('download'),p.click(selector)]))[0]
const save=async p=>JSON.parse(await readFile(await(await download(p,'#lab-save')).path(),'utf8'))
async function load(p,doc){
  await p.setInputFiles('#lab-file',{name:'hud-scene.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))})
  await p.getByText('Mundo carregado.',{exact:true}).waitFor()
}
const base={version:1,world:'travessia-studio',relief:'flat',seed:42,amplitude:3,entities:[
 {id:1,kind:'block',x:0,y:0,z:5.4,yaw:0,scale:1,solid:true,dynamic:false}
]}
const input=(p,id,field)=>p.locator('#lab-hud-'+id+'-'+field)
const text=(p,id)=>p.locator('#studio-hud-'+id+'-text')
const fill=(p,id)=>p.locator('#studio-hud-'+id+'-fill')
const card=(p,id)=>p.locator('#studio-hud-'+id+'-card')
async function setLabel(p,id,label){await input(p,id,'label').fill(label);await input(p,id,'label').press('Tab')}
async function prove(p,{author,label}){
  stage=label+' actual spawn'
  await p.waitForFunction(()=>!document.querySelector('#lab-player-motion')?.hidden&&document.querySelector('#lab-player-interaction').dataset.target==='1')
  await p.bringToFront();await p.focus('#lab-canvas')
  await p.waitForFunction(()=>document.hasFocus()&&document.activeElement===document.querySelector('#lab-canvas')&&document.visibilityState==='visible')
  assert.equal(await p.locator('#lab-authored-hud').isVisible(),true)
  assert.equal(await p.locator('#lab-authored-hud').evaluate(e=>getComputedStyle(e).pointerEvents),'none')
  const snapshot=async()=>({
    title:await text(p,'hud-1').textContent(),goal:await text(p,'hud-2').textContent(),
    progress:await text(p,'hud-3').textContent(),width:await fill(p,'hud-3').evaluate(e=>e.style.width),
    speed:await text(p,'hud-4').textContent(),committed:await p.locator('#lab-player-interaction').getAttribute('data-committed')
  })
  await p.waitForFunction(()=>document.querySelector('#studio-hud-hud-3-text')?.textContent==='0 / 2')
  const start=await snapshot();assert.equal(start.title,'Travessia de prova');assert.equal(start.goal,'Ativar portão');assert.equal(start.width,'0%')
  await p.screenshot({path:join(out,label+'-initial.png')})
  stage=label+' accepted checkpoint'
  await p.keyboard.press('KeyE')
  await p.waitForFunction(()=>document.querySelector('#studio-hud-hud-3-text').textContent==='1 / 2')
  const middle=await snapshot();assert.equal(middle.goal,'Chegar ao marco');assert.equal(middle.width,'50%');assert.equal(middle.committed,'1')
  const barGeometry=await fill(p,'hud-3').evaluate(e=>({fill:e.getBoundingClientRect().width,track:e.parentElement.getBoundingClientRect().width}))
  assert.ok(barGeometry.track>=120&&Math.abs(barGeometry.fill/barGeometry.track-.5)<.02,'real visible bar needs meaningful width, not only a percentage string')
  assert.equal(await p.locator('#lab-player-interaction').getAttribute('data-checkpoints'),'1')
  assert.match(await p.locator('#ops-runtime').textContent(),/1 \/ 2/)
  await p.screenshot({path:join(out,label+'-half.png')})
  stage=label+' native reach'
  await p.keyboard.down('KeyS')
  try{
    // The displayed speed follows the same actual capsule diagnostic in
    // this frame, not a simulated authoring percentage or desired velocity.
    await p.waitForFunction(()=>{
      const actual=Number(document.querySelector('#lab-player-motion').dataset.speed)
      return actual>1&&document.querySelector('#studio-hud-hud-4-text').textContent===actual.toFixed(1)+' m/s'
    })
    await p.waitForFunction(()=>document.querySelector('#studio-hud-hud-3-text').textContent==='2 / 2')
  }finally{await p.keyboard.up('KeyS')}
  const done=await snapshot();assert.equal(done.goal,'Objetivos concluídos');assert.equal(done.width,'100%');assert.equal(done.committed,'1')
  assert.match(await p.locator('#ops-runtime').textContent(),/2 \/ 2/)
  await framebufferCheckpoint(p,label+' actual HUD completed')
  await p.screenshot({path:join(out,label+'-complete.png')})
  receipts.push({label,start,middle,done})
  if(author){
    stage=label+' return to editor'
    await p.keyboard.press('Escape');await p.waitForSelector('#ws:not([data-play])')
    assert.equal(await p.locator('#lab-authored-hud').isVisible(),false)
    assert.equal(await p.locator('#lab-player-motion').isVisible(),false)
  }
}
try{
  const p=await open(process.env.STUDIO_HUD_HTML??'dist/studio.html','hud-editor')
  await p.waitForSelector('#ws:not([inert])');await p.click('#ws-panels')
  await load(p,base)
  assert.equal((await save(p)).hud,undefined)
  stage='author objectives'
  await p.locator('#ops-panel summary').click()
  const op=id=>p.locator('#ops-'+id)
  await op('kind').selectOption('interaction');await op('entity').selectOption('1');await op('label').fill('Ativar portão');await op('add').click()
  await op('kind').selectOption('reach');await op('x').fill('0');await op('z').fill('9');await op('radius').fill('.9');await op('label').fill('Chegar ao marco');await op('add').click()
  stage='author HUD'
  await p.locator('#lab-hud-authoring summary').click()
  await p.click('#lab-hud-add-title');await setLabel(p,'hud-1','Travessia de prova')
  await p.click('#lab-hud-add-label');await setLabel(p,'hud-2','Objetivo')
  await input(p,'hud-2','source').selectOption('objective-title')
  await input(p,'hud-2','anchor').selectOption('top-right')
  await p.click('#lab-hud-add-progress')
  await p.click('#lab-hud-add-label');await setLabel(p,'hud-4','Velocidade')
  await input(p,'hud-4','source').selectOption('player-speed')
  await input(p,'hud-4','anchor').selectOption('bottom-left')
  const authored=await save(p)
  assert.deepEqual(authored.hud.widgets.map(w=>[w.kind,w.source,w.anchor]),[
    ['title','static','top-left'],['label','objective-title','top-right'],
    ['progress','objective-progress','top-right'],['label','player-speed','bottom-left']
  ])
  await setLabel(p,'hud-1','')
  assert.match(await p.locator('#lab-hud-error').evaluate(e=>e.value),/HUD inválido/)
  assert.deepEqual(await save(p),authored)
  await p.click('#lab-undo');assert.equal((await save(p)).hud.widgets[3].anchor,'top-left')
  await p.click('#lab-redo');assert.deepEqual(await save(p),authored)
  await load(p,base);assert.equal((await save(p)).hud,undefined)
  await load(p,authored);assert.deepEqual(await save(p),authored)
  await p.screenshot({path:join(out,'authoring.png')})
  await p.click('#lab-play');await p.waitForSelector('#ws[data-play]')
  await prove(p,{author:true,label:'studio'})
  assert.deepEqual(await save(p),authored,'real visit must not mutate authored HUD/world')
  stage='export'
  const file=join(out,'hud-world.html')
  await(await download(p,'#lab-publish')).saveAs(file)
  await p.close();await browser.close();browser=null
  const exported=await open(file,'hud-export')
  assert.deepEqual(await exported.locator('#travessia-world').evaluate(n=>JSON.parse(n.textContent)),authored)
  assert.equal(await exported.evaluate(()=>typeof window.lab),'undefined')
  await prove(exported,{author:false,label:'export'})
  assert.deepEqual(receipts[0].middle.goal,receipts[1].middle.goal)
  assert.deepEqual(receipts[0].done.progress,receipts[1].done.progress)
  assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  await writeFile(join(out,'receipts.json'),JSON.stringify({authored,receipts,errors,network},null,2))
  console.log('Studio HUD real author/undo/reopen, accepted checkpoint/reach, speed from native motion and offline export PASS')
}catch(error){
  console.error('HUD authoring failure',stage,errors,await current?.evaluate(()=>({hud:document.querySelector('#lab-authored-hud')?.textContent,status:document.querySelector('#lab-status')?.value??document.querySelector('#lab-status')?.textContent,motion:{...document.querySelector('#lab-player-motion')?.dataset}})).catch(()=>null))
  await current?.screenshot({path:join(out,'failure.png')}).catch(()=>{})
  throw error
}finally{await browser?.close()}

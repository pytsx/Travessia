// The published Studio and exported gameplay use the same native operation
// host, fixed clock and UI. No test-only bundle or state injection.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {readFile,mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {traceFramebuffers,framebufferCheckpoint} from './framebuffer-trace.mjs'

const temp=await mkdtemp(join(tmpdir(),'travessia-hold-objective-'))
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,timeout:180000,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const issues=[]
let currentPage,stage='initial'
async function open(path,label){
  const page=await browser.newPage({offline:true,acceptDownloads:true,viewport:{width:1366,height:860}})
  currentPage=page;page.setDefaultTimeout(120000)
  await traceFramebuffers(page,label)
  page.on('pageerror',e=>issues.push(e.message))
  page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))issues.push(m.text())})
  page.on('request',r=>{if(/^https?:/.test(r.url()))issues.push(r.url())})
  await page.goto(pathToFileURL(resolve(path)).href,{waitUntil:'domcontentloaded'})
  return page
}
const download=async(p,selector)=>(await Promise.all([p.waitForEvent('download'),p.click(selector)]))[0]
const save=async p=>JSON.parse(await readFile(await (await download(p,'#lab-save')).path(),'utf8'))
async function load(p,doc){
  await p.setInputFiles('#lab-file',{name:'checkpoint-area.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))})
  await p.getByText('Mundo carregado.',{exact:true}).waitFor()
}
const motion=p=>p.locator('#lab-player-motion').evaluate(n=>({...n.dataset}))
const holdValue=p=>p.locator('#ops-hold-progress').evaluate(n=>({value:n.value,max:n.max,hidden:n.hidden}))
const waitHold=(p,minimum)=>p.waitForFunction(min=>{const b=document.querySelector('#ops-hold-progress');return b&&!b.hidden&&b.value>=min},minimum,{polling:25})
const waitMotion=(p,mode)=>p.waitForFunction(m=>document.querySelector('#lab-player-motion').dataset.mode===m,mode,{polling:25})
async function walkX(p,key,goal,greater){
  await p.keyboard.down(key)
  try{await p.waitForFunction(({goal,greater})=>{const x=Number(document.querySelector('#lab-player-motion').dataset.x);return greater?x>=goal:x<=goal},{goal,greater},{polling:25})}
  finally{await p.keyboard.up(key)}
  await waitMotion(p,'idle')
}
async function play(p,{interrupt=false}={}){
  stage='play-checkpoint'
  await p.waitForFunction(()=>document.querySelector('#lab-player-interaction').dataset.target==='1')
  await p.keyboard.press('KeyE')
  await waitHold(p,8)
  assert.equal(await p.locator('#lab-player-interaction').getAttribute('data-checkpoints'),'1')
  assert.equal(await p.locator('#lab-player-interaction').getAttribute('data-committed'),'1')
  assert.match(await p.locator('#ops-runtime').textContent(),/Extração segura · 1 \/ 2/)
  assert.equal((await holdValue(p)).max,240)
  if(interrupt){
    stage='native leave resets'
    await walkX(p,'KeyD',1.3,true)
    assert.ok(Math.abs(Number((await motion(p)).x))>.75)
    assert.deepEqual(await holdValue(p),{value:0,max:240,hidden:false})
    await p.screenshot({path:'dist/objective-progression-reset.png'})
    stage='native re-entry and jump reset'
    await walkX(p,'KeyA',.2,false)
    assert.ok(Math.abs(Number((await motion(p)).x))<.75)
    await waitHold(p,8)
    await p.keyboard.press('Space')
    await waitMotion(p,'air')
    assert.equal((await holdValue(p)).value,0)
    await p.waitForFunction(()=>document.querySelector('#lab-player-motion').dataset.mode!=='air',{},{polling:25})
    await waitHold(p,8)
  }
  stage='native continuous completion'
  await p.screenshot({path:'dist/objective-progression-active.png'})
  await p.waitForFunction(()=>document.querySelector('#ops-runtime').textContent.includes('Objetivos concluídos · 2 / 2'),{},{polling:50})
  assert.equal((await holdValue(p)).hidden,true)
  assert.equal(await p.locator('#lab-player-interaction').getAttribute('data-committed'),'1')
  await p.keyboard.press('KeyE')
  assert.equal(await p.locator('#lab-player-interaction').getAttribute('data-committed'),'1')
  await framebufferCheckpoint(p,'completed hold')
}
try{
  const p=await open(process.env.STUDIO_OBJECTIVE_HTML??'dist/studio.html','objective-authoring')
  await p.waitForSelector('#ws:not([inert])')
  await load(p,{version:1,world:'travessia-studio',relief:'flat',seed:42,amplitude:3,entities:[
    {id:1,kind:'block',x:0,y:0,z:5.4,yaw:0,scale:1,solid:true,dynamic:false}]})
  stage='authoring'
  await p.locator('#ops-panel summary').click()
  const field=id=>p.locator('#ops-'+id)
  await field('kind').selectOption('interaction');await field('entity').selectOption('1')
  await field('label').fill('Confirmar retransmissor');await field('add').click()
  await field('kind').selectOption('hold')
  assert.equal(await field('duration').inputValue(),'2')
  await field('x').fill('0');await field('z').fill('7');await field('radius').fill('.75')
  await field('label').fill('Extração segura')
  const legacy=await save(p)
  // Invalid edit must leave existing authoring/history untouched.
  await field('duration').fill('0');await field('add').click()
  await field('status').filter({hasText:'Duração deve'}).waitFor()
  assert.deepEqual(await save(p),legacy)
  await field('duration').fill('4');await field('add').click()
  const authored=await save(p)
  assert.equal(authored.operations.version,2)
  assert.equal(authored.operations.objectives[1].durationTicks,240)
  assert.equal(authored.operations.objectives[1].kind,'hold')
  await load(p,authored)
  await field('step').selectOption(authored.operations.objectives[1].id)
  assert.equal(await field('duration').inputValue(),'4')
  assert.deepEqual(await save(p),authored)
  await p.screenshot({path:'dist/objective-progression-authoring.png'})
  await p.click('#lab-play')
  await play(p,{interrupt:true})
  stage='return-to-editor'
  await p.keyboard.press('Escape');await p.waitForSelector('#ws:not([data-play])')
  assert.equal((await holdValue(p)).hidden,true)
  assert.deepEqual(await save(p),authored,'completed visit cannot change authored recipe')
  stage='export'
  const path=join(temp,'checkpoint-area.html')
  await (await download(p,'#lab-publish')).saveAs(path)
  await p.close()
  const offline=await open(path,'objective-export')
  assert.deepEqual(await offline.locator('#travessia-world').evaluate(n=>JSON.parse(n.textContent)),authored)
  await play(offline,{interrupt:true})
  assert.deepEqual(issues,[])
  console.log('Real Studio authoring + invalid duration + save/reopen + native switch/leave/jump/reset/complete + offline export/repeated native visit PASS')
}catch(error){
  console.error({stage,issues,ui:await currentPage?.evaluate(()=>({playing:document.querySelector('#ws')?.hasAttribute('data-play'),status:document.querySelector('#lab-status')?.textContent})).catch(()=>null),motion:await motion(currentPage).catch(()=>null),hold:await holdValue(currentPage).catch(()=>null)})
  await currentPage?.screenshot({path:'dist/objective-progression-failure.png'}).catch(()=>{})
  throw error
}finally{await browser.close();await rm(temp,{recursive:true,force:true})}

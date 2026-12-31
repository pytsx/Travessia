// Production Studio and published HTML; no test bridge or synthetic state.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {readFile,mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {traceFramebuffers,framebufferCheckpoint} from './framebuffer-trace.mjs'
import {operationBoxGLB,operationBoxCollider} from '../../tests/fixtures/studio-operation-model.mjs'

const explicit=Buffer.from(operationBoxGLB(operationBoxCollider)).toString('base64')
const decorative=Buffer.from(operationBoxGLB()).toString('base64')
const entity=(id,asset,x,z)=>({id,kind:'glb',asset,x,z,y:0,yaw:0,scale:1,solid:true})
const original={version:1,world:'travessia-studio',relief:'flat',seed:42,amplitude:3,entities:[
  entity(1,'glb-1',0,5.4),entity(2,'glb-2',4,5.4),
  {id:3,kind:'block',x:-4,z:5.4,y:0,scale:1,yaw:0,solid:true}
],models:{'glb-1':explicit,'glb-2':decorative}}
const temp=await mkdtemp(join(tmpdir(),'travessia-glb-operation-'))
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,timeout:180000,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const issues=[]
let page,stage='init'
async function open(path,label){
  const p=await browser.newPage({offline:true,acceptDownloads:true,viewport:{width:1366,height:860}})
  page=p;p.setDefaultTimeout(120000)
  await traceFramebuffers(p,label)
  p.on('pageerror',e=>issues.push(e.message))
  p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))issues.push(m.text())})
  p.on('request',r=>{if(/^https?:/.test(r.url()))issues.push(r.url())})
  await p.goto(pathToFileURL(resolve(path)).href,{waitUntil:'domcontentloaded'})
  return p
}
const download=async(p,selector)=>(await Promise.all([p.waitForEvent('download'),p.click(selector)]))[0]
const save=async p=>JSON.parse(await readFile(await (await download(p,'#lab-save')).path(),'utf8'))
async function load(p,doc,invalid=false){
  await p.setInputFiles('#lab-file',{name:'model-operation.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))})
  if(invalid)await p.locator('#lab-status[data-error]').filter({hasText:'no-explicit-collider'}).waitFor()
  else await p.getByText('Mundo carregado.',{exact:true}).waitFor()
}
// The importer deliberately assigns a new local asset key; compare exact data
// via author entity IDs and actual GLB bytes, not transient registry names.
function canonical(doc){
  const {models,...rest}=structuredClone(doc)
  for(const e of rest.entities)if(e.kind==='glb'){assert.ok(models[e.asset]);e.asset=models[e.asset]}
  assert.equal(Object.keys(models).length,2)
  return rest
}
async function play(p,blocked=false){
  const inter=p.locator('#lab-player-interaction')
  const tick=()=>p.locator('#lab-player-motion').evaluate(n=>Number(n.dataset.tick))
  const advance=async n=>p.waitForFunction(goal=>Number(document.querySelector('#lab-player-motion').dataset.tick)>=goal,await tick()+n)
  await p.waitForFunction(()=>{const m=document.querySelector('#lab-player-motion');return m&&!m.hidden&&m.dataset.mode==='idle'&&Number(m.dataset.tick)>1})
  if(blocked){
    assert.notEqual(await inter.getAttribute('data-target'),'1')
    await p.keyboard.press('KeyE');await advance(12)
    assert.equal(await inter.getAttribute('data-committed'),'0')
    assert.notEqual(await inter.getAttribute('data-target'),'1')
    return
  }
  await p.waitForFunction(()=>document.querySelector('#lab-player-interaction').dataset.target==='1')
  await p.keyboard.press('KeyE')
  await p.waitForFunction(()=>document.querySelector('#ops-runtime').textContent.includes('Objetivos concluídos'))
  assert.equal(await inter.getAttribute('data-committed'),'1')
  assert.equal(await inter.getAttribute('data-checkpoints'),'1')
  await p.keyboard.press('KeyE');await advance(12)
  assert.equal(await inter.getAttribute('data-committed'),'1')
  await framebufferCheckpoint(p,'real GLB switch committed')
}
try{
  const p=await open(process.env.STUDIO_GLB_HTML??'dist/studio.html','GLB authoring')
  await p.waitForSelector('#ws:not([inert])');await p.click('#ws-panels')
  await load(p,original)
  stage='author eligible native asset only'
  await p.locator('#ops-panel summary').click()
  const field=id=>p.locator('#ops-'+id)
  await field('kind').selectOption('interaction')
  assert.deepEqual(await field('entity').locator('option').evaluateAll(n=>n.map(e=>e.value)),['1','3'])
  await field('entity').selectOption('1')
  assert.deepEqual(await field('action').locator('option').evaluateAll(n=>n.map(e=>e.value)),['checkpoint-switch'])
  await field('label').fill('Ativar modelo com colisor');await field('add').click()
  const authored=await save(p)
  assert.equal(authored.operations.targets[0].entityId,1)
  assert.equal(authored.models[authored.entities[0].asset],explicit)
  stage='restore/import denial'
  await load(p,authored)
  assert.deepEqual(canonical(await save(p)),canonical(authored))
  const snapshot=await save(p),invalid=structuredClone(snapshot)
  invalid.operations.targets[0].entityId=2
  await load(p,invalid,true)
  assert.deepEqual(await save(p),snapshot)
  stage='native wall'
  await load(p,{...snapshot,entities:[...snapshot.entities,{id:4,kind:'block',x:0,z:6.1,y:0,scale:1,yaw:0,solid:true}]})
  await p.click('#lab-play');await play(p,true)
  await p.keyboard.press('Escape');await p.waitForSelector('#ws:not([data-play])')
  stage='native accepted / unchanged doc'
  await load(p,snapshot)
  const before=await save(p)
  await p.click('#lab-play');await play(p)
  await p.screenshot({path:'dist/glb-operation-play.png'})
  await p.keyboard.press('Escape');await p.waitForSelector('#ws:not([data-play])')
  assert.deepEqual(await save(p),before)
  stage='published offline'
  const path=join(temp,'glb-operation.html')
  await (await download(p,'#lab-publish')).saveAs(path)
  await p.close()
  const offline=await open(path,'GLB offline')
  assert.deepEqual(canonical(await offline.locator('#travessia-world').evaluate(n=>JSON.parse(n.textContent))),canonical(before))
  await play(offline)
  assert.deepEqual(issues,[])
  console.log('Actual GLB asset choices, import denial, save/reopen, wall, single accepted native checkpoint, unchanged doc and offline runtime PASS')
}catch(error){
  console.error({stage,issues,ui:await page?.evaluate(()=>({status:document.querySelector('#lab-status')?.textContent,interaction:{...document.querySelector('#lab-player-interaction')?.dataset}})).catch(()=>null)})
  await page?.screenshot({path:'dist/glb-operation-failure.png'}).catch(()=>{})
  throw error
}finally{await browser.close();await rm(temp,{recursive:true,force:true})}

// Genuine production Studio authoring/play and exported HTML. No renderer,
// action, state or gameplay test injection; read-only visible HUD and pixels.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {readFile,mkdtemp,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {traceFramebuffers,framebufferCheckpoint} from './framebuffer-trace.mjs'
import {installOperationMarkerGate,cancelClaimBeforeMarker} from './operation-marker-gate.mjs'

const temp=await mkdtemp(join(tmpdir(),'travessia-operation-vfx-'))
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,timeout:180000,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const issues=[],network=[],proof={}
let page,stage='init'
async function open(path,label){
  const p=await browser.newPage({offline:true,acceptDownloads:true,viewport:{width:1366,height:860}})
  page=p;p.setDefaultTimeout(120000);await traceFramebuffers(p,label);await installOperationMarkerGate(p)
  await p.addInitScript(()=>{window.operationVfxInputs=[];for(const type of ['keydown','keyup'])addEventListener(type,e=>{if(e.isTrusted&&['KeyE','Tab'].includes(e.code)){window.operationVfxInputs.push({type,code:e.code,repeat:e.repeat,target:e.target?.id,focus:document.hasFocus(),active:document.activeElement?.id,tick:document.querySelector('#lab-player-motion')?.dataset.tick});if(window.operationVfxInputs.length>60)window.operationVfxInputs.shift()}},true)})
  p.on('pageerror',e=>issues.push(e.message))
  p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))issues.push(m.text())})
  p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  await p.goto(pathToFileURL(resolve(path)).href,{waitUntil:'domcontentloaded'});return p
}
const block=(id,x,z)=>({id,kind:'block',x,z,y:0,scale:1,yaw:0,solid:true})
// World-point VFX, no external sockets; actual approved procedural factory.
const effect={version:1,seed:29,components:[
  {type:'core',position:[0,.6,0],color:'#ffe6ff',size:.65,duration:3,fadeIn:.06,fadeOut:.5},
  {type:'halo',position:[0,.6,0],color:'#e850ff',size:1.65,opacity:.65,duration:3,fadeOut:.5},
  {type:'ring',position:[0,.1,0],color:'#e850ff',size:1.3,duration:3,fadeOut:.5}
]}
const socket={version:1,components:[{type:'ring',socket:'hand_l',duration:1,size:.5}]}
const base={version:1,world:'travessia-studio',relief:'flat',seed:42,amplitude:3,entities:[block(1,0,5.4)],
  studioRecipes:{version:1,items:[{kind:'vfx',key:'marco',data:effect},{kind:'vfx',key:'mão',data:socket}].map((r,i)=>i===1?{...r,key:'mao'}:r),links:[]}}
const download=async(p,id)=>(await Promise.all([p.waitForEvent('download'),p.click(id)]))[0]
const save=async p=>JSON.parse(await readFile(await (await download(p,'#lab-save')).path(),'utf8'))
async function load(p,doc){await p.setInputFiles('#lab-file',{name:'operation-vfx.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});await p.getByText('Mundo carregado.',{exact:true}).waitFor()}
const inter=p=>p.locator('#lab-player-interaction').evaluate(n=>({...n.dataset,value:n.value}))
const performance=p=>p.locator('#lab-performance').evaluate(n=>n.value)
const ticks=p=>p.locator('#lab-player-motion').evaluate(n=>Number(n.dataset.tick))
const advance=async(p,n)=>p.waitForFunction(goal=>Number(document.querySelector('#lab-player-motion').dataset.tick)>=goal,await ticks(p)+n)
const waitEffects=(p,n)=>p.waitForFunction(n=>document.querySelector('#lab-performance').value.includes(' · '+n+' VFX · '),n)
const ready=p=>p.waitForFunction(()=>document.querySelector('#lab-player-interaction').dataset.target==='1')
async function play(p,auto=false){
  if(!auto)await p.click('#lab-play')
  await p.waitForFunction(()=>{const m=document.querySelector('#lab-player-motion');return m&&!m.hidden&&m.dataset.mode==='idle'&&Number(m.dataset.tick)>1})
  await p.locator('#lab-canvas').focus();await p.waitForFunction(()=>document.hasFocus()&&document.activeElement?.id==='lab-canvas')
  await advance(p,3);await waitEffects(p,0)
}
async function leave(p){await p.locator('#lab-canvas').focus();await p.keyboard.press('Escape');await p.waitForSelector('#ws:not([data-play])')}
async function accept(p,label){
  await ready(p);await advance(p,12);assert.match(await performance(p),/ · 0 VFX · /)
  await p.screenshot({path:'dist/operation-vfx-'+label+'-before.png'})
  await p.keyboard.press('KeyE')
  await p.waitForFunction(()=>document.querySelector('#lab-player-interaction').dataset.committed==='1')
  await waitEffects(p,1)
  const first={interaction:await inter(p),presentation:await performance(p),tick:await ticks(p)}
  assert.equal(first.interaction.checkpoints,'1')
  await p.screenshot({path:'dist/operation-vfx-'+label+'-accepted.png'})
  // A held edge and repeat while the effect lives do not create another cue.
  await p.keyboard.down('KeyE');await p.keyboard.down('KeyE');await p.keyboard.up('KeyE');await advance(p,12)
  assert.equal((await inter(p)).committed,'1')
  assert.match(await performance(p),/ · [01] VFX · /)
  await waitEffects(p,0)
  // Expired effect is not replayable from a retained input/receipt.
  await p.keyboard.press('KeyE');await advance(p,12)
  assert.equal((await inter(p)).committed,'1');assert.match(await performance(p),/ · 0 VFX · /)
  await framebufferCheckpoint(p,label+' accepted and retired')
  return {...first,after:await performance(p)}
}
try{
  const p=await open(process.env.STUDIO_OPERATION_VFX_HTML??'dist/studio.html','operation-vfx-editor')
  await p.waitForSelector('#ws:not([inert])');await p.click('#ws-panels');await load(p,base)
  stage='author operation';console.log(stage)
  await p.locator('#ops-panel summary').click()
  const ops=id=>p.locator('#ops-'+id)
  await ops('kind').selectOption('interaction');await ops('entity').selectOption('1')
  await ops('label').fill('Confirmar marco');await ops('add').click()
  stage='select real world-point effect and bind';console.log(stage)
  const catalog=p.locator('#recipe-library')
  if(!await catalog.evaluate(n=>n.open))await catalog.locator('summary').click()
  const recipe=id=>p.locator('#recipe-'+id)
  await recipe('key').selectOption('mao')
  assert.equal(await recipe('target').locator('option[value="operation:target-1"]').count(),0,'external socket recipe not eligible')
  await recipe('key').selectOption('marco')
  await recipe('target').selectOption('operation:target-1')
  assert.equal(await recipe('loop').isHidden(),true)
  await recipe('bind').click()
  const authored=await save(p)
  assert.deepEqual(authored.studioRecipes.links,[{key:'marco',target:'operation:target-1',anchor:'root',loop:false}])
  await load(p,authored);assert.deepEqual(await save(p),authored)
  await ops('remove').click();await ops('status').filter({hasText:'Alvo de operação inexistente'}).waitFor()
  assert.deepEqual(await save(p),authored)
  stage='wall blocks actual event';console.log(stage)
  await load(p,{...authored,entities:[...authored.entities,block(2,0,6.1)]})
  await play(p);assert.equal((await inter(p)).target,'')
  await p.keyboard.press('KeyE');await advance(p,12)
  proof.blocked={interaction:await inter(p),presentation:await performance(p)}
  assert.equal(proof.blocked.interaction.committed,'0');assert.match(proof.blocked.presentation,/ · 0 VFX · /)
  await leave(p)
  stage='cancel actual claimed push before existing marker';console.log(stage)
  const dynamic=structuredClone(authored);dynamic.entities[0].dynamic=true;dynamic.operations.targets[0].actionId='push'
  await load(p,dynamic);await play(p);await ready(p)
  const cancelInput=await cancelClaimBeforeMarker(p)
  await p.waitForFunction(()=>Number(document.querySelector('#lab-player-interaction').dataset.cancelled)>0)
  await advance(p,12);proof.cancel={interaction:await inter(p),presentation:await performance(p),cancelInput}
  assert.equal(proof.cancel.interaction.cancelled,'1');assert.equal(proof.cancel.interaction.committed,'0');assert.match(proof.cancel.presentation,/ · 0 VFX · /)
  await leave(p)
  stage='actual accepted scene effect, held and expired repeat';console.log(stage)
  await load(p,authored);await play(p);proof.editor=await accept(p,'editor')
  await leave(p);assert.deepEqual(await save(p),authored)
  stage='offline export same document and native cue';console.log(stage)
  const html=join(temp,'operation-vfx.html');await (await download(p,'#lab-publish')).saveAs(html);await p.close()
  const offline=await open(html,'operation-vfx-offline')
  assert.deepEqual(await offline.locator('#travessia-world').evaluate(n=>JSON.parse(n.textContent)),authored)
  await play(offline,true);proof.offline=await accept(offline,'offline')
  assert.deepEqual(issues,[]);assert.deepEqual(network,[])
  await writeFile('dist/operation-vfx-proof.json',JSON.stringify({...proof,issues,network},null,2))
  console.log('Actual operation VFX author/save/reopen/wall/cancel/once/retire+offline PASS',JSON.stringify(proof))
}catch(error){
  console.error({stage,issues,network,ui:await page?.evaluate(()=>({status:document.querySelector('#lab-status')?.textContent,interaction:{...document.querySelector('#lab-player-interaction')?.dataset},presentation:document.querySelector('#lab-performance')?.value,inputs:window.operationVfxInputs,marker:window.operationMarkerGate?.status(),active:document.activeElement?.id})).catch(()=>null)})
  await page?.screenshot({path:'dist/operation-vfx-failure.png'}).catch(()=>{})
  throw error
}finally{await browser.close();await rm(temp,{recursive:true,force:true})}

// Actual production editor and exported runtime. Existing native WebAudio
// silent sink only; no fake context, gameplay state hook, or synthetic event.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../tools/native-browser-audio.mjs'
import {traceFramebuffers,framebufferCheckpoint} from './framebuffer-trace.mjs'
import {installOperationMarkerGate,cancelClaimBeforeMarker} from './operation-marker-gate.mjs'
import {pathToFileURL} from 'node:url'
import {readFile,mkdtemp,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
const temp=await mkdtemp(join(tmpdir(),'travessia-operation-cue-'))
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,timeout:180000,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const issues=[],network=[],proof={}
let page,stage='init'
async function open(path,label){
  const p=await newNativeAudioPage(browser,{offline:true,acceptDownloads:true,viewport:{width:1366,height:860}})
  page=p;p.setDefaultTimeout(120000);await traceFramebuffers(p,label);await installOperationMarkerGate(p)
  // Read-only trusted input receipt: distinguish a swallowed/focus-lost
  // edge from a real native commit that failed to reach audio.
  await p.addInitScript(()=>{window.operationCueInputs=[];for(const type of ['keydown','keyup'])addEventListener(type,e=>{if(e.isTrusted&&['KeyE','Enter','Tab'].includes(e.code)){window.operationCueInputs.push({type,code:e.code,repeat:e.repeat,target:e.target?.id,focus:document.hasFocus(),active:document.activeElement?.id,tick:document.querySelector('#lab-player-motion')?.dataset.tick});if(window.operationCueInputs.length>60)window.operationCueInputs.shift()}},true)})
  p.on('pageerror',e=>issues.push(e.message))
  p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))issues.push(m.text())})
  p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  await p.goto(pathToFileURL(resolve(path)).href,{waitUntil:'domcontentloaded'});return p
}
const block=(id,x,z)=>({id,kind:'block',x,z,y:0,scale:1,yaw:0,solid:true})
const base={version:1,world:'travessia-studio',relief:'flat',seed:42,amplitude:3,entities:[block(1,0,5.4)]}
const download=async(p,id)=>(await Promise.all([p.waitForEvent('download'),p.click(id)]))[0]
const save=async p=>JSON.parse(await readFile(await (await download(p,'#lab-save')).path(),'utf8'))
async function load(p,doc){await p.setInputFiles('#lab-file',{name:'operation-cue.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});await p.getByText('Mundo carregado.',{exact:true}).waitFor()}
const audio=p=>p.locator('#lab-audio-runtime').evaluate(n=>({...n.dataset}))
const inter=p=>p.locator('#lab-player-interaction').evaluate(n=>({...n.dataset,value:n.value}))
const tick=p=>p.locator('#lab-player-motion').evaluate(n=>Number(n.dataset.tick))
const advance=async(p,n)=>p.waitForFunction(goal=>Number(document.querySelector('#lab-player-motion').dataset.tick)>=goal,await tick(p)+n)
const waitAudio=(p,want)=>p.waitForFunction(want=>Object.entries(want).every(([k,v])=>document.querySelector('#lab-audio-runtime').dataset[k]===String(v)),want)
const ready=p=>p.waitForFunction(()=>document.querySelector('#lab-player-interaction').dataset.target==='1')
async function play(p,auto=false){
  if(!auto)await p.click('#lab-play')
  await p.waitForFunction(()=>{const m=document.querySelector('#lab-player-motion');return m&&!m.hidden&&m.dataset.mode==='idle'&&Number(m.dataset.tick)>1})
}
async function leave(p){await p.keyboard.press('Escape');await p.waitForSelector('#ws:not([data-play])');await waitAudio(p,{enabled:false,active:0})}
async function reacquire(p){
  await p.locator('#lab-canvas').focus()
  await p.waitForFunction(()=>document.hasFocus()&&document.activeElement?.id==='lab-canvas'&&document.visibilityState==='visible')
  // Allow the existing fixed-tick input context to observe newly restored
  // focus; do not read or change any internal controller state.
  await advance(p,3)
}
async function enable(p){
  assert.equal((await audio(p)).enabled,'false')
  await p.locator('#lab-audio-enable').focus();await p.keyboard.press('Enter')
  await waitAudio(p,{state:'running',enabled:true,emitted:0});await reacquire(p)
}
async function toggle(p,muted){
  await p.locator('#lab-audio-enable').focus();await p.keyboard.press('Enter')
  await waitAudio(p,{muted});await reacquire(p)
}
async function accept(p){
  await ready(p)
  await p.keyboard.press('KeyE')
  await p.waitForFunction(()=>document.querySelector('#lab-player-interaction').dataset.committed==='1')
  assert.equal((await inter(p)).checkpoints,'1')
}
async function heard(p){
  await enable(p);await accept(p);await waitAudio(p,{emitted:1})
  await p.waitForFunction(()=>Number(document.querySelector('#lab-audio-runtime').dataset.peak)>0)
  const first=await audio(p)
  await p.keyboard.down('KeyE');await p.keyboard.down('KeyE');await p.keyboard.up('KeyE');await advance(p,12)
  assert.equal((await audio(p)).emitted,'1');assert.equal((await inter(p)).committed,'1')
  await framebufferCheckpoint(p,'accepted authored cue')
  return first
}
try{
  const p=await open(process.env.STUDIO_OPERATION_AUDIO_HTML??'dist/studio.html','cue-authoring')
  await p.waitForSelector('#ws:not([inert])');await p.click('#ws-panels');await load(p,base)
  stage='author operation';console.log(stage)
  await p.locator('#ops-panel summary').click()
  const ops=id=>p.locator('#ops-'+id)
  await ops('kind').selectOption('interaction');await ops('entity').selectOption('1')
  await ops('label').fill('Confirmar marco');await ops('add').click()
  stage='author audio through existing panel';console.log(stage)
  const section=p.getByText('Áudio espacial',{exact:true})
  if(!await section.evaluate(n=>n.parentNode.open))await section.click()
  const field=id=>p.locator('#lab-audio-'+id)
  await field('add-cue').click();await field('asset').selectOption('bell')
  await field('duration').fill('1.2');await field('duration').press('Tab')
  await field('add-emitter').click();await field('trigger').selectOption('operation')
  assert.equal(await field('target').inputValue(),'target-1')
  stage='explicit preview is isolated';console.log(stage)
  await field('preview').focus();await p.keyboard.press('Enter')
  await waitAudio(p,{state:'running',emitted:1})
  await p.waitForFunction(()=>Number(document.querySelector('#lab-audio-runtime').dataset.peak)>0)
  proof.audition=await audio(p)
  await field('stop').click();await waitAudio(p,{enabled:false,active:0})
  const authored=await save(p);assert.equal(authored.audio.emitters[0].trigger,'operation')
  assert.equal(authored.audio.emitters[0].target,authored.operations.targets[0].id)
  await load(p,authored);assert.deepEqual(await save(p),authored)
  await ops('remove').click();await ops('status').filter({hasText:'alvo'}).waitFor()
  assert.deepEqual(await save(p),authored)
  stage='wall rejects audio and operation';console.log(stage)
  await load(p,{...authored,entities:[...authored.entities,block(2,0,6.1)]})
  await play(p);await enable(p);assert.notEqual((await inter(p)).target,'1')
  await p.keyboard.press('KeyE');await advance(p,12)
  proof.wall={audio:await audio(p),interaction:await inter(p)}
  assert.equal(proof.wall.audio.emitted,'0');assert.equal(proof.wall.audio.peak,'0');assert.equal(proof.wall.interaction.committed,'0')
  await leave(p)
  stage='cancel claimed operation without sound';console.log(stage)
  // The native push action has the existing nine-tick marker, giving trusted
  // focus-loss time after a real started claim. No change to the action clock.
  const dynamic=structuredClone(authored);dynamic.entities[0].dynamic=true;dynamic.operations.targets[0].actionId='push'
  await load(p,dynamic);await play(p);await enable(p);await ready(p)
  const cancelInput=await cancelClaimBeforeMarker(p)
  await p.waitForFunction(()=>Number(document.querySelector('#lab-player-interaction').dataset.cancelled)>0)
  await advance(p,12)
  proof.cancel={audio:await audio(p),interaction:await inter(p),cancelInput}
  assert.equal(proof.cancel.audio.emitted,'0');assert.equal(proof.cancel.audio.peak,'0');assert.equal(proof.cancel.interaction.cancelled,'1');assert.equal(proof.cancel.interaction.committed,'0')
  await p.locator('#lab-canvas').focus();await leave(p)
  stage='muted actual commit is consumed';console.log(stage)
  await load(p,authored);await play(p);await enable(p);await toggle(p,true);await accept(p);await advance(p,12)
  assert.equal((await audio(p)).emitted,'0');assert.equal((await audio(p)).peak,'0')
  await toggle(p,false);await advance(p,12)
  proof.muted={audio:await audio(p),interaction:await inter(p)}
  assert.equal(proof.muted.audio.emitted,'0');assert.equal(proof.muted.interaction.committed,'1')
  await leave(p)
  stage='fresh real accepted cue';console.log(stage)
  await play(p);proof.editor=await heard(p)
  await p.screenshot({path:'dist/operation-audio-accepted.png'})
  await leave(p);assert.deepEqual(await save(p),authored)
  stage='publish and actual offline audio';console.log(stage)
  const html=join(temp,'operation-cue.html')
  await (await download(p,'#lab-publish')).saveAs(html);await p.close()
  const offline=await open(html,'cue-offline')
  assert.deepEqual(await offline.locator('#travessia-world').evaluate(n=>JSON.parse(n.textContent)),authored)
  await play(offline,true);proof.offline=await heard(offline)
  assert.deepEqual(issues,[]);assert.deepEqual(network,[])
  await writeFile('dist/operation-audio-proof.json',JSON.stringify({...proof,issues,network},null,2))
  console.log('Actual operation cue author/save/reopen, wall, cancelled claim, mute consumption, accepted once and offline WebAudio analyser PASS',JSON.stringify(proof))
}catch(error){
  console.error({stage,issues,network,ui:await page?.evaluate(()=>({status:document.querySelector('#lab-status')?.textContent,interaction:{...document.querySelector('#lab-player-interaction')?.dataset},audio:{...document.querySelector('#lab-audio-runtime')?.dataset},inputs:window.operationCueInputs,marker:window.operationMarkerGate?.status(),active:document.activeElement?.id,visible:document.visibilityState})).catch(()=>null)})
  await page?.screenshot({path:'dist/operation-audio-failure.png'}).catch(()=>{})
  throw error
}finally{await browser.close();await rm(temp,{recursive:true,force:true})}

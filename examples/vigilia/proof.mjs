// Browser evidence for the authored project. Launch the actual published
// Studio and export through the button; no player teleports/runtime overrides.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../tools/native-browser-audio.mjs'
import {traceFramebuffers,framebufferCheckpoint} from '../../studio/workspace/framebuffer-trace.mjs'
import {observeTrustedJumpReset} from '../../studio/workspace/hold-reset-browser.mjs'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'

const out=resolve(process.env.VIGILIA_OUT??'dist/vigilia')
await mkdir(out,{recursive:true})
const doc=JSON.parse(await readFile(new URL('./vigilia-marco-da-madrugada.json',import.meta.url),'utf8'))
// Studio assigns imported GLBs to its current asset namespace. Compare
// actual bytes and stable references, not the temporary GLB storage key.
function canonical(world){
  const {models={},...content}=structuredClone(world)
  assert.equal(Object.keys(models).length,1)
  const referenced=new Set(content.entities.filter(e=>e.kind==='glb').map(e=>e.asset))
  assert.equal(referenced.size,1)
  assert.ok([...referenced].every(id=>Object.hasOwn(models,id)))
  content.entities=content.entities.map(e=>e.kind==='glb'?{...e,asset:models[e.asset]}:e)
  return content
}
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:[
  '--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const issues=[],network=[]
let page,stage='start'
async function open(path,label){
  page=await newNativeAudioPage(browser,{offline:true,acceptDownloads:true,viewport:{width:1366,height:860}})
  page.setDefaultTimeout(90000)
  await traceFramebuffers(page,label)
  page.on('pageerror',e=>issues.push(e.message))
  page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))issues.push(m.text())})
  page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  await page.goto(pathToFileURL(resolve(path)).href,{waitUntil:'domcontentloaded'})
  return page
}
const download=async(p,selector)=>(await Promise.all([p.waitForEvent('download'),p.click(selector)]))[0]
const save=async p=>JSON.parse(await readFile(await (await download(p,'#lab-save')).path(),'utf8'))
async function load(p,d){
  await p.setInputFiles('#lab-file',{name:'vigilia.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(d))})
  await p.waitForFunction(()=>document.querySelector('#lab-status').textContent==='Mundo carregado.'||
    document.querySelector('#lab-status').hasAttribute('data-error'))
  assert.equal(await p.textContent('#lab-status'),'Mundo carregado.')
}
const motion=p=>p.locator('#lab-player-motion').evaluate(n=>({...n.dataset,x:Number(n.dataset.x),z:Number(n.dataset.z)}))
const interaction=p=>p.locator('#lab-player-interaction').evaluate(n=>({...n.dataset}))
const audio=p=>p.locator('#lab-audio-runtime').evaluate(n=>({...n.dataset}))
const progress=(p,n)=>p.waitForFunction(n=>document.querySelector('#ops-runtime')?.textContent.includes(n+' / 3'),n,{polling:50})
async function hud(p,n,title){
  const text=id=>p.locator('#studio-hud-'+id+'-text')
  await text('title').filter({hasText:'Vigília · O Marco da Madrugada'}).waitFor()
  await text('objective').filter({hasText:title}).waitFor()
  await text('progress').filter({hasText:n+' / 3'}).waitFor()
  assert.ok(Math.abs(await p.locator('#studio-hud-progress-fill').evaluate(e=>parseFloat(e.style.width))-n/3*100)<.01)
  assert.match(await text('controls').textContent(),/WASD mover/)
}
const hold=(p,n)=>p.waitForFunction(n=>{const e=document.querySelector('#ops-hold-progress');return !e.hidden&&e.value>=n},n,{polling:25})
const idle=p=>p.waitForFunction(()=>document.querySelector('#lab-player-motion').dataset.mode==='idle',{},{polling:25})
async function walk(p,key,axis,goal,greater,fast=false){
  if(fast)await p.keyboard.down('ShiftLeft')
  await p.keyboard.down(key)
  try{await p.waitForFunction(({axis,goal,greater})=>{const n=Number(document.querySelector('#lab-player-motion').dataset[axis]);return greater?n>=goal:n<=goal},{axis,goal,greater},{polling:30,timeout:35000})}
  finally{await p.keyboard.up(key);if(fast)await p.keyboard.up('ShiftLeft')}
  await idle(p)
}
async function capture(p,label){
  await p.screenshot({path:join(out,label+'.png')})
  const evidence={label,motion:await motion(p),interaction:await interaction(p),objective:await p.textContent('#ops-runtime'),audio:await audio(p),
    behavior:await p.textContent('#lab-performance')}
  console.log('Vigilia landmark',JSON.stringify(evidence));return evidence
}
async function play(p,label){
  stage=label+' start'
  await progress(p,0)
  await hud(p,0,'Reative o marco de vigília (E)')
  await p.locator('#lab-audio-enable').focus();await p.keyboard.press('Enter')
  await p.waitForFunction(()=>{const s=document.querySelector('#lab-audio-runtime').dataset;return s.state==='running'&&s.enabled==='true'&&Number(s.active)>0&&Number(s.peak)>0})
  await p.locator('#lab-canvas').focus()
  const receipts=[await capture(p,label+'-01-trilha')]
  stage=label+' checkpoint'
  await walk(p,'KeyW','z',16,false)
  await p.waitForFunction(()=>document.querySelector('#lab-player-interaction').dataset.target==='1',{},{timeout:15000})
  await p.keyboard.press('KeyE');await progress(p,1)
  await hud(p,1,'Permaneça no marco de observação por 2 s')
  assert.equal((await interaction(p)).checkpoints,'1')
  assert.equal((await interaction(p)).committed,'1')
  receipts.push(await capture(p,label+'-02-marco'))
  stage=label+' observation'
  // The native software renderer advanced only 8.64 m in 35 real seconds
  // at walking speed on this scene. Use the real sprint for the long
  // straight, then normal walk on the actual observation-zone approach.
  await walk(p,'KeyW','z',7,false,true)
  if((await motion(p)).z>4.7)await walk(p,'KeyW','z',4.7,false)
  const arrival=await motion(p)
  assert.ok(Math.hypot(arrival.x,arrival.z-4)<1.3,'actual position inside unchanged observation zone')
  await hold(p,8)
  assert.equal(await p.locator('#ops-hold-progress').evaluate(n=>n.max),120)
  // Jump before completion; a real unsupported capsule must zero the channel.
  const jump=await observeTrustedJumpReset(p,{x:0,z:4,radius:1.3,max:120})
  await p.waitForFunction(()=>document.querySelector('#lab-performance').textContent.includes('#2 · observe / track → interact'))
  receipts.push({...await capture(p,label+'-03-vigia'),jump})
  await progress(p,2)
  await hud(p,2,'Atravesse o arco e alcance a saída')
  stage=label+' arch'
  await walk(p,'KeyW','z',-4,false,true)
  receipts.push(await capture(p,label+'-04-arco'))
  await walk(p,'KeyW','z',-12,false,true)
  await progress(p,3)
  await hud(p,3,'Objetivos concluídos')
  assert.ok((await motion(p)).z<-11.2)
  assert.equal((await interaction(p)).committed,'1')
  assert.match(await p.textContent('#ops-runtime'),/Objetivos concluídos/)
  receipts.push(await capture(p,label+'-05-saida'))
  await framebufferCheckpoint(p,label+' finished')
  return receipts
}
try{
  const studio=await open(process.env.VIGILIA_STUDIO_HTML??'dist/studio.html','vigilia-authoring')
  await studio.waitForSelector('#ws:not([inert])')
  stage='import'
  await load(studio,doc)
  stage='actual HUD authoring'
  const panel=studio.locator('#lab-hud-authoring')
  if(!await panel.evaluate(n=>n.open))await panel.locator('summary').click()
  const title=studio.locator('#lab-hud-title-label')
  await title.fill('Vigília · revisão');await title.press('Tab')
  const changed=await save(studio)
  assert.equal(changed.hud.widgets.find(w=>w.id==='title').label,'Vigília · revisão')
  await title.fill(doc.hud.widgets.find(w=>w.id==='title').label);await title.press('Tab')
  const saved=await save(studio)
  assert.deepEqual(canonical(saved),canonical(doc))
  await load(studio,saved)
  const reopened=await save(studio)
  assert.deepEqual(canonical(reopened),canonical(doc))
  await studio.screenshot({path:join(out,'studio-projeto.png')})
  console.log('Authored project and HUD edited, saved and reopened; exact content incl. GLB bytes')
  await writeFile(join(out,'Vigilia-projeto.json'),JSON.stringify(reopened,null,2)+'\n')
  stage='play'
  await studio.click('#lab-play');const first=await play(studio,'studio')
  await studio.keyboard.press('Escape');await studio.waitForSelector('#ws:not([data-play])')
  assert.deepEqual(canonical(await save(studio)),canonical(reopened))
  stage='export'
  const html=join(out,'Vigilia-O-Marco-da-Madrugada.html')
  await (await download(studio,'#lab-publish')).saveAs(html)
  await studio.close()
  const exported=await open(html,'vigilia-offline')
  assert.deepEqual(canonical(await exported.locator('#travessia-world').evaluate(n=>JSON.parse(n.textContent))),canonical(reopened))
  const second=await play(exported,'offline')
  assert.deepEqual(issues,[]);assert.deepEqual(network,[])
  await writeFile(join(out,'proof.json'),JSON.stringify({title:'Vigília — O Marco da Madrugada',studio:first,offline:second,issues,network,source:'Production Studio import/save/reopen/play/export with native inputs and audio sink'},null,2))
  console.log('PASS Vigília real Studio + offline journey, authoring identity, switch/hold/extraction, arch and audio')
}catch(error){
  console.error({stage,issues,network,motion:await motion(page).catch(()=>null),interaction:await interaction(page).catch(()=>null),audio:await audio(page).catch(()=>null),objective:await page?.locator('#ops-runtime').textContent().catch(()=>null)})
  await page?.screenshot({path:join(out,'failure.png')}).catch(()=>{})
  throw error
}finally{await browser.close()}

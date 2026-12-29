import {publishedSnapshot,leaveStudioOrPublished} from './studio-published-test.mjs'
// Normal production editor/playable export, native Web Audio test sink only.
// Real keyboard accepted operation, real native zone movement and document
// roundtrip; no debug hooks, game-state injection, physical audio device claim.
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from './native-browser-audio.mjs'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {readFile,mkdtemp,writeFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const tmp=await mkdtemp(join(tmpdir(),'travessia-audio-')),issues=[],network=[]
const src=resolve('dist/studio.html')
async function page(file){
  const p=await newNativeAudioPage(browser,{offline:true,viewport:{width:1280,height:860},acceptDownloads:true})
  p.setDefaultTimeout(120000)
  p.on('pageerror',e=>issues.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))issues.push(m.text())})
  p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  await p.goto(pathToFileURL(file).href,{waitUntil:'domcontentloaded'});return p
}
const base={version:1,world:'travessia-studio',relief:'flat',seed:42,amplitude:3,entities:[]}
const entity={id:1,kind:'block',x:0,z:5.4,y:0,scale:1,yaw:0,solid:true,dynamic:true}
const load=async(p,d)=>{await p.locator('#lab-file').setInputFiles({name:'audio.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(d))});await p.getByText('Mundo carregado.',{exact:true}).waitFor()}
const save=async p=>{const[d]=await Promise.all([p.waitForEvent('download'),p.click('#lab-save')]);return JSON.parse(await readFile(await d.path(),'utf8'))}
const publish=async(p,name)=>{const[d]=await Promise.all([p.waitForEvent('download'),p.click('#lab-publish')]);const file=join(tmp,name+'.html');await d.saveAs(file);return file}
const state=p=>p.locator('#lab-audio-runtime').evaluate(n=>({...n.dataset,text:n.value}))
const waitState=(p,want)=>p.waitForFunction(want=>Object.entries(want).every(([k,v])=>document.querySelector('#lab-audio-runtime').dataset[k]===String(v)),want)
const openPanel=async p=>{const section=p.getByText('Áudio espacial',{exact:true});if(!await section.evaluate(n=>n.parentNode.open))await section.click()}
async function number(p,key,value){const el=p.locator('#lab-audio-'+key);await el.fill(String(value));await el.press('Tab')}
async function play(p,auto=false){
  if(!auto)await p.click('#lab-play')
  await p.getByText('Controle o jogador da Travessia dentro deste mundo.').waitFor()
}
async function enable(p){
  await p.locator('#lab-audio-enable').focus()
  await p.keyboard.press('Enter')
  await waitState(p,{state:'running',enabled:true})
  await p.locator('#lab-canvas').focus()
  const tick=Number(await p.locator('#lab-player-motion').getAttribute('data-tick'))
  await p.waitForFunction(t=>document.hasFocus()&&document.activeElement.id==='lab-canvas'&&Number(document.querySelector('#lab-player-motion').dataset.tick)>t,tick)
}
async function push(p){
  await p.waitForFunction(()=>document.querySelector('#lab-player-interaction').dataset.target==='1')
  assert.equal((await state(p)).emitted,'0')
  await p.keyboard.down('KeyE');await p.keyboard.down('KeyE')
  try{await p.waitForFunction(()=>Number(document.querySelector('#lab-player-interaction').dataset.committed)===1)}
  finally{await p.keyboard.up('KeyE')}
  await waitState(p,{emitted:1})
  await p.waitForFunction(()=>Number(document.querySelector('#lab-audio-runtime').dataset.peak)>0)
  const one=await state(p)
  assert.equal(one.emitted,'1')
  await leaveStudioOrPublished(p)
  await waitState(p,{enabled:false,active:0})
  return one
}
try{
  let p=await page(src);await p.getByText(/Plano de 64/).waitFor()
  assert.equal(await p.locator('#lab-audio-enable').isHidden(),true)
  assert.equal((await save(p)).audio,undefined)
  await load(p,{...base,entities:[entity]})
  // Author the real operation before binding the audio target.
  await p.locator('#ops-panel summary').click()
  await p.locator('#ops-kind').selectOption('interaction');await p.locator('#ops-entity').selectOption('1')
  await p.locator('#ops-label').fill('Mover caixa');await p.locator('#ops-add').click()
  await openPanel(p)
  await p.click('#lab-audio-add-cue');await number(p,'duration',1.2)
  await p.locator('#lab-audio-asset').selectOption('bell')
  await p.click('#lab-audio-add-emitter')
  await p.locator('#lab-audio-trigger').selectOption('push')
  assert.equal(await p.locator('#lab-audio-target').inputValue(),'1')
  // Preview explicit keyboard gesture, read native analyser (not physical sink).
  await p.locator('#lab-audio-preview').focus();await p.keyboard.press('Enter')
  await waitState(p,{state:'running',emitted:1})
  await p.waitForFunction(()=>Number(document.querySelector('#lab-audio-runtime').dataset.peak)>0)
  const preview=await state(p)
  await p.click('#lab-audio-stop');await waitState(p,{enabled:false,active:0})
  const authored=await save(p);assert.equal(authored.audio.emitters[0].trigger,'push')
  await load(p,authored);assert.deepEqual((await save(p)),authored)
  // Actual document validator refuses dangling audio/ops target removal.
  await p.locator('#lab-selection').selectOption('1');await p.click('#lab-remove')
  await p.locator('#lab-status[data-error]').waitFor()
  assert.deepEqual(await save(p),authored)
  await play(p);await enable(p);const first=await push(p);console.log('64 authored accepted',first)
  assert.deepEqual(await save(p),authored)
  const file=await publish(p,'audio64');await p.close()
  p=await page(file);await play(p,true);const embedded=await publishedSnapshot(p,authored)
  // Exported scene must not autoplay until explicit user action.
  assert.equal((await state(p)).enabled,'false')
  await enable(p);const reopened=await push(p);console.log('64 reopened accepted',reopened);await publishedSnapshot(p,authored,embedded);await p.close()
  // Old v1 document replacement belongs to the canonical Studio, not its published game.
  p=await page(src);await p.waitForSelector('#ws:not([inert])');await load(p,authored);assert.deepEqual(await save(p),authored)
  await load(p,base);assert.equal((await save(p)).audio,undefined)
  assert.equal(await p.locator('#lab-audio-enable').isHidden(),true)
  await p.close()
  // Static 256m authoring: manual source far from origin and actual zone near
  // current native camera, no physical event options.
  p=await page(src);await p.getByText(/Plano de 64/).waitFor()
  await p.selectOption('#lab-world-size','256');await openPanel(p)
  await p.click('#lab-audio-add-cue');await p.click('#lab-audio-add-emitter')
  await number(p,'position-x',120);await number(p,'position-z',-120)
  assert.deepEqual(await p.locator('#lab-audio-trigger option').allTextContents(),['Manual'])
  await p.click('#lab-audio-add-zone-cue');await p.click('#lab-audio-add-emitter')
  await number(p,'position-x',0);await number(p,'position-y',2);await number(p,'position-z',7);await number(p,'radius',12)
  const large=await save(p);assert.equal(large.worldSize,256);assert.equal(large.audio.emitters[0].position.x,120)
  await load(p,large);assert.deepEqual(await save(p),large)
  async function zone(p,auto=false){
    await play(p,auto);await enable(p)
    await waitState(p,{active:1,emitted:1})
    await p.waitForFunction(()=>Number(document.querySelector('#lab-audio-runtime').dataset.peak)>0)
    const inside=await state(p)
    await p.keyboard.down('ShiftLeft');await p.keyboard.down('KeyW')
    try{await p.waitForFunction(()=>Number(document.querySelector('#lab-player-motion').dataset.z)<-12)}
    finally{await p.keyboard.up('KeyW');await p.keyboard.up('ShiftLeft')}
    await waitState(p,{active:0,emitted:1})
    const outside=await state(p)
    await leaveStudioOrPublished(p)
    await waitState(p,{enabled:false,active:0})
    return {inside,outside}
  }
  const firstZone=await zone(p);console.log('256 authored zone',firstZone);assert.deepEqual(await save(p),large)
  const file256=await publish(p,'audio256');await p.close()
  p=await page(file256);const embedded256=await publishedSnapshot(p,large);const reopenedZone=await zone(p,true);await publishedSnapshot(p,large,embedded256)
  assert.equal(await p.locator('#lab-canvas').evaluate(c=>typeof c.__studioNavigationTest),'undefined')
  assert.deepEqual(issues,[]);assert.deepEqual(network,[])
  const result={preview,first,reopened,firstZone,reopenedZone,issues,network}
  await writeFile('dist/studio-audio-world-proof.json',JSON.stringify(result,null,2))
  console.log('Actual production Studio audio author/keyboard/accepted ops/256m zone/save/export PASS',JSON.stringify(result))
}finally{await browser.close();await rm(tmp,{recursive:true,force:true})}

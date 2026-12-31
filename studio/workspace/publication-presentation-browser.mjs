// Same authored world, native operations/HUD/inputs/audio, normal offline
// export in legacy, diagnostic, clean and clean+authored menu modes.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../tools/native-browser-audio.mjs'
import {traceFramebuffers,framebufferCheckpoint} from './framebuffer-trace.mjs'
const out=resolve(process.env.STUDIO_PUBLICATION_DIR??'dist/studio-publication-proof')
await mkdir(out,{recursive:true})
const errors=[],network=[],receipts=[];let browser,current,stage='initial'
async function open(file,label){
  browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,timeout:180000,args:[
    '--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
  const p=await newNativeAudioPage(browser,{offline:true,acceptDownloads:true,viewport:{width:1366,height:860}})
  current=p;p.setDefaultTimeout(120000);await traceFramebuffers(p,label)
  p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())})
  p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  await p.goto(pathToFileURL(resolve(file)).href,{waitUntil:'domcontentloaded'});return p
}
async function close(p){await p.close();await browser.close();browser=null}
const download=async(p,id)=>(await Promise.all([p.waitForEvent('download'),p.click(id)]))[0]
const save=async p=>JSON.parse(await readFile(await(await download(p,'#lab-save')).path(),'utf8'))
async function load(p,doc){
  await p.setInputFiles('#lab-file',{name:'publication-scene.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))})
  await p.getByText('Mundo carregado.',{exact:true}).waitFor()
}
async function publish(p,label){const file=join(out,label+'.html');await(await download(p,'#lab-publish')).saveAs(file);return file}
const title='Vigília <Noite & Lua>'
const base={version:1,world:'travessia-studio',relief:'flat',seed:42,amplitude:3,entities:[
  {id:1,kind:'block',x:0,y:0,z:5.4,yaw:0,scale:1,solid:true,dynamic:false}]}
const field=(p,id)=>p.locator('#lab-publication-'+id)
async function text(p,id,value){const input=p.locator(id);await input.fill(value);await input.press('Tab')}
const getVisible=async(p,id)=>p.locator(id).isVisible()
async function enter(p){
  // Clean mode hides the raw diagnostic output with CSS, but the actual
  // native body diagnostic and objective still report genuine accepted state.
  await p.waitForFunction(()=>!document.querySelector('#lab-player-motion').hidden&&document.querySelector('#lab-player-interaction').dataset.target==='1')
  await p.bringToFront();await p.focus('#lab-canvas')
  await p.waitForFunction(()=>document.hasFocus()&&document.activeElement===document.querySelector('#lab-canvas'))
  await p.waitForFunction(()=>document.querySelector('#studio-hud-hud-1-text')?.textContent==='0 / 2')
  return p.locator('#lab-player-motion').evaluate(n=>({...n.dataset}))
}
async function prove(p,{label,clean,controls,expected,menu=false}){
  stage=label+' actual start'
  if(menu){
    await p.waitForSelector('#lab-authored-session-menu[data-menu-state="home"]:not([hidden])')
    assert.equal(await p.locator('#lab-published-menu-title').textContent(),'Meu menu próprio')
    await p.click('#lab-session-action-play')
    await p.waitForSelector('#lab-authored-session-menu[hidden]',{state:'attached'})
  }
  const initial=await enter(p)
  if(expected){
    assert.deepEqual(await p.locator('#travessia-world').evaluate(n=>JSON.parse(n.textContent)),expected)
    assert.equal(await p.evaluate(()=>typeof window.lab),'undefined')
    assert.equal(await p.locator('#lab-publication-authoring').count(),0)
    assert.equal(await p.title(),expected.publicationProfile?.title??'Mundo da Travessia')
    const header=await p.locator('#studio-bar strong').evaluate(n=>({text:n.textContent,children:n.childElementCount}))
    assert.deepEqual(header,{text:expected.publicationProfile?.title??'Travessia',children:0})
  }
  for(const id of ['#lab-player-position','#lab-player-motion','#lab-status','#lab-audio-runtime'])
    assert.equal(await getVisible(p,id),!clean,label+' '+id)
  // The editor workspace has always reparented its own footer hint.
  // Only standalone exports use the legacy lab-controls element.
  const controlsId=expected?'#lab-controls':'#ws-hints'
  assert.equal(await getVisible(p,controlsId),controls,label+' controls')
  if(!expected)assert.match(await p.locator(controlsId).textContent(),/WASD mover/)
  for(const id of ['#lab-player-interaction','#lab-authored-hud','#ops-runtime','#lab-audio-enable'])
    assert.ok(await getVisible(p,id),label+' '+id)
  const hint=await p.locator('#lab-player-interaction').evaluate(n=>n.value)
  assert.match(hint,/E · Ativar checkpoint/);assert.equal(hint.includes('#1'),!clean)
  // Explicit trusted user gesture activates the actual native WebAudio
  // session. The clean policy is presentation-only, not an audio mute.
  await p.locator('#lab-audio-enable').click()
  await p.waitForFunction(()=>document.querySelector('#lab-audio-runtime').dataset.enabled==='true')
  assert.match(await p.locator('#lab-audio-enable').textContent(),/Silenciar sons/)
  await p.focus('#lab-canvas')
  await p.keyboard.press('KeyE')
  await p.waitForFunction(()=>document.querySelector('#studio-hud-hud-1-text')?.textContent==='1 / 2')
  assert.equal(await p.locator('#lab-player-interaction').getAttribute('data-committed'),'1')
  const objective=await p.locator('#ops-runtime').evaluate(n=>({text:n.textContent,title:n.title}))
  assert.match(objective.text,/Permanecer na área · 1 \/ 2/)
  assert.equal(/\(tick \d+\)/.test(objective.text),!clean)
  assert.equal(/Tick \d+/.test(objective.title),!clean)
  await p.keyboard.down('KeyS')
  try{await p.waitForFunction(()=>Math.abs(Number(document.querySelector('#lab-player-motion').dataset.z)-9)<.45)}
  finally{await p.keyboard.up('KeyS')}
  const moved=await p.locator('#lab-player-motion').evaluate(n=>({...n.dataset}))
  assert.ok(Number(moved.tick)>Number(initial.tick));assert.ok(Math.abs(Number(moved.z)-Number(initial.z))>1)
  await p.waitForFunction(()=>{const bar=document.querySelector('#ops-hold-progress');return !bar.hidden&&bar.value>0&&bar.value<bar.max})
  assert.ok(await p.locator('#ops-hold-progress').isVisible(),'actual hold progress must remain visible in all modes')
  const hold=await p.locator('#ops-hold-progress').evaluate(n=>({value:n.value,max:n.max}))
  assert.ok(hold.value>0&&hold.value<hold.max)
  await p.waitForFunction(()=>document.querySelector('#studio-hud-hud-1-text')?.textContent==='2 / 2')
  const done=await p.locator('#ops-runtime').textContent()
  assert.match(done,/Objetivos concluídos · 2 \/ 2/)
  const box=await p.locator('.studio-bottom').evaluate(n=>({width:n.getBoundingClientRect().width,viewport:innerWidth}))
  if(expected)assert.ok(clean?box.width<box.viewport*.65:box.width>box.viewport*.85,'clean bottom should be materially smaller')
  await framebufferCheckpoint(p,label+' actual accepted objective')
  await p.screenshot({path:join(out,label+'-play.png')})
  receipts.push({label,clean,controls,initial,moved,hint,objective,hold,done,box,audioEnabled:true})
  if(expected)assert.deepEqual(await p.locator('#travessia-world').evaluate(n=>JSON.parse(n.textContent)),expected)
}
try{
  const p=await open(process.env.STUDIO_PUBLICATION_HTML??'dist/studio.html','publication-editor')
  await p.waitForSelector('#ws:not([inert])');await p.click('#ws-panels');await load(p,base)
  stage='author actual objective, HUD and audio unlock'
  await p.locator('#ops-panel summary').click()
  const op=id=>p.locator('#ops-'+id)
  await op('kind').selectOption('interaction');await op('entity').selectOption('1');await op('label').fill('Ativar portão');await op('add').click()
  await op('kind').selectOption('hold');await op('x').fill('0');await op('z').fill('9');await op('radius').fill('1.3')
  await op('duration').fill('1.2');await op('label').fill('Permanecer na área');await op('add').click()
  await p.locator('#lab-hud-authoring summary').click();await p.click('#lab-hud-add-progress')
  const audio=p.getByText('Áudio espacial',{exact:true});if(!await audio.evaluate(n=>n.parentNode.open))await audio.click()
  await p.click('#lab-audio-add-cue');await p.click('#lab-audio-add-emitter')
  await p.locator('#lab-audio-trigger').selectOption('manual')
  const legacy=await save(p);assert.equal(legacy.publicationProfile,undefined);assert.equal(legacy.audio.emitters[0].trigger,'manual')
  const legacyFile=await publish(p,'legacy')
  stage='author clean presentation'
  await p.locator('#lab-publication-authoring summary').click();await p.click('#lab-publication-enable')
  await text(p,'#lab-publication-title',title);await field(p,'controls').uncheck()
  const clean=await save(p)
  assert.deepEqual(clean.publicationProfile,{version:1,title,mode:'clean',showControls:false})
  await text(p,'#lab-publication-title','');assert.match(await p.locator('#lab-publication-error').evaluate(n=>n.value),/Perfil de publicação inválido/)
  assert.deepEqual(await save(p),clean)
  await p.click('#lab-undo');assert.equal((await save(p)).publicationProfile.showControls,true)
  await p.click('#lab-redo');assert.deepEqual(await save(p),clean)
  await load(p,legacy);assert.equal((await save(p)).publicationProfile,undefined)
  await load(p,clean);assert.deepEqual(await save(p),clean)
  await p.screenshot({path:join(out,'authoring.png')})
  // Editor remains diagnostic even with explicitly authored clean profile.
  await p.click('#lab-play');await prove(p,{label:'editor-clean-profile',clean:false,controls:true})
  await p.keyboard.press('Escape');await p.waitForSelector('#ws:not([data-play])');assert.deepEqual(await save(p),clean)
  const cleanFile=await publish(p,'clean')
  await field(p,'mode').selectOption('diagnostic');await field(p,'controls').check()
  const diagnostic=await save(p);assert.deepEqual(diagnostic.publicationProfile,{...clean.publicationProfile,mode:'diagnostic',showControls:true})
  const diagnosticFile=await publish(p,'diagnostic')
  await load(p,clean)
  await p.locator('#lab-session-menu-authoring summary').click();await p.click('#lab-session-menu-enable')
  await text(p,'#lab-session-menu-title','Meu menu próprio')
  const combined=await save(p),combinedFile=await publish(p,'clean-menu')
  assert.deepEqual(combined.publicationProfile,clean.publicationProfile)
  await close(p)
  for(const [label,file,expected,mode,controls,menu] of [
    ['legacy',legacyFile,legacy,false,true,false],
    ['diagnostic',diagnosticFile,diagnostic,false,true,false],
    ['clean',cleanFile,clean,true,false,false],
    ['clean-menu',combinedFile,combined,true,false,true]
  ]){
    const page=await open(file,'publication-'+label);await prove(page,{label,expected,clean:mode,controls,menu});await close(page)
  }
  assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  for(const row of receipts){assert.equal(Number(row.initial.x),0);assert.equal(Number(row.initial.z),7)}
  await writeFile(join(out,'receipts.json'),JSON.stringify({receipts,errors,network},null,2))
  console.log('Native clean/diagnostic/legacy/clean+menu publication, editor diagnostics, unchanged objective/HUD/audio/native motion PASS')
}catch(error){
  console.error('Publication proof failed',stage,errors,await current?.evaluate(()=>({status:document.querySelector('#lab-status')?.textContent,mode:document.querySelector('#lab-panel')?.dataset.publicationMode,menu:document.querySelector('#lab-authored-session-menu')?.dataset.menuState,motion:{...document.querySelector('#lab-player-motion')?.dataset}})).catch(()=>null))
  await current?.screenshot({path:join(out,'failure.png')}).catch(()=>{})
  throw error
}finally{await browser?.close()}

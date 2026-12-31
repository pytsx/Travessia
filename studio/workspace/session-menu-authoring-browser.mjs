// Actual authoring, save/reopen, ordinary offline menu/start/replay, and
// independent legacy autoplay. No test API or fake game/session events.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {traceFramebuffers,framebufferCheckpoint} from './framebuffer-trace.mjs'
const out=resolve(process.env.STUDIO_SESSION_MENU_DIR??'dist/studio-session-menu-proof')
await mkdir(out,{recursive:true})
const errors=[],network=[],receipts=[];let browser,current,stage='initial'
async function open(file,label){
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN,timeout:180000,args:[
    '--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
  const p=await browser.newPage({offline:true,acceptDownloads:true,viewport:{width:1366,height:860}})
  current=p;p.setDefaultTimeout(120000);await traceFramebuffers(p,label)
  p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())})
  p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  await p.goto(pathToFileURL(resolve(file)).href,{waitUntil:'domcontentloaded'})
  return p
}
async function close(p){await p.close();await browser.close();browser=null}
const download=async(p,selector)=>(await Promise.all([p.waitForEvent('download'),p.click(selector)]))[0]
const save=async p=>JSON.parse(await readFile(await(await download(p,'#lab-save')).path(),'utf8'))
async function load(p,doc){
  await p.setInputFiles('#lab-file',{name:'session-menu-scene.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))})
  await p.getByText('Mundo carregado.',{exact:true}).waitFor()
}
const base={version:1,world:'travessia-studio',relief:'flat',seed:42,amplitude:3,entities:[
  {id:1,kind:'block',x:0,y:0,z:5.4,yaw:0,scale:1,solid:true,dynamic:false}]}
const goal=p=>p.locator('#studio-hud-hud-1-text')
const menu=p=>p.locator('#lab-authored-session-menu')
async function textField(p,key,value){const input=p.locator('#lab-session-menu-'+key);await input.fill(value);await input.press('Tab')}
async function enter(p){
  await p.waitForFunction(()=>!document.querySelector('#lab-player-motion').hidden&&document.querySelector('#lab-player-interaction').dataset.target==='1')
  await p.bringToFront()
  await p.waitForFunction(()=>document.activeElement===document.querySelector('#lab-canvas')&&document.hasFocus())
  await p.waitForFunction(()=>document.querySelector('#studio-hud-hud-1-text')?.textContent==='0 / 1')
  const body=await p.locator('#lab-player-motion').evaluate(n=>({...n.dataset}))
  assert.ok(Number.isFinite(Number(body.z))&&Number.isFinite(Number(body.x)))
  return body
}
async function accept(p){
  await p.keyboard.press('KeyE')
  await p.waitForFunction(()=>document.querySelector('#studio-hud-hud-1-text')?.textContent==='1 / 1')
  assert.equal(await p.locator('#lab-player-interaction').getAttribute('data-committed'),'1')
}
try{
  const p=await open(process.env.STUDIO_SESSION_MENU_HTML??'dist/studio.html','session-menu-editor')
  await p.waitForSelector('#ws:not([inert])');await p.click('#ws-panels');await load(p,base)
  stage='author actual objective and HUD'
  await p.locator('#ops-panel summary').click()
  const op=id=>p.locator('#ops-'+id)
  await op('kind').selectOption('interaction');await op('entity').selectOption('1');await op('label').fill('Ativar portão');await op('add').click()
  await p.locator('#lab-hud-authoring summary').click();await p.click('#lab-hud-add-progress')
  const legacy=await save(p);assert.equal(legacy.sessionMenu,undefined)
  const legacyFile=join(out,'legacy-world.html');await(await download(p,'#lab-publish')).saveAs(legacyFile)
  stage='author menu'
  await p.locator('#lab-session-menu-authoring summary').click();await p.click('#lab-session-menu-enable')
  await textField(p,'title','Vigília de prova')
  await textField(p,'subtitle','Um mundo de autoria declarativa')
  await textField(p,'startLabel','Entrar na vigília')
  await textField(p,'replayLabel','Recomeçar a vigília')
  await p.check('#lab-session-menu-help-enabled')
  await textField(p,'help-label','Manual')
  await textField(p,'help-text','WASD move · E ativa o portão')
  await textField(p,'help-backLabel','Voltar ao início')
  const authored=await save(p)
  assert.deepEqual(authored.sessionMenu,{version:1,title:'Vigília de prova',subtitle:'Um mundo de autoria declarativa',
    startLabel:'Entrar na vigília',replayLabel:'Recomeçar a vigília',help:{label:'Manual',text:'WASD move · E ativa o portão',backLabel:'Voltar ao início'}})
  await textField(p,'title','');assert.match(await p.locator('#lab-session-menu-error').evaluate(n=>n.value),/Menu do jogo inválido/)
  assert.deepEqual(await save(p),authored)
  await p.click('#lab-undo');assert.equal((await save(p)).sessionMenu.help.backLabel,'Voltar')
  await p.click('#lab-redo');assert.deepEqual(await save(p),authored)
  await load(p,legacy);assert.equal((await save(p)).sessionMenu,undefined)
  await load(p,authored);assert.deepEqual(await save(p),authored)
  await p.screenshot({path:join(out,'authoring.png')})
  stage='native editor still direct-play'
  await p.click('#lab-play');await enter(p);assert.ok(!(await menu(p).isVisible()));await accept(p)
  await p.keyboard.press('Escape');await p.waitForSelector('#ws:not([data-play])');assert.deepEqual(await save(p),authored)
  const file=join(out,'authored-menu-world.html');await(await download(p,'#lab-publish')).saveAs(file)
  await close(p)
  stage='normal offline authored menu'
  const exported=await open(file,'session-menu-export')
  assert.equal(await exported.evaluate(()=>typeof window.lab),'undefined')
  await exported.waitForSelector('#lab-authored-session-menu[data-menu-state="home"]:not([hidden])')
  const embedded=()=>exported.locator('#travessia-world').evaluate(n=>JSON.parse(n.textContent))
  assert.deepEqual(await embedded(),authored);assert.equal(await exported.title(),'Vigília de prova')
  assert.equal(await exported.locator('#lab-published-menu-title').textContent(),'Vigília de prova')
  assert.equal(await exported.locator('#lab-published-menu-subtitle').textContent(),'Um mundo de autoria declarativa')
  assert.equal(await exported.locator('#lab-session-action-play').textContent(),'Entrar na vigília')
  assert.ok(await exported.locator('#lab-canvas').evaluate(n=>n.inert))
  assert.ok(await exported.locator('.studio-bottom').evaluate(n=>n.inert))
  assert.equal(await exported.locator('#lab-session-menu-authoring').count(),0,'authoring panel is editor-only')
  assert.ok(!(await exported.locator('#lab-player-motion').isVisible()))
  await exported.screenshot({path:join(out,'menu-home.png')})
  await exported.keyboard.press('KeyW');assert.ok(!(await exported.locator('#lab-player-motion').isVisible()))
  await exported.click('#lab-session-action-help')
  await exported.waitForSelector('#lab-authored-session-menu[data-menu-state="help"]')
  assert.equal(await exported.locator('#lab-published-menu-subtitle').textContent(),'WASD move · E ativa o portão')
  await exported.screenshot({path:join(out,'menu-help.png')})
  await exported.click('#lab-session-action-back')
  await exported.waitForSelector('#lab-authored-session-menu[data-menu-state="home"]')
  stage='actual native start and accepted objective';console.log(stage)
  await exported.click('#lab-session-action-play')
  await exported.waitForSelector('#lab-authored-session-menu[hidden]',{state:'attached'})
  const initial=await enter(exported);assert.ok(!(await exported.locator('.studio-bottom').evaluate(n=>n.inert)));await accept(exported)
  await exported.keyboard.down('KeyS')
  try{await exported.waitForFunction(z=>Math.abs(Number(document.querySelector('#lab-player-motion').dataset.z)-z)>1,Number(initial.z))}
  finally{await exported.keyboard.up('KeyS')}
  const moved=await exported.locator('#lab-player-motion').evaluate(n=>({...n.dataset}))
  await exported.screenshot({path:join(out,'actual-play.png')})
  stage='actual native leave and replay';console.log(stage)
  await exported.keyboard.press('Escape')
  await exported.waitForSelector('#lab-authored-session-menu[data-menu-state="replay"]:not([hidden])')
  assert.equal(await exported.locator('#lab-session-action-play').textContent(),'Recomeçar a vigília')
  assert.ok(!(await exported.locator('#lab-authored-hud').isVisible()));assert.ok(!(await exported.locator('#lab-player-motion').isVisible()))
  await exported.screenshot({path:join(out,'menu-replay.png')})
  await exported.click('#lab-session-action-play');await exported.waitForSelector('#lab-authored-session-menu[hidden]',{state:'attached'})
  const restarted=await enter(exported)
  assert.ok(Math.hypot(Number(initial.x)-Number(restarted.x),Number(initial.z)-Number(restarted.z))<.1,'actual reset returns player to authored spawn')
  assert.ok(Number(restarted.tick)<Number(moved.tick),'actual simulation time reset')
  await accept(exported);assert.deepEqual(await embedded(),authored)
  receipts.push({authoring:authored.sessionMenu,initial,moved,restarted,reaccepted:true})
  await framebufferCheckpoint(exported,'authored menu native replay')
  await close(exported)
  stage='legacy normal offline direct entry';console.log(stage)
  const old=await open(legacyFile,'session-menu-legacy')
  assert.deepEqual(await old.locator('#travessia-world').evaluate(n=>JSON.parse(n.textContent)),legacy)
  await enter(old);assert.ok(!(await menu(old).isVisible()));assert.equal(await old.locator('#lab-session-menu-authoring').count(),0);await accept(old)
  receipts.push({legacyDirect:true,lab:await old.evaluate(()=>typeof window.lab)})
  await framebufferCheckpoint(old,'legacy direct play')
  assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  await writeFile(join(out,'receipts.json'),JSON.stringify({receipts,errors,network},null,2))
  console.log('Studio authored native menu, help/start/replay actual reset, same document and legacy direct play PASS')
}catch(error){
  console.error('Studio menu proof failed',stage,errors,await current?.evaluate(()=>({status:document.querySelector('#lab-status')?.textContent,menu:document.querySelector('#lab-authored-session-menu')?.dataset.menuState,motion:{...document.querySelector('#lab-player-motion')?.dataset}})).catch(()=>null))
  await current?.screenshot({path:join(out,'failure.png')}).catch(()=>{})
  throw error
}finally{await browser?.close()}

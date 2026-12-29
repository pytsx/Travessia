// Actual canonical editor → exported offline player, no instrumentation or
// state injection. Authoring only in Studio; no old edit mode in published game.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../tools/native-browser-audio.mjs'
import {pathToFileURL} from 'node:url'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {traceFramebuffers,framebufferCheckpoint} from './framebuffer-trace.mjs'
const out=resolve(process.env.STUDIO_GAME_ONLY_PROOF??'dist/studio-game-only-proof');await mkdir(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,timeout:180000,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const errors=[],network=[],receipts=[]
let current,stage='author'
const download=async(p,id)=>(await Promise.all([p.waitForEvent('download'),p.click(id)]))[0]
const save=async p=>JSON.parse(await readFile(await(await download(p,'#lab-save')).path(),'utf8'))
const menu='#lab-authored-session-menu'
const forbidden=['#ws','#lab-tools','#lab-menu','#lab-command','#lab-selection','#lab-transform','#lab-file','#lab-save','#lab-open','#lab-publish','#lab-run','#lab-undo','#lab-audio-mount','#lab-operations-mount','#studio-game-package','#divina-comedia','#titanic']
async function open(file,label){
 const p=await newNativeAudioPage(browser,{offline:true,acceptDownloads:true,viewport:{width:1120,height:720}});current=p;p.setDefaultTimeout(120000)
 await traceFramebuffers(p,label)
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await p.goto(pathToFileURL(resolve(file)).href,{waitUntil:'domcontentloaded'});return p
}
async function absent(p){
 for(const id of forbidden)assert.equal(await p.locator(id).count(),0,id)
 assert.deepEqual(await p.evaluate(()=>[typeof document.getElementById('lab-panel').workspacePort,typeof window.lab,typeof window.__studioTransformTest,typeof document.getElementById('lab-canvas').__studioActorPoolTest]),['undefined','undefined','undefined','undefined'])
}
const embedded=p=>p.locator('#travessia-world').evaluate(n=>JSON.parse(n.textContent))
const pose=p=>p.locator('#lab-player-motion').evaluate(n=>({...n.dataset}))
async function entered(p){
 await p.waitForSelector('#lab-panel[data-session="playing"]')
 await p.waitForFunction(()=>!document.querySelector('#lab-player-motion').hidden&&document.querySelector('#lab-player-interaction').dataset.target==='1')
 await p.focus('#lab-canvas');await p.waitForFunction(()=>document.hasFocus()&&document.activeElement.id==='lab-canvas')
 await p.waitForFunction(()=>document.querySelector('#studio-hud-hud-1-text')?.textContent==='0 / 1')
 return pose(p)
}
async function play(p){
 const initial=await entered(p)
 assert.equal(await p.locator('#lab-audio-runtime').getAttribute('data-enabled'),'false')
 await p.locator('#lab-audio-enable').click();await p.waitForFunction(()=>document.querySelector('#lab-audio-runtime').dataset.enabled==='true')
 // Unlocking audio blurs the canvas and the native host cancels its last
 // resolved interaction. Wait for an actual newly drawn fixed-tick prompt
 // after restoring focus before using a single trusted E edge.
 await p.focus('#lab-canvas');const refocusTick=Number((await pose(p)).tick)
 await p.waitForFunction(t=>document.hasFocus()&&document.activeElement.id==='lab-canvas'&&Number(document.querySelector('#lab-player-motion').dataset.tick)>t&&document.querySelector('#lab-player-interaction').dataset.target==='1',refocusTick)
 const reacquiredTick=Number((await pose(p)).tick)
 await p.evaluate(()=>{window.__gameOnlyKeyReceipt=[];const observe=e=>{if(e.code!=='KeyE')return;window.__gameOnlyKeyReceipt.push({type:e.type,trusted:e.isTrusted,time:e.timeStamp,focus:document.activeElement?.id,tick:Number(document.querySelector('#lab-player-motion').dataset.tick),target:document.querySelector('#lab-player-interaction').dataset.target});if(e.type==='keyup'){window.removeEventListener('keydown',observe,true);window.removeEventListener('keyup',observe,true)}};window.addEventListener('keydown',observe,true);window.addEventListener('keyup',observe,true)})
 await p.keyboard.press('KeyE')
 const keyReceipt=await p.evaluate(()=>{const receipt=window.__gameOnlyKeyReceipt;delete window.__gameOnlyKeyReceipt;return receipt})
 console.log('native interaction input',JSON.stringify({refocusTick,reacquiredTick,keyReceipt}))
 assert.deepEqual(keyReceipt.map(e=>[e.type,e.trusted,e.focus]),[['keydown',true,'lab-canvas'],['keyup',true,'lab-canvas']])
 assert.ok(keyReceipt[0].tick>=reacquiredTick&&reacquiredTick>refocusTick&&keyReceipt[0].target==='1')
 await p.waitForFunction(()=>document.querySelector('#studio-hud-hud-1-text')?.textContent==='1 / 1')
 assert.equal(await p.locator('#lab-player-interaction').getAttribute('data-committed'),'1')
 await p.keyboard.down('KeyS');try{await p.waitForFunction(z=>Number(document.querySelector('#lab-player-motion').dataset.z)>z+1,Number(initial.z))}finally{await p.keyboard.up('KeyS')}
 const moved=await pose(p);await absent(p)
 return {initial,moved,refocusTick,reacquiredTick,keyReceipt}
}
async function verify(p,doc,authored){
 await absent(p);assert.deepEqual(await embedded(p),doc)
 if(authored){
  await p.waitForSelector(menu+'[data-menu-state="home"]:not([hidden])')
  await p.click('#lab-session-action-help');await p.waitForSelector(menu+'[data-menu-state="help"]')
  assert.match(await p.locator('#lab-published-menu-subtitle').textContent(),/WASD/)
  await p.click('#lab-session-action-back');await p.click('#lab-session-action-play')
 }
 const first=await play(p)
 await p.keyboard.press('Escape');await p.waitForSelector(menu+'[data-menu-state="replay"]:not([hidden])')
 assert.equal(await p.locator('#lab-session-action-play').textContent(),authored?doc.sessionMenu.replayLabel:'Jogar novamente')
 assert.equal(await p.locator('#lab-player-motion').isVisible(),false)
 assert.equal(await p.locator('#lab-audio-runtime').getAttribute('data-enabled'),'false')
 for(const key of ['KeyM','Delete','Control+z'])await p.keyboard.press(key)
 await absent(p);assert.deepEqual(await embedded(p),doc)
 await p.click('#lab-session-action-play')
 const replay=await play(p);assert.ok(Math.abs(Number(replay.initial.z)-Number(first.initial.z))<.01)
 assert.equal(Number(replay.initial.dashCount),0)
 assert.deepEqual(await embedded(p),doc)
 await p.screenshot({path:join(out,authored?'authored-replay.png':'automatic-replay.png')})
 await framebufferCheckpoint(p,authored?'authored-game-only':'automatic-game-only')
 return {first,replay}
}
try{
 const author=await open(process.env.STUDIO_GAME_ONLY_EDITOR??'dist/studio.html','editor')
 await author.waitForSelector('#ws:not([inert])')
 const base={version:1,world:'travessia-studio',relief:'flat',seed:42,amplitude:3,entities:[{id:1,kind:'block',x:0,y:0,z:5.4,yaw:0,scale:1,solid:true,dynamic:false}]}
 await author.setInputFiles('#lab-file',{name:'game-only.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(base))})
 await author.getByText('Mundo carregado.',{exact:true}).waitFor()
 await author.locator('#ops-panel summary').click();await author.selectOption('#ops-kind','interaction');await author.selectOption('#ops-entity','1');await author.fill('#ops-label','Ativar portão');await author.click('#ops-add')
 await author.locator('#lab-hud-authoring summary').click();await author.click('#lab-hud-add-progress')
 await author.getByText('Áudio espacial',{exact:true}).click();await author.click('#lab-audio-add-cue');await author.click('#lab-audio-add-emitter')
 const legacy=await save(author);assert.equal(legacy.sessionMenu,undefined);assert.equal(legacy.audio.emitters.length,1)
 const legacyFile=join(out,'automatic.html');await(await download(author,'#lab-publish')).saveAs(legacyFile)
 await author.locator('#lab-session-menu-authoring summary').click();await author.click('#lab-session-menu-enable')
 await author.check('#lab-session-menu-help-enabled')
 const help=author.locator('#lab-session-menu-help-text');await help.fill('WASD move · E ativa o portão');await help.press('Tab')
 const authored=await save(author);assert.ok(authored.sessionMenu)
 await author.click('#lab-undo');assert.notDeepEqual(await save(author),authored);await author.click('#lab-redo');assert.deepEqual(await save(author),authored)
 const authoredFile=join(out,'authored.html');await(await download(author,'#lab-publish')).saveAs(authoredFile);await author.close()
 for(const [file,doc,authoredMenu] of [[legacyFile,legacy,false],[authoredFile,authored,true]]){
  stage=authoredMenu?'authored published':'automatic published';console.log(stage)
  const p=await open(file,stage);const receipt=await verify(p,doc,authoredMenu)
  receipts.push({authoredMenu,...receipt});await p.close()
 }
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 await writeFile(join(out,'proof.json'),JSON.stringify({receipts,errors,network},null,2))
 console.log('Actual game-only export: automatic and authored menu, no editor DOM or API, native objective/audio/travel/replay PASS')
}catch(error){console.error(stage,errors,network,await current?.evaluate(()=>({status:document.querySelector('#lab-status')?.textContent,session:document.querySelector('#lab-panel')?.dataset.session,pose:{...document.querySelector('#lab-player-motion')?.dataset}})).catch(()=>null));throw error}finally{await browser.close()}

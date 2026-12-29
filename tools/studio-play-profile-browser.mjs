import {publishedSnapshot,leaveStudioOrPublished} from './studio-published-test.mjs'
import {studioPane,studioControl,studioDrawer,studioChoose} from './studio-workspace-test.mjs'
// Native production authoring/save/open/play/export; test build additionally
// reads actual camera transform. No injected input timestamp or player state.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {readFile,mkdtemp,writeFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
const release=process.env.STUDIO_PROFILE_RELEASE==='1'
const source=resolve(release?'dist/studio.html':'dist/test-workspace.html')
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const temp=await mkdtemp(join(tmpdir(),'play-profile-')),errors=[],network=[],summary=[]
const base={version:1,world:'travessia-studio',relief:'flat',seed:42,amplitude:3,entities:[]}
async function page(file){const p=await browser.newPage({offline:true,viewport:{width:1024,height:700},acceptDownloads:true});p.setDefaultTimeout(120000);p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())});await p.goto(pathToFileURL(file).href,{waitUntil:'domcontentloaded'});return p}
const save=async p=>{const[d]=await Promise.all([p.waitForEvent('download'),p.click('#lab-save')]);return JSON.parse(await readFile(await d.path(),'utf8'))}
const load=async(p,doc)=>{await p.locator('#lab-file').setInputFiles({name:'world.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});await p.getByText('Mundo carregado.',{exact:true}).waitFor()}
const field=(p,key)=>p.locator('#lab-play-profile-'+key)
const number=async(p,key,value)=>{await field(p,key).fill(String(value));await field(p,key).press('Tab')}
const openPanel=async p=>{await studioPane(p,'world');const s=p.getByText('Perfil de jogador e câmera',{exact:true});if(!await s.evaluate(n=>n.parentNode.open))await s.click()}
const enter=async(p,auto=false)=>{if(!auto)await p.click('#lab-play');await p.getByText('Controle o jogador da Travessia dentro deste mundo.').waitFor();await p.waitForFunction(()=>!!document.querySelector('#lab-player-motion').dataset.tick)}
const pose=p=>p.locator('#lab-canvas').evaluate(c=>c.dataset.playCamera?JSON.parse(c.dataset.playCamera):null)
const motion=p=>p.locator('#lab-player-motion').evaluate(o=>({...o.dataset}))
const stop=p=>p.waitForFunction(()=>Number(document.querySelector('#lab-player-motion').dataset.speed)<.05)
const tick=async(p,n)=>p.waitForFunction(n=>Number(document.querySelector('#lab-player-motion').dataset.tick)>=n,n)
async function play(p,auto=false){
 await enter(p,auto)
 if(release)assert.equal(await pose(p),null)
 else{
  const cam=await pose(p);assert.equal(cam.third,true);assert.equal(cam.fov,77);assert.equal(cam.external,true)
  assert.ok(cam.position[0]<-.3&&cam.position[2]>12)
  await p.keyboard.press('KeyV');await p.waitForFunction(()=>JSON.parse(document.querySelector('#lab-canvas').dataset.playCamera).third===false)
  assert.equal((await pose(p)).fov,77)
  await p.keyboard.press('KeyV');await p.waitForFunction(()=>JSON.parse(document.querySelector('#lab-canvas').dataset.playCamera).third===true)
 }
 // Trusted reserved browser chord: no movement, no dash. The content must
 // not consume it as a game gesture or silently override browser ownership.
 const before=await motion(p);await p.keyboard.down('ControlLeft');await p.keyboard.press('KeyW');await p.keyboard.up('ControlLeft')
 await tick(p,Number(before.tick)+8);const reserved=await motion(p);assert.equal(reserved.dashCount,before.dashCount);assert.ok(Math.hypot(Number(reserved.x)-Number(before.x),Number(reserved.z)-Number(before.z))<.03)
 await p.keyboard.down('KeyW')
 try{await p.waitForFunction(()=>Number(document.querySelector('#lab-player-motion').dataset.speed)>4.4)
  await p.keyboard.down('ShiftLeft')
  await p.waitForFunction(()=>Number(document.querySelector('#lab-player-motion').dataset.speed)>6.8)
 }finally{await p.keyboard.up('ShiftLeft');await p.keyboard.up('KeyW')}
 await stop(p)
 // Focus loss while held must not revive movement until physical release.
 await p.keyboard.down('KeyW')
 await p.waitForFunction(()=>Number(document.querySelector('#lab-player-motion').dataset.speed)>1)
 await p.locator('#lab-canvas').evaluate(c=>c.blur());await stop(p)
 await p.locator('#lab-canvas').focus();const stopped=await motion(p);await tick(p,Number(stopped.tick)+8)
 const after=await motion(p);assert.ok(Math.hypot(Number(after.x)-Number(stopped.x),Number(after.z)-Number(stopped.z))<.03)
 await p.keyboard.up('KeyW')
 await leaveStudioOrPublished(p)
 assert.equal(await pose(p),null)
 return {reserved,stopped,after}
}
try{
 for(const size of (release?[64,256]:[64])){
  let p=await page(source);await p.waitForSelector('#ws:not([inert])');await studioPane(p,'world')
  const legacy=await save(p);assert.equal(legacy.playProfile,undefined)
  if(size===256)await p.selectOption('#lab-world-size','256')
  await openPanel(p)
  await field(p,'startPOV').selectOption('third')
  await number(p,'fov',77);await number(p,'distance',6);await number(p,'shoulder',-.55)
  await number(p,'response',12);await number(p,'lookSensitivity',.004);await number(p,'doubleTapMs',400)
  const authored=await save(p);assert.equal(authored.playProfile.camera.fov,77);assert.equal(authored.playProfile.input.doubleTapMs,400)
  await number(p,'fov',180);assert.match(await field(p,'error').evaluate(n=>n.value),/Perfil/)
  assert.deepEqual(await save(p),authored)
  await p.click('#lab-undo');assert.equal((await save(p)).playProfile.input.doubleTapMs,250)
  await p.click('#lab-redo');assert.deepEqual(await save(p),authored)
  await p.click('#lab-play-profile-reset');assert.equal((await save(p)).playProfile,undefined)
  await p.click('#lab-undo');assert.deepEqual(await save(p),authored)
  await load(p,authored);await openPanel(p);assert.deepEqual(await save(p),authored)
  await p.emulateMedia({reducedMotion:'reduce'});await p.waitForFunction(()=>document.querySelector('#lab-play-profile-device').value.includes('movimento reduzido'));assert.deepEqual(await save(p),authored)
  await p.emulateMedia({reducedMotion:'no-preference'})
  const first=await play(p);assert.deepEqual(await save(p),authored)
  const[d]=await Promise.all([p.waitForEvent('download'),p.click('#lab-publish')]),file=join(temp,'profile'+size+'.html');await d.saveAs(file);await p.close()
  p=await page(file);const embedded=await publishedSnapshot(p,authored);const replay=await play(p,true);await publishedSnapshot(p,authored,embedded);await p.close()
  p=await page(source);await p.waitForSelector('#ws:not([inert])');await load(p,authored);assert.deepEqual(await save(p),authored)
  await load(p,base);assert.equal((await save(p)).playProfile,undefined)
  await p.close();summary.push({size,first,replay,profile:authored.playProfile})
  console.log('Actual offline play profile',size,release?'production':'test',JSON.stringify(summary.at(-1)))
 }
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 await writeFile('dist/studio-play-profile-proof-'+(release?'release':'test')+'.json',JSON.stringify({summary,errors,network},null,2))
}finally{await browser.close();await rm(temp,{recursive:true,force:true})}

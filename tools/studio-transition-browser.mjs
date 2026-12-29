// Actual offline Studio document + native controls, shared render roots and
// the same physical world. No teleport, no simulation implementation import.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { readFile } from 'node:fs/promises'
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
  const page=await browser.newPage({offline:true,viewport:{width:1100,height:740}})
  const issues=[]
  page.on('pageerror',e=>issues.push(e.message));page.on('console',m=>{if(m.type()==='error')issues.push(m.text().slice(0,300))})
  page.on('request',r=>{if(/^https?:/.test(r.url()))issues.push(r.url())})
  page.setDefaultTimeout(120000)
  await page.goto(pathToFileURL('dist/test-workspace.html').href,{waitUntil:'domcontentloaded'})
  await page.waitForSelector('#ws:not([inert])')
  const entity=(id,kind,x,z)=>({id,kind,x,z,y:0,scale:1,yaw:0,solid:true})
  const doc={version:1,world:'travessia-studio',relief:'flat',seed:42,amplitude:3,entities:[
    entity(1,'block',6,-16),entity(2,'block',6,16),entity(3,'ball',4,0),entity(4,'platform',-4,0)]}
  await page.setInputFiles('#lab-file',{name:'segments.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))})
  await page.getByText('Mundo carregado.').waitFor()
  const save=async()=>{const [file]=await Promise.all([page.waitForEvent('download'),page.click('#lab-save')]);return JSON.parse(await readFile(await file.path(),'utf8'))}
  const original=await save()
  const roots=()=>page.evaluate(()=>window.__studioTransformTest.segmentObjects())
  const initial=await roots()
  const enter=async()=>{await page.click('#ws-world');const player=page.locator('#ws-world-page details').filter({has:page.locator('#lab-transition-preview')});if(!(await player.getAttribute('open')!==null))await player.locator(':scope > summary').click();await page.check('#lab-transition-preview');await page.click('#lab-play');await page.getByText('Controle o jogador da Travessia dentro deste mundo.').waitFor();await page.waitForFunction(()=>!!document.querySelector('#lab-player-transition').dataset.state)}
  const state=()=>page.locator('#lab-player-transition').evaluate(n=>JSON.parse(n.dataset.state))
  const waitZone=async(zone,exclusive)=>page.waitForFunction(({zone,exclusive})=>{
    const raw=document.querySelector('#lab-player-transition').dataset.state
    if(!raw)return false
    const s=JSON.parse(raw);return s.current===zone&&(!exclusive||s.active.length===1)
  },{zone,exclusive},{polling:100})
  await enter()
  await waitZone('positive',true)
  let s=await state()
  assert.deepEqual(s.sharedIds,[3,4])
  const shared=s.objects.find(o=>o.id===3), platform=s.objects.find(o=>o.id===4)
  assert.equal(s.objects.find(o=>o.id===1).visible,false)
  assert.equal(shared.identity,initial.find(o=>o.id===3).identity)
  assert.equal(platform.identity,initial.find(o=>o.id===4).identity)
  const cameraOffset=()=>page.evaluate(()=>{const p=document.querySelector('#lab-player-motion').dataset,cam=window.__studioTransformTest.state().cameraPosition;return cam[2]-Number(p.z)})
  const before=await cameraOffset()
  await page.keyboard.down('KeyW');await waitZone('negative',true);await page.keyboard.up('KeyW')
  s=await state()
  assert.equal(s.objects.find(o=>o.id===1).visible,true)
  assert.equal(s.objects.find(o=>o.id===2).visible,false)
  assert.equal(s.objects.find(o=>o.id===3).identity,shared.identity)
  assert.equal(s.objects.find(o=>o.id===3).visible,true)
  assert.equal(s.objects.find(o=>o.id===3).references,1)
  assert.equal(s.objects.find(o=>o.id===4).identity,platform.identity)
  assert.ok(Math.abs((await cameraOffset())-before)<.6,'camera remains attached to the native body')
  await page.keyboard.down('KeyS');await waitZone('positive',true);await page.keyboard.up('KeyS')
  s=await state();assert.equal(s.visited,3)
  assert.equal(s.objects.find(o=>o.id===2).visible,true)
  assert.equal(s.objects.find(o=>o.id===3).identity,shared.identity)
  assert.ok(Math.abs(s.objects.find(o=>o.id===3).position[2]-shared.position[2])<.01,'native shared body was not reset')
  await page.keyboard.press('Escape');await page.waitForSelector('#ws:not([data-play])');await page.locator('#ws-mode span').getByText('Edição',{exact:true}).waitFor()
  const restored=await roots()
  assert.deepEqual(restored.map(o=>[o.id,o.identity,o.visible]),initial.map(o=>[o.id,o.identity,true]))
  assert.deepEqual(await save(),original)
  await enter();await waitZone('positive',true);assert.equal((await state()).visited,1)
  await page.keyboard.press('Escape');await page.waitForSelector('#ws:not([data-play])');await page.locator('#ws-mode span').getByText('Edição',{exact:true}).waitFor()
  assert.deepEqual(issues,[])
  console.log('Studio native continuous authored segments: out/back, shared root/body retained, camera attached, reset/edit/save unchanged')
}finally{await browser.close()}

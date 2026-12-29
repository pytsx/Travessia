// Real offline Studio entry, real keyboard and controls; no simulation
// imports or player position writes from the browser test.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { readFile } from 'node:fs/promises'

const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'] })
try {
  const page=await browser.newPage({offline:true,viewport:{width:1100,height:740}})
  page.setDefaultTimeout(120000)
  const errors=[], external=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',e=>{if(e.type()==='error')errors.push(e.text())})
  page.on('request',r=>{if(/^https?:/.test(r.url()))external.push(r.url())})
  await page.goto(pathToFileURL('dist/test-workspace.html').href,{waitUntil:'domcontentloaded'})
  await page.waitForSelector('#ws:not([inert])')
  const entity=(id,extra={})=>({id,kind:'block',x:0,z:5.4,y:0,scale:1,yaw:0,
    solid:true,dynamic:true,...extra})
  const doc=entities=>({version:1,world:'travessia-studio',relief:'flat',seed:42,amplitude:3,entities})
  const load=async authored=>{
    await page.setInputFiles('#lab-file',{name:'interaction.json',mimeType:'application/json',
      buffer:Buffer.from(JSON.stringify(authored))})
    await page.getByText('Mundo carregado.').waitFor()
  }
  const save=async()=>{
    const [download]=await Promise.all([page.waitForEvent('download'),page.click('#lab-save')])
    return JSON.parse(await readFile(await download.path(),'utf8'))
  }
  const enter=async()=>{
    await page.click('#lab-play')
    await page.getByText('Controle o jogador da Travessia dentro deste mundo.').waitFor()
    await page.locator('#lab-player-interaction').waitFor()
  }
  const leave=async()=>{
    await page.keyboard.press('Escape')
    await page.waitForSelector('#ws:not([data-play])');await page.locator('#ws-mode span').getByText('Edição',{exact:true}).waitFor()
    assert.equal(await page.locator('#lab-player-interaction').isVisible(),false)
  }
  const hint=()=>page.locator('#lab-player-interaction').evaluate(o=>({...o.dataset}))
  const tick=()=>page.locator('#lab-player-motion').evaluate(o=>Number(o.dataset.tick))
  const waitTick=n=>page.waitForFunction(n=>Number(document.querySelector('#lab-player-motion').dataset.tick)>=n,n,{polling:100})
  const authored=doc([entity(1),entity(2,{z:3,scale:2,dynamic:false})])
  await load(authored)
  const original=await save()
  // E still belongs to the editor's rotate gizmo outside Play.
  await page.locator('#lab-canvas').focus()
  await page.keyboard.press('KeyE')
  assert.equal(await page.inputValue('#lab-gizmo-mode'),'rotate')
  await enter()
  await page.waitForFunction(()=>document.querySelector('#lab-player-interaction').dataset.target==='1')
  const start=await tick()
  await page.keyboard.down('KeyE')
  // Browser generates trusted repeated keydown on subsequent down() calls.
  for(let i=0;i<6;i++)await page.keyboard.down('KeyE')
  await waitTick(start+45)
  await page.keyboard.up('KeyE')
  let state=await hint()
  assert.equal(state.committed,'1',JSON.stringify(state))
  assert.equal(state.lastTarget,'1')
  assert.ok(Number(state.z)<5.15 && Number(state.z)>=4.45,JSON.stringify(state))
  await leave()
  assert.deepEqual(await save(),original)

  // Rebuild and prove blocked and distant cases don't acquire a prompt or
  // commit an impulse. The wall is native solid and lies across the push ray.
  for(const denied of [
    doc([entity(1,{z:5}),entity(2,{z:6.1,dynamic:false})]),
    doc([entity(1,{z:2.8})])
  ]){
    await load(denied)
    await enter()
    await waitTick(12)
    assert.ok(Math.abs(await page.locator('#lab-player-motion').evaluate(o=>Number(o.dataset.z))-7)<.05,'spawn must remain within the authored approach rather than relocating to strip')
    assert.equal((await hint()).target,'')
    const t=await tick()
    await page.keyboard.press('KeyE')
    await waitTick(t+25)
    state=await hint()
    assert.equal(state.committed,'0')
    await leave()
    assert.deepEqual((await save()).entities,denied.entities)
  }
  assert.deepEqual(errors,[])
  assert.deepEqual(external,[])
  console.log('Studio contextual interaction: trusted E edge, one real push, wall/range denial, editor shortcut, offline save unchanged',state)
} finally { await browser.close() }

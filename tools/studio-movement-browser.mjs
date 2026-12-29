import {openStudioWorkspace,studioDrawer,studioPane,studioControl,studioChoose,studioCommand,studioTerrainClick,studioInsert,studioGameDocument,studioSceneDocument} from './studio-workspace-test.mjs'
import {checkSceneAtmosphere} from './check-scene-atmosphere.mjs'
// Genuine Studio UI and trusted browser key input. State assertions read the
// native capsule's measured motion diagnostics, never write player positions.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { readFile } from 'node:fs/promises'
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try {
  const page=await browser.newPage({offline:true,viewport:{width:1024,height:700}}),errors=[]
  page.setDefaultTimeout(120000)
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,400))})
  await openStudioWorkspace(page)
  await page.getByText(/Plano de 64/).waitFor()
  const command=text=>studioCommand(page,text)
  await command('add actor 4 1')
  await page.locator('#lab-selection option:checked').getByText(/Humano/).waitFor({state:'attached'})
  await studioPane(page,'inspector')
  await page.selectOption('#lab-actor-model','woman')
  await page.selectOption('#lab-actor-action','dance')
  assert.equal(await page.inputValue('#lab-movement-profile'),'action')
  const save=async()=>{const [d]=await Promise.all([page.waitForEvent('download'),page.click('#lab-save')]);return JSON.parse(await readFile(await d.path(),'utf8'))}
  await checkSceneAtmosphere(page,'#lab-canvas','studio-edit')
  const authored=await save()
  assert.equal(authored.entities.length,1);assert.equal(authored.entities[0].kind,'actor');assert.equal(authored.movementProfile,'action')
  const enter=async()=>{await page.click('#lab-play');await page.getByText('Controle o jogador da Travessia dentro deste mundo.').waitFor();await page.locator('#lab-player-motion').waitFor();await page.waitForFunction(()=>document.querySelector('#lab-player-motion').dataset.tick!==undefined)}
  const metrics=()=>page.locator('#lab-player-motion').evaluate(o=>({mode:o.dataset.mode,...Object.fromEntries(['speed','tick','x','z','dashCount','dashX','dashZ','dashSteps'].map(k=>[k,Number(o.dataset[k])]))}))
  const waitFor=async (condition,arg)=>page.waitForFunction(condition,arg,{polling:100})
  const waitStop=()=>waitFor(()=>Number(document.querySelector('#lab-player-motion').dataset.speed)<.05)
  const waitTick=n=>waitFor(n=>Number(document.querySelector('#lab-player-motion').dataset.tick)>=n,n)
  await enter()
  await checkSceneAtmosphere(page,'#lab-canvas','studio-player')
  assert.match(await page.textContent('#lab-controls'),/Toque duplo WASD esquiva/)
  await page.keyboard.down('KeyW')
  await waitFor(()=>Number(document.querySelector('#lab-player-motion').dataset.speed)>4.4)
  const walk=await metrics()
  await page.keyboard.down('ShiftLeft')
  await waitFor(()=>Number(document.querySelector('#lab-player-motion').dataset.speed)>6.8)
  const run=await metrics()
  assert.equal(run.mode,'run');assert.ok(run.speed>walk.speed*1.35&&run.z<walk.z)
  await page.keyboard.up('ShiftLeft');await page.keyboard.up('KeyW');await waitStop()
  console.log('Studio native walk/Shift run',{walk:walk.speed,sprint:run.speed})
  const client=await page.context().newCDPSession(page)
  async function pair(letter){
    await page.evaluate(letter=>{
      const events=[],capture=e=>{if(e.code==='Key'+letter)events.push({type:e.type,trusted:e.isTrusted,repeat:e.repeat,time:e.timeStamp})}
      window.addEventListener('keydown',capture);window.addEventListener('keyup',capture)
      window.__studioKeys={events,clear(){window.removeEventListener('keydown',capture);window.removeEventListener('keyup',capture)}}
    },letter)
    const base={code:'Key'+letter,key:letter.toLowerCase(),windowsVirtualKeyCode:letter.charCodeAt(0)}
    try{
      await Promise.all(['rawKeyDown','keyUp','rawKeyDown','keyUp'].map(type=>client.send('Input.dispatchKeyEvent',{...base,type})))
      const events=await page.evaluate(()=>window.__studioKeys.events)
      assert.deepEqual(events.map(e=>e.type),['keydown','keyup','keydown','keyup']);assert.ok(events.every(e=>e.trusted&&!e.repeat));assert.ok(events[2].time-events[0].time<=250)
    }finally{await page.evaluate(()=>{window.__studioKeys?.clear();delete window.__studioKeys})}
  }
  for(const [letter,dx,dz] of [['W',0,-1],['A',-1,0],['S',0,1],['D',1,0]]){
    const before=await metrics();await pair(letter)
    await waitFor(count=>{const d=document.querySelector('#lab-player-motion').dataset;return Number(d.dashCount)===count+1&&Number(d.dashSteps)===12},before.dashCount)
    const after=await metrics(),projected=after.dashX*dx+after.dashZ*dz
    assert.ok(projected>2.9&&projected<=3.61,JSON.stringify({letter,after}))
    assert.ok(Math.abs(after.dashX*dz-after.dashZ*dx)<.05,JSON.stringify({letter,after}))
    await waitTick(after.tick+46);await waitStop()
    console.log('Studio native dash',{letter,x:after.dashX,z:after.dashZ,ticks:after.dashSteps})
  }
  // Losing focus clears held movement even before the physical keyup.
  await page.keyboard.down('KeyW');await waitFor(()=>Number(document.querySelector('#lab-player-motion').dataset.speed)>1)
  await page.locator('#lab-canvas').evaluate(c=>c.blur());await waitStop()
  await page.locator('#lab-canvas').focus();const stopped=await metrics();await waitTick(stopped.tick+16)
  const later=await metrics();assert.ok(Math.hypot(later.x-stopped.x,later.z-stopped.z)<.03,'blur/focus must not revive held movement')
  await page.keyboard.up('KeyW')
  await page.keyboard.press('KeyV');await page.keyboard.press('Escape');await page.getByText('Modo de edição.').waitFor()
  assert.equal(await page.locator('#lab-player-motion').isVisible(),false)
  assert.equal(await page.textContent('#lab-run'),'Executar')
  assert.deepEqual(await save(),authored,'playtest must not write into authored NPC/world')
  await (await studioControl(page,'#lab-movement-profile','world')).selectOption('explore');assert.equal((await save()).movementProfile,'explore')
  await enter();assert.doesNotMatch(await page.textContent('#lab-controls'),/Toque duplo/)
  await pair('D');const start=await metrics();await waitTick(start.tick+20)
  assert.equal((await metrics()).dashCount,0,'exploration capability disables dash')
  await page.keyboard.press('Escape');await page.getByText('Modo de edição.').waitFor()
  assert.equal(await page.inputValue('#lab-movement-profile'),'explore')
  assert.deepEqual(errors,[])
  await client.detach()
  console.log('Studio native movement capability, NPC and authoring preservation OK')
}finally{await browser.close()}

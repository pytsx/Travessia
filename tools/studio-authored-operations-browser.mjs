import {studioPane,studioControl,studioDrawer,studioChoose} from './studio-workspace-test.mjs'
// Exercise actual editor controls and native keyboard in the same offline
// bundle a player receives. No __TEST__ hooks or game-state mutations.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {readFile,mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const temp=await mkdtemp(join(tmpdir(),'travessia-ops-'))
try{
  const issues=[]
  const page=await browser.newPage({offline:true,viewport:{width:1280,height:860}})
  function watch(p){
    p.setDefaultTimeout(120000)
    p.on('pageerror',e=>issues.push(e.message));p.on('console',m=>{if(m.type()==='error')issues.push(m.text().slice(0,200))})
    p.on('request',r=>{if(/^https?:/.test(r.url()))issues.push(r.url())})
  }
  watch(page)
  const entity=(id,x,z,dynamic=false)=>({id,kind:'block',x,z,y:0,scale:1,yaw:0,solid:true,dynamic})
  const original={version:1,world:'travessia-studio',relief:'flat',seed:42,amplitude:3,entities:[
    entity(1,0,5.4,true),entity(2,2.4,4.8),entity(3,2.4,6.1)]}
  const open=async(world)=>{
    await page.setInputFiles('#lab-file',{name:'operations-world.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(world))})
    await page.getByText('Mundo carregado.').waitFor()
  }
  const save=async()=>{
    const [file]=await Promise.all([page.waitForEvent('download'),page.click('#lab-save')])
    return JSON.parse(await readFile(await file.path(),'utf8'))
  }
  await page.goto(pathToFileURL(process.env.STUDIO_OPERATIONS_HTML??'dist/test-workspace.html').href,{waitUntil:'domcontentloaded'})
  await page.waitForSelector('#ws:not([inert])');await studioPane(page,'world')
  await open(original)
  await page.locator('#ops-panel summary').click()
  const field=(id)=>page.locator('#ops-'+id)
  const addInteraction=async(entity,label)=>{
    await field('kind').selectOption('interaction');await field('entity').selectOption(String(entity))
    await field('label').fill(label);await field('add').click()
    await field('status').filter({hasText:'Etapas salvas'}).waitFor()
  }
  await addInteraction(1,'Mover a caixa')
  await addInteraction(2,'Ativar o checkpoint')
  await field('kind').selectOption('reach')
  await field('x').fill('3.9');await field('z').fill('9');await field('radius').fill('.9')
  await field('label').fill('Chegar ao marco');await field('add').click()
  const authored=await save()
  assert.equal(authored.operations.objectives.length,3)
  assert.deepEqual(authored.operations.targets.map(t=>[t.entityId,t.actionId]),[[1,'push'],[2,'checkpoint-switch']])
  assert.equal(authored.operations.markers[0].x,3.9)
  await open(authored)
  assert.equal(await field('step').locator('option').count(),3)
  // The actual editor's history must reject deleting an authored target.
  await studioChoose(page,2)
  await page.locator('#lab-remove').click()
  await page.locator('#lab-status[data-error]').waitFor()
  assert.deepEqual(await save(),authored)
  const progress=(p,n)=>p.waitForFunction(n=>document.querySelector('#ops-runtime')?.textContent.includes(n+' / 3'),n,{polling:100})
  const ready=p=>p.waitForFunction(()=>!document.querySelector('#lab-player-motion').hidden&&document.querySelector('#lab-player-interaction').dataset.target==='1')
  const committed=p=>p.locator('#lab-player-interaction').evaluate(n=>Number(n.dataset.committed))
  const walk=async(p,key,axis,goal,greater=true)=>{
    await p.keyboard.down(key)
    try{await p.waitForFunction(({axis,goal,greater})=>{const n=Number(document.querySelector('#lab-player-motion').dataset[axis]);return greater?n>=goal:n<=goal},{axis,goal,greater},{polling:50})}
    finally{await p.keyboard.up(key)}
  }
  async function play(p,{cancel=false}={}){
    await ready(p);await progress(p,0)
    if(cancel){
      // A real browser focus change before commit either cancels the pending
      // claim or prevents its start. Neither can authorize a physical push.
      await p.keyboard.down('KeyE');await p.keyboard.press('Tab');await p.keyboard.up('KeyE')
      await p.waitForTimeout(500)
      assert.equal(await committed(p),0)
      await p.locator('#lab-canvas').focus()
      await ready(p)
    }
    await p.keyboard.down('KeyE')
    await p.keyboard.down('KeyE') // actual repeated keydown while held
    await progress(p,1)
    await p.keyboard.up('KeyE')
    await p.waitForFunction(()=>Number(document.querySelector('#lab-player-interaction').dataset.z)<5.15)
    assert.equal(await committed(p),1,'held E produces exactly one physical push')
    await walk(p,'KeyD','x',2.2)
    await p.waitForFunction(()=>document.querySelector('#lab-player-interaction').dataset.target==='')
    await p.keyboard.press('KeyE');await p.waitForTimeout(300)
    assert.equal(await committed(p),1,'real wall blocks checkpoint')
    assert.equal(await p.locator('#lab-player-interaction').getAttribute('data-checkpoints'),'')
    // Native acceleration/deceleration covers additional distance after
    // key release. Approach the side of the wall by measured keyboard
    // movement, not by setting a desired player position.
    await walk(p,'KeyD','x',3.05)
    await walk(p,'KeyW','z',6.9,false)
    const idle=()=>p.waitForFunction(()=>document.querySelector('#lab-player-motion').dataset.mode==='idle')
    await idle()
    for(let i=0;i<10&&await p.locator('#lab-player-interaction').getAttribute('data-target')!=='2';i++){
      const pose=await p.locator('#lab-player-motion').evaluate(n=>({x:Number(n.dataset.x),z:Number(n.dataset.z)}))
      const dx=3.65-pose.x,dz=6.55-pose.z
      const key=Math.abs(dx)>=Math.abs(dz)?dx>0?'KeyD':'KeyA':dz>0?'KeyS':'KeyW'
      await p.keyboard.down(key);await p.waitForTimeout(65);await p.keyboard.up(key);await idle()
    }
    try{await p.waitForFunction(()=>document.querySelector('#lab-player-interaction').dataset.target==='2',{},{polling:100,timeout:10000})}catch(error){
      console.log('Switch approach native',await p.evaluate(()=>({motion:{...document.querySelector('#lab-player-motion').dataset},hint:document.querySelector('#lab-player-interaction').textContent,interaction:{...document.querySelector('#lab-player-interaction').dataset}})));throw error
    }
    await p.keyboard.down('KeyE');await p.keyboard.down('KeyE');await progress(p,2);await p.keyboard.up('KeyE')
    assert.equal(await committed(p),2)
    assert.equal(await p.locator('#lab-player-interaction').getAttribute('data-checkpoints'),'2','real host checkpoint activated once')
    await p.keyboard.press('KeyE');await p.waitForTimeout(200)
    assert.equal(await committed(p),2)
    await walk(p,'KeyS','z',8.5)
    await progress(p,3);assert.match(await p.locator('#ops-runtime').textContent(),/Objetivos concluídos/)
    assert.match(await p.locator('#ops-runtime').getAttribute('title'),/Mover a caixa.*Empurrar[\s\S]*Ativar o checkpoint/)
  }
  await page.click('#lab-play')
  await play(page,{cancel:true})
  await page.keyboard.press('Escape');await (async()=>{if(await page.locator('#ws').count())await page.waitForSelector('#ws:not([data-play])');else await page.getByText('Modo de edição.').waitFor()})()
  assert.deepEqual(await save(),authored,'runtime state never modifies authored JSON')
  const [file]=await Promise.all([page.waitForEvent('download'),page.click('#lab-publish')])
  const path=join(temp,'operations-world.html');await file.saveAs(path)
  await page.close()
  const published=await browser.newPage({offline:true,viewport:{width:1280,height:860}})
  watch(published)
  await published.goto(pathToFileURL(path).href,{waitUntil:'domcontentloaded'})
  assert.deepEqual(await published.locator('#travessia-world').evaluate(n=>JSON.parse(n.textContent)),authored)
  // Published file starts a clean visit and uses the same runtime offline.
  await play(published)
  assert.deepEqual(issues,[])
  console.log('Studio authored operations native: visual editor + validated history + same JSON reopened + real push/wall/switch/reach and clean offline export')
}finally{await browser.close();await rm(temp,{recursive:true,force:true})}

// Offline integration, using a new document and the visible controls.
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdir,readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
const dir='dist/studio-encounter'
await mkdir(dir,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const p=await browser.newPage({viewport:{width:1280,height:720},offline:true,acceptDownloads:true})
const errors=[]
p.on('pageerror',e=>errors.push(e.message))
p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
p.setDefaultTimeout(90000)
const canvas=p.locator('#lab-canvas')
const input=async(id,s)=>{await p.fill(id,String(s));await p.press(id,'Tab')}
const snapshot=name=>p.screenshot({path:dir+'/'+name+'.png'})
const save=async name=>{
  const [file]=await Promise.all([p.waitForEvent('download'),p.click('#lab-save')])
  const path=dir+'/'+name+'.json'
  await file.saveAs(path)
  return JSON.parse(await readFile(path,'utf8'))
}
async function drag(kind){
  await p.click('#ws-content')
  await p.locator('[data-insert='+kind+']').dragTo(canvas)
}
try{
  await p.goto(pathToFileURL('dist/studio.html').href)
  await p.waitForSelector('#ws:not([inert])');await p.click('#ws-panels')
  await drag('player')
  await p.waitForFunction(()=>document.querySelector('#lab-status').textContent.includes('Entrada do jogador definida'))
  const spawn=await save('player')
  assert.equal(spawn.entities.length,0)
  assert.equal(spawn.playerSpawn.version,1)
  await p.click('#lab-undo')
  await drag('enemy')
  await p.waitForSelector('[data-entity="1"][aria-current]')
  await input('#lab-x',0);await input('#lab-z',3)
  await input('#cast-name','Vigia')
  await p.selectOption('#cast-response','chase');await p.click('#cast-actor')
  const chase=await save('perseguir')
  assert.ok(chase.npcPatrols.actors[0].chase)
  assert.equal(chase.studioRecipes.links.length,0)
  await p.click('#lab-undo')
  assert.equal(await p.inputValue('#cast-role'),'enemy')
  await input('#cast-name','Vigia');await p.click('#cast-actor')
  await p.click('#ws-unselect')
  await p.fill('#ws-property','Feitiço')
  await p.press('#ws-property','Enter')
  await p.waitForSelector('#cast-apply:focus')
  await p.click('#cast-apply')
  const arena=await save('arena')
  assert.equal(arena.entities[0].character.name,'Vigia')
  assert.equal(arena.spell.damage,36)
  assert.equal(arena.entities[0].x,0)
  assert.equal(arena.entities[0].z,3)
  await p.click('#lab-play');await canvas.focus()
  await p.waitForFunction(()=>document.querySelector('#lab-performance').value.includes('saldo 100'))
  await p.keyboard.down('q')
  await p.waitForFunction(()=>document.querySelector('#lab-performance').value.includes('saldo 88'))
  await p.keyboard.up('q')
  await p.waitForFunction(()=>document.querySelector('#lab-performance').value.includes('54 PV'))
  console.log('Contato',await p.locator('#lab-performance').textContent())
  await snapshot('impacto')
  await p.keyboard.press('Escape')
  await p.waitForSelector('#ws:not([data-play])')
  assert.deepEqual(await save('apos-teste'),arena)
  assert.deepEqual(errors,[])
  console.log('PASS · jogador, arraste, perseguição, busca, disparo, custo, contato e restauração')
}catch(e){
  console.error(await p.locator('#lab-status,#cast-error,#lab-performance').allTextContents())
  await snapshot('failure').catch(()=>{})
  throw e
}finally{await browser.close()}

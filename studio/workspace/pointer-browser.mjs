import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
const out='dist/pointer'
await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const p=await browser.newPage({viewport:{width:1280,height:780},offline:true})
p.setDefaultTimeout(45000)
const errors=[]
p.on('pageerror',e=>errors.push(e.message))
const state=()=>p.evaluate(()=>document.getElementById('lab-panel').workspacePort.snapshot())
const confirm=async(x,y)=>{
  await p.click('#ws-content');await p.click('[data-insert=block]')
  await p.waitForSelector('[data-action=confirm]');await p.mouse.click(x,y)
  await p.waitForSelector('[data-action=clear]')
}
const cursor=async(id,near)=>p.evaluate(([id,x])=>{
  const port=document.getElementById('lab-panel').workspacePort
  for(let dy=-6;dy>=-50;dy-=4)for(let dx=-12;dx<=12;dx+=4){
    const y=385+dy
    const hit=port.command('hit',x+dx,y)
    if(hit.id===id)return {x:x+dx,y}
  }
},[id,near])
const drag=async(pt,cancel=false)=>{
  await p.mouse.move(pt.x,pt.y);await p.mouse.down()
  await p.mouse.move(pt.x+80,pt.y+44,{steps:6})
  if(cancel)await p.keyboard.press('Escape')
  await p.mouse.up()
}
try{
  await p.goto(pathToFileURL('dist/studio.html').href);await p.waitForSelector('#ws-director')
  await confirm(500,385);await confirm(765,385)
  const a=await cursor('1',500),b=await cursor('2',765)
  assert.ok(a&&b)
  await p.mouse.click(a.x,a.y,{button:'right'})
  await p.waitForSelector('#ws-popup [data-action=materials]')
  await p.keyboard.press('Escape')
  assert.equal((await state()).selected,'1')
  await p.keyboard.down('Shift')
  try{await p.mouse.click(b.x,b.y)}finally{await p.keyboard.up('Shift')}
  const before=await state()
  assert.deepEqual(before.group,['1'])
  await p.screenshot({path:out+'/selection.png'})
  await drag(a,true)
  assert.deepEqual((await state()).objects,before.objects)
  await drag(a)
  const after=await state()
  console.log({before:before.objects,after:after.objects})
  assert.equal(after.revision,before.revision+1)
  for(const key of ['x','z']){
    const delta=i=>after.objects[i][key]-before.objects[i][key]
    assert.equal(delta(0),delta(1))
  }
  assert.notDeepEqual(after.objects,before.objects)
  await p.click('#lab-undo');assert.deepEqual((await state()).objects,before.objects)
  await p.click('#lab-redo');assert.deepEqual((await state()).objects,after.objects)
  await p.screenshot({path:out+'/drag.png'})
  await p.mouse.click(1266,704,{button:'right'})
  const popup=p.locator('#ws-popup')
  await popup.waitFor()
  const box=await popup.boundingBox()
  assert.ok(box.x>=0&&box.x+box.width<=1280&&box.y>=0&&box.y+box.height<=780)
  await p.keyboard.press('End')
  assert.equal(await popup.locator('button').last().evaluate(el=>el===document.activeElement),true)
  await p.keyboard.press('Escape')
  await p.keyboard.press('Shift+F10')
  await popup.waitFor()
  await p.keyboard.press('Escape')
  await p.click('#ws-content')
  const revision=(await state()).revision
  await p.keyboard.down('Shift')
  try{
    await p.locator('[data-insert=block]').dragTo(p.locator('#lab-canvas'),{targetPosition:{x:500,y:212}})
  }finally{await p.keyboard.up('Shift')}
  await p.waitForSelector('#ws-director [data-action=confirm]')
  assert.equal((await state()).revision,revision)
  await p.click('[data-action=larger]')
  await p.click('[data-action=cancel]')
  assert.deepEqual((await state()).objects,after.objects)
  assert.equal((await state()).revision,revision)
  assert.deepEqual(errors,[])
  console.log('PASS · grupo, arraste, histórico, foco, limites do menu e prévia com Shift')
}catch(error){
  console.error(errors,await p.locator('#lab-status').textContent())
  await p.screenshot({path:out+'/failure.png'})
  throw error
}finally{await browser.close()}

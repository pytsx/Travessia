// Run against the real offline bundle. Only keyboard and pointer events write
// game state. The test bridge exposes projection and observation only.
import {pressControl,pressPin,waitForVoxelFrame} from './input.mjs'
import {interior} from './interior.mjs'
import {advanceBed} from '../src/farming.js'
import {expectedCropMaturity} from './crop-timing.mjs'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {writeFileSync,mkdirSync,readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'

const out=process.env.VEREDAS_PROOF,capture=out&&process.env.VEREDAS_VIDEO==='1'
const b=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,
 args:['--enable-unsafe-swiftshader','--enable-webgl','--enable-precise-memory-info']})
const page=await b.newPage({viewport:{width:1100,height:700},offline:true})
const cdp=await page.context().newCDPSession(page)
const errors=[],events=[],video=[]
page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,500))})
page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,300))})
page.setDefaultTimeout(60000)
const wait=ms=>page.waitForTimeout(ms)
const ready=()=>page.waitForFunction(()=>window.veredas?.state().player.grounded)
const click=k=>pressControl(page,'#'+k,60000)
const pin=(k,operation)=>pressPin(page,k,60000,operation)
const read=()=>page.evaluate(()=>veredas.state())
const point=(x,z)=>page.evaluate(([x,z])=>veredas.screen(x,z),[x,z])
const move=async(x,z)=>{
 const p=await point(x,z)
 await page.mouse.move(p.x,p.y)
 await wait(680)
 return p
}
const use=async(x,z,operation=null)=>{
 const p=await move(x,z)
 await waitForVoxelFrame(page,x,z,operation)
 await page.mouse.click(p.x,p.y)
 await wait(420)
}
async function go(x,fast=false){
 const right=x>(await read()).player.x,key=right?'d':'a'
 if(fast)await page.keyboard.down('Shift')
 await page.keyboard.down(key)
 try{
  await page.waitForFunction(([x,s])=>(veredas.state().player.x-x)*s>=0,[x,right?1:-1])
 }finally{
  await page.keyboard.up(key)
  if(fast)await page.keyboard.up('Shift')
 }
 await page.waitForFunction(()=>!veredas.state().pending)
}
async function log(name){
 const {player,tick,bag,plan,beds,active,removed,matter,flask}=await read()
 const height=await page.evaluate(()=>veredas.height(3,5.25))
 const home=active.includes('0,0')
 console.log(name,tick,player.x.toFixed(2),player.z.toFixed(2),home,plan?.parts.length,bag)
 events.push({name,player,tick,bag,plan,beds,home,removed,matter,flask,height})
 if(out)await page.screenshot({path:out+'/'+name+'.jpg',quality:86})
 return events.at(-1)
}
function stats(a){
 const r=a.slice().sort((x,y)=>x-y),q=p=>r[Math.ceil(r.length*p)-1]??null
 return {count:r.length,p50:q(.5),p95:q(.95),p99:q(.99)}
}
async function report(){
 const {frames,heap,renderer,regions,times}=await page.evaluate(()=>veredas.metrics())
 const samples=frames.filter(f=>f.dt>0)
 const ms=samples.map(q=>q.dt)
 const memory=await cdp.send('Runtime.getHeapUsage')
 let browserRss=null
 if(['linux','win32'].includes(process.platform)){
  const chrome=await b.newBrowserCDPSession()
  try{
   const {processInfo}=await chrome.send('SystemInfo.getProcessInfo')
   const ids=processInfo.map(p=>p.id).filter(id=>Number.isSafeInteger(id)&&id>0)
   if(process.platform==='linux'){
    const rss=ids.map(id=>Number(readFileSync('/proc/'+id+'/status','utf8').match(/VmRSS:\s+(\d+)/)[1]))
    browserRss=rss.reduce((a,b)=>a+b,0)*1024
   }else if(ids.length){
    // Process working sets include the browser and may double-count shared pages.
    const sum=Number(execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',
      '(Get-Process -Id '+ids.join(',')+' -ErrorAction Stop | Measure-Object -Property WorkingSet64 -Sum).Sum'],
      {windowsHide:true,encoding:'utf8',timeout:5000}))
    if(Number.isSafeInteger(sum)&&sum>0)browserRss=sum
   }
  }catch{}finally{await chrome.detach()}
 }
 const result={stage:5,renderer,heap,memory,browserRss,viewport:page.viewportSize(),
  fps:samples.length*1000/ms.reduce((a,b)=>a+b,0),fpsQuantiles:stats(ms.map(n=>1000/n)),
  ...Object.fromEntries(['dt','cpu','triangles','calls','native','active','cache'].map(k=>[k,stats(samples.map(f=>f[k]))])),
  gpu:stats(times),regionMeshMs:stats(regions.filter(q=>!q.edit).map(q=>q.ms)),
  editMeshMs:stats(regions.filter(q=>q.edit).map(q=>q.ms)),
  peak:Object.fromEntries(['native','active','cache'].map(k=>[k,Math.max(...samples.map(f=>f[k]))]))}
 assert.ok(result.peak.native<=9&&result.peak.active<=25&&result.peak.cache<=12)
 assert.ok(result.editMeshMs.count>=2)
 return result
}
try{
 if(out)mkdirSync(out,{recursive:true})
 await page.goto(pathToFileURL('dist/test-veredas.html').href)
 await ready()
 if(capture){
  mkdirSync(out+'/frames',{recursive:true})
  cdp.on('Page.screencastFrame',({data,metadata,sessionId})=>{
   const name='frames/'+String(video.length).padStart(5,'0')+'.jpg'
   writeFileSync(out+'/'+name,Buffer.from(data,'base64'))
   video.push([name,metadata.timestamp])
   cdp.send('Page.screencastFrameAck',{sessionId}).catch(()=>{})
  })
  await cdp.send('Page.startScreencast',{format:'jpeg',quality:89,everyNthFrame:1})
 }
 assert.deepEqual((await log('inicio')).bag,{})
 const generated=await read();assert.equal(generated.version,3);assert.equal(generated.climatologyKey,'regional-v1')
 for(const i of [0,1,2,4,5])await pin('0:0:'+i)
 await click('inventory')
 for(const k of ['axe','hoe','pick'])await click('craft-'+k)
 await log('oficina')
 await page.keyboard.press('Escape')
 await click('axe')
 await pin('0:0:3')
 await click('pick')
 // A click in the same event turn as a pointer move has no submitted
 // frame. Also click between ui.tick() and the next render, when the
 // simulation already sees a new cell but the screen still shows the old.
 const race=await page.evaluate(async()=>{
  const canvas=document.querySelector('#world'),result=[]
  const next=()=>new Promise(requestAnimationFrame)
  const at=(name,x,z)=>{
   const p=veredas.screen(x,z)
   canvas.dispatchEvent(new PointerEvent(name,{clientX:p.x,clientY:p.y,bubbles:true}))
  }
  const check=(x,z)=>{
   const before=veredas.state().matter
   at('click',x,z)
   result.push(JSON.stringify(before)===JSON.stringify(veredas.state().matter))
  }
  if(veredas.presentedSelection())throw Error('unexpected cube')
  at('pointermove',3,5.25)
  check(3,5.25)
  await next()
  await next()
  const old=veredas.presentedSelection()
  if(!old?.allowed)throw Error('missing initial cube')
  at('pointermove',1.5,4.5)
  await next()
  const shown=veredas.presentedSelection(),queued=veredas.selection()
  if(!queued?.allowed||shown.cells[0].home===queued.cells[0].home)throw Error('no frame gap')
  check(1.5,4.5)
  return result
 })
 assert.deepEqual(race,[true,true])
 await use(1.5,4.5,'dig')
 assert.equal((await read()).matter.carried.length,1)
 await click('place')
 await use(1.5,4.5,'fill')
 assert.deepEqual((await read()).matter.deltas,[])
 await click('hoe')
 await move(3,5.25)
 await page.waitForFunction(()=>veredas.selection()?.allowed)
 const before=await log('antes')
 await use(3,5.25,'dig')
 await page.mouse.move(5,5)
 const after=await log('depois')
 assert.ok(after.height<before.height-.15)
 await click('hand')
 await go(.04)
 await log('oeste')
 for(const i of [2,5])await pin('-1:0:'+i)
 await click('axe')
 await pin('-1:0:0')
 await go(2.87)
 await click('inventory')
 for(let i=0;i<8;i++)await click('craft-board')
 await page.keyboard.press('Escape')
 await click('architect')
 await click('overhead')
 await wait(750)
 await move(-.75,.75)
 await page.mouse.down()
 const end=await point(.75,2.25)
 await page.mouse.move(end.x,end.y,{steps:5})
 await page.waitForFunction(()=>veredas.estimate()===16)
 await log('planta')
 await page.mouse.up()
 await page.waitForFunction(()=>veredas.state().plan?.parts.length===16)
 await click('undo')
 assert.equal((await read()).bag.board,16)
 await click('redo')
 assert.equal((await read()).bag.board,undefined)
 await click('overhead')
 await click('roofs')
 await log('interior')
 await page.keyboard.press('b')
 await page.mouse.move(3,4)
 await wait(850)
 const built=await log('casa')
 assert.equal(built.plan.parts.length,16)
 await click('till')
 await use(3,1.5)
 await click('seed')
 await pin('bed0','sow')
 await go(4.86)
 await page.keyboard.press('r')
 assert.equal((await read()).flask,3)
 await click('flask')
 await pin('bed0','water')
 assert.equal((await read()).flask,2)
 await log('irrigado')
 await click('mapBtn')
 await log('mapa')
 await page.keyboard.press('Escape')
 await go(18.45,true)
 assert.equal((await log('outro-lado')).home,false)
 await go(3.64,true)
 const back=await log('retorno')
 assert.ok(back.home&&back.removed.includes('0:0:3')&&back.removed.includes('-1:0:0'))
 assert.equal(back.height,after.height)
 assert.deepEqual(back.plan,built.plan)
 // Regional climate can naturally delay maturation. Predict from the actual
 // returned crop and immutable profile; require the real browser to reach
 // that fixed tick. Wall time is only a guard against a hung renderer.
 const forecast=expectedCropMaturity(generated.seed,back.beds[0],generated.climatology)
 console.log('crop forecast after return',back.tick,back.beds[0].growth,forecast.tick)
 const wallDeadline=Date.now()+360000
 async function checkCropAt(due,ripe=false){
  await page.waitForFunction(({due,ripe})=>{const s=veredas.state(),bed=s.beds[0];return (ripe?bed.growth===1:bed.last>=due)||s.tick>due+120},
   {due,ripe},{timeout:Math.max(1,wallDeadline-Date.now())})
  const s=await read(),actual=s.beds[0]
  assert(actual.last>=due&&actual.last<=due+120,'actual crop missed its predicted simulation deadline')
  const replay=structuredClone(back.beds[0]);advanceBed(generated.seed,replay,actual.last,generated.climatology)
  assert.deepEqual(actual,replay,'actual crop history must equal the deterministic forecast at its real tick')
  if(ripe)assert.equal(actual.growth,1,'actual crop failed to mature by the predicted simulation tick')
  else assert(actual.growth>back.beds[0].growth,'crop made no expected progress')
 }
 const midway=Math.floor((back.beds[0].last+forecast.tick)/120)*60
 if(midway>back.beds[0].last&&midway<forecast.tick)await checkCropAt(midway)
 await checkCropAt(forecast.tick,true)
 await page.mouse.move(3,3)
 await log('step-5')
 await click('save')
 const result=await report()
 const saved=await page.evaluate(()=>localStorage.getItem('travessia:veredas:3:4172:regional-v1'))
 result.saveBytes=Buffer.byteLength(saved)
 await page.reload()
 await ready()
 const reloaded=await log('reaberto')
 assert.deepEqual((await read()).climatology,generated.climatology)
 for(const key of ['bag','matter','plan','removed'])assert.deepEqual(reloaded[key],JSON.parse(saved)[key])
 assert.equal(reloaded.height,after.height)
 assert.equal(reloaded.beds[0].growth,1)
 await pin('bed0','harvest')
 const harvest=await log('colheita')
 assert.ok(harvest.bag.grain>0)
 await page.mouse.move(3,3)
 await page.keyboard.press('v')
 await wait(900)
 await log('terceira-pessoa')
 await interior(page,out)
 assert.deepEqual(errors,[])
 console.log(JSON.stringify(result))
 if(out){
  writeFileSync(out+'/step-5.json',JSON.stringify(result,null,2)+'\n')
  writeFileSync(out+'/events.json',JSON.stringify(events,null,2)+'\n')
 }
} catch(error) {
 console.error(await page.evaluate(()=>window.veredas?.state().player).catch(()=>null))
 console.error(await page.locator('#message').textContent().catch(()=>''),await page.locator('#estimate').textContent().catch(()=>''))
 if(out)await page.screenshot({path:out+'/failure.jpg'}).catch(()=>{})
 throw error
}finally{
 if(capture){
  await cdp.send('Page.stopScreencast').catch(()=>{})
  writeFileSync(out+'/frames.json',JSON.stringify(video))
 }
 await b.close()
}

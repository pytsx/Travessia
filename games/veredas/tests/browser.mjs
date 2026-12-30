import {advanceBed} from '../src/farming.js'
import {waitForPredictedCrop} from './crop-timing.mjs'
import {pressControl,pressPin,waitForVoxelFrame,workCell,walkPosition,chopTree,pressResourceSequence} from './input.mjs'
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { mkdirSync,writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'

const dir=process.env.VEREDAS_PROOF
const capture=!!dir && process.env.VEREDAS_VIDEO==='1'
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,
  args:['--enable-webgl','--enable-unsafe-swiftshader','--enable-precise-memory-info']})
const errors=[],events=[],frames=[]
const p=await browser.newPage({viewport:{width:1366,height:768}})
p.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,600))})
p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,350))})
const session=await p.context().newCDPSession(p)
async function memorySample() {
  if(!dir||process.platform!=='win32')return null
  const cdp=await browser.newBrowserCDPSession()
  try {
    const {processInfo}=await cdp.send('SystemInfo.getProcessInfo')
    const ids=processInfo.map(q=>q.id).filter(Number.isSafeInteger)
    if(!ids.length)return null
    const command='(Get-Process -Id '+ids.join(',')+' -ErrorAction SilentlyContinue | Measure-Object -Property WorkingSet64 -Sum).Sum'
    const bytes=Number(execFileSync('powershell.exe',['-NoProfile','-Command',command],{windowsHide:true,timeout:15000}).toString().trim())
    return bytes>0?bytes:null
  } catch{return null} finally {await cdp.detach()}
}
const state=()=>p.evaluate(()=>veredas.state())
const until=(fn,timeout=20000)=>p.waitForFunction(fn,null,{timeout})
const wait=async(ms=450)=>p.waitForTimeout(capture?ms:80)
async function click(id){await pressControl(p,'#'+id,30000);await wait()}
async function pin(k,operation){await pressPin(p,k,30000,operation);await wait()}
async function use(x,z,operation=null) {
  const q=await p.evaluate(([x,z])=>veredas.screen(x,z),[x,z])
  await p.mouse.move(q.x,q.y,{steps:4})
  await waitForVoxelFrame(p,x,z,operation)
  await p.mouse.click(q.x,q.y)
  await wait()
}
async function log(label,photo=true) {
  const snapshot=await state()
  const {tick,player,bag,matter,active,removed,buildings,beds,flask}=snapshot
  const height=await p.evaluate(()=>veredas.height(3,5.25))
  const description={label,tick,player,bag,matter,removed,buildings,beds,flask,
    height,home:active.includes('0,0'),bytes:Buffer.byteLength(JSON.stringify(
      Object.fromEntries(Object.entries(snapshot).filter(([k])=>!['active','pending','weather','colliders','cache'].includes(k)))))}
  console.log(label,tick,player.x.toFixed(2),player.z.toFixed(2),height,bag)
  events.push(description)
  if(dir&&photo)await p.screenshot({path:dir+'/'+label+'.png'})
  await wait(620)
  return description
}
async function travel(key,x) {
  await p.keyboard.down('Shift')
  await p.keyboard.down(key)
  try {
    await p.waitForFunction(([x,sign])=>sign*(veredas.state().player.x-x)>=0,
      [x,key==='d'?1:-1],{timeout:25000})
  } finally {await p.keyboard.up(key);await p.keyboard.up('Shift')}
  await until(()=>!veredas.state().pending)
}
const quantile=(values,p)=>[...values].sort((a,b)=>a-b)[Math.ceil(p*values.length)-1]??null
function summarize(samples) {
  const values=samples.filter(x=>x!=null&&Number.isFinite(x))
  return {n:values.length,p50:quantile(values,.50),p95:quantile(values,.95),p99:quantile(values,.99)}
}
async function metrics(start) {
  const {frames,times,heap,renderer}=await p.evaluate(()=>veredas.metrics())
  const samples=frames.slice(start.frames.length).filter(q=>q.dt>0)
  const get=k=>samples.map(q=>q[k])
  const memory=await session.send('Runtime.getHeapUsage')
  return {renderer,heap,memory,
    fps:1000*samples.length/get('dt').reduce((a,b)=>a+b,0),fpsQuantiles:summarize(get('dt').map(dt=>1000/dt)),
    frameMs:summarize(get('dt')),cpuMs:summarize(get('cpu')),gpuMs:summarize(times.slice(start.times.length)),
    calls:summarize(get('calls')),triangles:summarize(get('triangles')),
    peakNative:Math.max(...get('native')),peakActive:Math.max(...get('active')),peakCache:Math.max(...get('cache'))}
}
try {
  if(dir)mkdirSync(dir,{recursive:true})
  await p.goto(pathToFileURL('dist/test-veredas.html').href)
  await until(()=>window.veredas?.state().player.grounded,60000)
  await p.waitForTimeout(750)
  if(capture){
    mkdirSync(dir+'/frames',{recursive:true})
    session.on('Page.screencastFrame',({data,sessionId,metadata})=>{
      const name='frames/'+String(frames.length).padStart(5,'0')+'.jpg'
      writeFileSync(dir+'/'+name,Buffer.from(data,'base64'))
      frames.push([name,metadata.timestamp])
      session.send('Page.screencastFrameAck',{sessionId}).catch(()=>{})
    })
    await session.send('Page.startScreencast',{format:'jpeg',quality:89,everyNthFrame:2})
  }
  const start=await p.evaluate(()=>veredas.metrics())
  const initial=await log('inicio')
  assert.deepEqual(initial.bag,{})
  const generated=await state();assert.equal(generated.version,3);assert.equal(generated.climatologyKey,'regional-v1')
  await pressResourceSequence(p,[0,1,2,4,5].map(i=>'0:0:'+i),30000)
  await click('inventory')
  for(const id of ['axe','hoe','pick'])await click('craft-'+id)
  await log('oficina')
  await p.keyboard.press('Escape')
  await click('axe')
  await chopTree(p,'0:0:3')
  assert.ok((await state()).bag.wood>0)
  await click('pick')
  await workCell(p,1.5,4.5,'pick')
  assert.equal((await state()).matter.carried.length,1)
  await click('place')
  await use(1.5,4.5,'fill')
  assert.deepEqual((await state()).matter.deltas,[])
  await click('hoe')
  const before=await log('antes')
  await workCell(p,3,5.25,'hoe')
  await walkPosition(p,3,3)
  const after=await log('depois')
  assert.ok(after.height<before.height-.15)
  await click('till')
  await use(3,1.5)
  await click('seed')
  await pin('bed0','sow')
  await travel('d',4.76)
  await p.keyboard.press('r')
  await wait()
  assert.equal((await state()).flask,3)
  await click('flask')
  await pin('bed0','water')
  assert.equal((await state()).flask,2)
  await log('irrigado')
  await click('mapBtn')
  await log('mapa')
  await p.keyboard.press('Escape')
  const tripStart=await p.evaluate(()=>veredas.metrics())
  await travel('d',18.45)
  const away=await log('outra-margem')
  assert.equal(away.home,false)
  await travel('a',3.36)
  const trip=await metrics(tripStart)
  const back=await log('volta')
  assert.ok(back.home && back.height===after.height && back.removed.includes('0:0:3'))
  await waitForPredictedCrop(p,{seed:generated.seed,bed:back.beds[0],climatology:generated.climatology,returnTick:back.tick})
  await log('maduro')
  await pin('bed0','harvest')
  assert.ok((await state()).bag.grain)
  await click('inventory')
  await click('craft-board')
  await click('craft-board')
  await click('craft-shed')
  await use(.75,2.25)
  await p.mouse.move(10,10)
  const built=await log('galpao')
  assert.equal(built.buildings.length,1)
  await click('save')
  const cycle=await metrics(start)
  if(!capture)cycle.browserWorkingSetBytes=await memorySample()
  await p.reload()
  await until(()=>window.veredas?.state().player.grounded,60000)
  await wait(850)
  const reopened=await log('reaberto')
  // Check exact persisted values *before* the first frame, then require
  // bit-for-bit moisture including every elapsed second after harvest.
  const loaded=await p.evaluate(()=>veredas.loaded())
  const persisted=await p.evaluate(()=>JSON.parse(localStorage.getItem('travessia:veredas:3:4172:regional-v1')))
  assert.deepEqual(loaded,persisted);assert.deepEqual(loaded.climatology,generated.climatology)
  for(const sample of [loaded,reopened]){
    const expected=structuredClone(built)
    for(const [i,bed] of expected.beds.entries()){
      const last=sample.beds[i].last
      // update() runs immediately before the fixed steps (at most 9/frame).
      assert.ok(last>=built.beds[i].last&&last<=sample.tick&&sample.tick-last<69)
      advanceBed(4172,bed,last,generated.climatology)
    }
    for(const k of ['bag','matter','buildings','beds','removed'])assert.deepEqual(sample[k],expected[k])
  }
  assert.equal(reopened.height,built.height)
  if(capture) {
    await wait(1200)
    await session.send('Page.stopScreencast')
    writeFileSync(dir+'/frames.json',JSON.stringify(frames))
  }
  assert.deepEqual(errors,[])
  assert.ok(cycle.peakNative<=9 && cycle.peakActive<=25 && cycle.peakCache<=12,JSON.stringify(cycle))
  console.log(JSON.stringify({cycle,trip}))
  if(dir)writeFileSync(dir+'/cycle.json',JSON.stringify({events,cycle,trip},null,2))
} catch(e) {
  console.log('Failure',await p.locator('#message').textContent({timeout:1000}).catch(()=>''),await state().catch(()=>null))
  if(dir)await p.screenshot({path:dir+'/failure.png'}).catch(()=>{})
  throw e
} finally {await browser.close()}

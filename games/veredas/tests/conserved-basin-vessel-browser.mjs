// Actual playable preview: no diagnostic source or synthetic game mutations.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {triangleLevelAt} from '@travessia/engine/surface-basin'
import {pressControl,pressResourceSequence,workCell,walkPosition} from './input.mjs'
const dir=process.env.VEREDAS_PROOF??'dist/research-vessel-proof';mkdirSync(dir,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--enable-webgl','--enable-unsafe-swiftshader']})
const page=await browser.newPage({viewport:{width:1366,height:768}})
const errors=[],events=[]
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
const state=()=>page.evaluate(()=>veredas.state()),basin=()=>page.evaluate(()=>veredas.basin())
const wait=fn=>page.waitForFunction(fn,null,{timeout:180000})
// Do not spend three minutes waiting on a known failed boot. The normal
// loading error text and real browser exceptions are both terminal here.
async function bootReady(probes=true){
 if(errors.length)throw Error('Native boot: '+errors.join('; '))
 let rejectBoot;const failure=new Promise((_,reject)=>{rejectBoot=reject})
 const onPageError=e=>rejectBoot(Error('Native boot: '+e.message)),onConsole=m=>{if(m.type()==='error')rejectBoot(Error('Native boot: '+m.text()))}
 page.on('pageerror',onPageError);page.on('console',onConsole)
 try{
  const handle=await Promise.race([failure,page.waitForFunction(probes=>{
   const loading=document.querySelector('#loading'),message=loading?.textContent??''
   if(loading&&!loading.hidden&&message.includes('O save anterior foi preservado'))return {failure:message}
   if(loading?.hidden&&(!probes||window.veredas?.state().player.grounded&&!veredas.state().pending))return {ready:true}
   return false
  },probes,{timeout:180000})]);const result=await handle.jsonValue();await handle.dispose()
  if(result.failure||errors.length)throw Error('Native boot: '+(result.failure??errors.join('; ')))
 }finally{page.off('pageerror',onPageError);page.off('console',onConsole)}
}
const click=id=>pressControl(page,'#'+id,30000)
const shot=async label=>{events.push({label,s:await state(),water:await basin(),message:await page.locator('#message').textContent()});await page.screenshot({path:dir+'/'+label+'.png'})}
const near=(a,b,e=1e-9)=>assert(Math.abs(a-b)<e,`${a} != ${b}`)
const normalSlots=()=>page.evaluate(()=>Object.entries(localStorage).filter(([k])=>k.startsWith('travessia:veredas:')).sort(([a],[b])=>a.localeCompare(b)))
const waterSlot='research:water-vessel:v1:travessia:veredas:3:4172:regional-v1'
// Read actual native control-volume receipt only; choose an interior wet
// point for the trusted click, never inject a basin operation.
function wetPoint(record){
 const keys=JSON.parse(record.bedKey)[1],choices=[]
 for(let i=0;i<keys.length;i++)if(record.volumes[i]>0){
  const p=keys[i].split(';').map(s=>JSON.parse(s)),[a,b,c]=p
  const area=Math.abs((b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]))*.5
  const y=p.map(q=>q[1]).sort((a,b)=>a-b),level=triangleLevelAt({area,y,mean:y.reduce((a,b)=>a+b,0)/3},record.volumes[i])
  for(const a0 of [.025,.05,.1,.2,.4,.6,.8,.9,.95])for(const b0 of [.025,.05,.1,.2,.4,.6,.8,.9,.95])if(a0+b0<.99){
   const [x,g,z]=p.reduce((q,r,j)=>q.map((v,k)=>v+r[k]*[a0,b0,1-a0-b0][j]),[0,0,0]);if(level-g>.003)choices.push({x,z,depth:level-g})
  }
 }
 choices.sort((a,b)=>b.depth-a.depth);assert(choices.length,'no genuinely wet polygon available for capture');return choices[0]
}
async function target(x,z){
 const q=await page.evaluate(([x,z])=>veredas.screen(x,z),[x,z])
 assert(q&&q.x>=0&&q.x<=1366&&q.y>=0&&q.y<=768)
 await page.mouse.move(Math.round(q.x),Math.round(q.y))
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
 await page.mouse.click(Math.round(q.x),Math.round(q.y))
}
async function travelX(key,x){
 await page.keyboard.down('Shift');await page.keyboard.down(key)
 try{await page.waitForFunction(([x,sign])=>sign*(veredas.state().player.x-x)>=0,[x,key==='d'?1:-1],{timeout:120000})}
 finally{await page.keyboard.up(key);await page.keyboard.up('Shift')}
 await wait(()=>veredas.state().player.grounded&&!veredas.state().pending)
}
const url=pathToFileURL('dist/test-water-preview-veredas.html').href
try{
 await page.goto(url);await bootReady()
 assert.equal(await page.evaluate(()=>typeof veredas.chargeBasin),'undefined')
 const initial=await state(),normal=await normalSlots();assert.deepEqual(normal,[])
 assert.equal(initial.surfaceBasinPilot,null)
 await click('water-vessel-collect');await target(3,3)
 assert.equal((await state()).surfaceBasinPilot,null);assert.equal((await basin()).water.poured,0);assert.match(await page.locator('#message').textContent(),/Não há água/)
 await shot('01-dry-denied')
 await pressResourceSequence(page,[0,1,2,4,5].map(i=>'0:0:'+i),30000)
 await click('inventory');await click('craft-hoe');await page.keyboard.press('Escape');await click('hoe')
 await workCell(page,3,4.5,'hoe')
 assert.equal((await state()).matter.revision,1);assert.equal((await state()).matter.carried.length,1)
 await shot('02-paid-real-pit')
 // Source coordinates from real native CPU survey; the world click and
 // its rendered cursor then drive actual riverWetAt/target authorization.
 await walkPosition(page,5.7,3.2)
 const sourceX=Number(process.env.VESSEL_RIVER_X??'8.12063825618735'),sourceZ=Number(process.env.VESSEL_RIVER_Z??'3.2')
 await click('water-vessel-collect');await target(sourceX,sourceZ)
 await wait(()=>veredas.basin().water?.cargoM3>.00099)
 let r=await basin();near(r.water.cargoM3,.001);near(r.stats.volumeM3,0);near(r.water.poured,.001)
 assert.deepEqual(r.water.receipts,[['river-inflow-1',.001]])
 assert.equal(r.water.transfers[0][1],'source')
 await shot('03-real-river-litres')
 await target(sourceX,sourceZ);assert.deepEqual((await basin()).water.transfers,r.water.transfers);assert.match(await page.locator('#message').textContent(),/capacidade/)
 // Carry the actual litres outside the loaded basin. Persistent water
 // record, not a screenshot-only display, must remain byte-exact.
 await travelX('d',18.6);await wait(()=>veredas.basin().paused)
 const away=await basin();near(away.water.cargoM3,.001)
 await page.waitForFunction(slot=>{const s=JSON.parse(localStorage.getItem(slot));return s?.player?.x>=18.6&&s.surfaceBasinPilot?.water?.cargoM3===.001},waterSlot,{timeout:180000})
 await page.reload();await bootReady()
 assert.deepEqual((await basin()).water,away.water);assert((await basin()).paused)
 await shot('04-transit-save-reopen')
 await travelX('a',4.5);await wait(()=>!veredas.basin().paused)
 await walkPosition(page,3.75,3.46)
 await click('water-vessel-deposit');await target(3.4912500381469727,4.508749961853027)
 await wait(()=>veredas.basin().water?.transfers?.at(-1)?.[1]==='deposit'&&veredas.basin().presentation.draws>0)
 r=await basin();near(r.water.cargoM3,0);near(r.stats.volumeM3,.001);near(r.stats.totalM3,.001)
 await shot('05-water-actual-native-deposit')
 await click('water-vessel-collect')
 // Finite water may spread to neighboring control volumes before this
 // genuine click; use the actually wet point and accept only measured
 // volume available there, never require an invented full litre.
 const wet=wetPoint((await basin()).water);await target(wet.x,wet.z)
 await wait(()=>veredas.basin().water?.transfers?.at(-1)?.[1]==='collect')
 r=await basin();assert(r.water.cargoM3>0);near(r.stats.totalM3,.001);near(r.stats.volumeM3+r.water.cargoM3,.001)
 assert.deepEqual(r.water.receipts,[['river-inflow-1',.001]])
 const done=await state();assert.equal(done.flask,initial.flask);assert.deepEqual(done.beds,initial.beds);assert.equal(done.matter.revision,1)
 await shot('06-finite-recapture')
 assert.deepEqual(await normalSlots(),normal)
 if(process.env.VESSEL_RELEASE_SMOKE==='1'){
  await page.goto(pathToFileURL('dist/veredas.html').href+'?surfaceBasin=1&waterVessel=1')
  await bootReady(false)
  assert.equal(await page.locator('#water-vessel-panel').count(),0);assert.equal(await page.evaluate(()=>typeof window.veredas),'undefined')
  await page.goto(pathToFileURL('dist/water-preview-veredas.html').href)
  await bootReady(false)
  assert.equal(await page.locator('#water-vessel-panel').count(),1);assert.equal(await page.evaluate(()=>typeof window.veredas),'undefined')
  await page.screenshot({path:dir+'/07-release-preview-no-probes.png'})
 }
 assert.deepEqual(errors,[]);writeFileSync(dir+'/receipt.json',JSON.stringify({status:'PASS',events,errors},null,2))
}catch(error){await page.screenshot({path:dir+'/failure.png'}).catch(()=>{});writeFileSync(dir+'/receipt.json',JSON.stringify({status:'FAIL',error:String(error),events,errors},null,2));throw error}
finally{await browser.close()}

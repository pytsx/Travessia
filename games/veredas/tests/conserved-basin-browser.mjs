import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {pressControl,pressResourceSequence,workCell} from './input.mjs'
const dir=process.env.VEREDAS_PROOF??'dist/research-basin-proof';mkdirSync(dir,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--enable-webgl','--enable-unsafe-swiftshader']})
const page=await browser.newPage({viewport:{width:1366,height:768}})
const errors=[],events=[]
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
const state=()=>page.evaluate(()=>veredas.state()), basin=()=>page.evaluate(()=>veredas.basin())
const shot=async label=>{const b=await basin(),s=await state();events.push({label,b,s});await page.screenshot({path:dir+'/'+label+'.png'})}
const wait=fn=>page.waitForFunction(fn,null,{timeout:180000})
const click=id=>pressControl(page,'#'+id,30000)
const normalSlots=()=>page.evaluate(()=>Object.entries(localStorage).filter(([k])=>k.startsWith('travessia:veredas:')).sort(([a],[b])=>a.localeCompare(b)))
const researchSave=()=>page.evaluate(()=>{const slots=Object.entries(localStorage).filter(([k])=>k.startsWith('research:water-basin:v1:'));return slots.length===1?JSON.parse(slots[0][1]):null})
const assertDry=async()=>{
 const b=await basin(),s=await state()
 assert(b.water&&b.water.poured===0);assert.deepEqual(b.water.receipts,[])
 assert(b.water.volumes.length>0&&b.water.volumes.every(v=>v===0))
 assert.equal(b.stats.volumeM3,0);assert.equal(b.stats.wet,0)
 assert.deepEqual(b.samples.map(q=>q.depth),[0,0,0])
 assert.equal(b.presentation.visible,false);assert.equal(b.presentation.vertices,0);assert.equal(b.presentation.draws,0)
 assert.equal(s.surfaceBasinPilot,null)
}
async function travelX(key,x){
 await page.keyboard.down('Shift');await page.keyboard.down(key)
 try{await page.waitForFunction(([x,sign])=>sign*(veredas.state().player.x-x)>=0,[x,key==='d'?1:-1],{timeout:120000})}
 finally{await page.keyboard.up(key);await page.keyboard.up('Shift')}
 await wait(()=>veredas.state().player.grounded&&!veredas.state().pending)
}
const url=pathToFileURL('dist/test-veredas.html').href
try{
 await page.goto(url+'?surfaceBasin=1')
 await wait(()=>window.veredas?.state().player.grounded&&!veredas.state().pending)
 const normalBefore=await normalSlots();assert.deepEqual(normalBefore,[])
 await assertDry()
 await pressResourceSequence(page,[0,1,2,4,5].map(i=>'0:0:'+i),30000)
 await click('inventory');await click('craft-hoe');await page.keyboard.press('Escape');await click('hoe')
 await workCell(page,3,4.5,'hoe')
 await shot('01-native-pit-dry')
 const s=await state();assert.equal(s.matter.revision,1);assert.equal(s.matter.carried.length,1)
 assert((await page.evaluate(()=>veredas.height(3,4.5)))<2.9)
 await assertDry()
 const source=await page.evaluate(()=>veredas.chargeBasin());assert.equal(source.admittedM3,.04)
 const charged=await researchSave();assert(charged?.surfaceBasinPilot);assert.equal(charged.surfaceBasinPilot.water.poured,.04)
 assert.deepEqual(charged.surfaceBasinPilot.water.receipts,[['veredas-native-pilot-explicit-40L-v1',.04]])
 assert.deepEqual(await normalSlots(),normalBefore)
 await wait(()=>veredas.basin().samples[0].depth>.25&&veredas.basin().presentation.draws>0)
 await shot('02-40L-real-pit')
 // East approach was rejected by real anatomical preflight. Choose the
 // genuinely adjacent NORTH cell from a certified dry eastern stance;
 // this route hint does not authorize any hit or change selected identity.
 assert.equal((await basin()).samples[2].depth,0)
 await workCell(page,3,3.75,'hoe',{stance:{x:3.764,z:3.46,minX:3.69,maxX:3.91,minZ:3.40,maxZ:3.53}})
 assert.equal((await state()).matter.revision,2)
 assert.equal((await page.evaluate(()=>veredas.workRecord())).cell,'4,4,5')
 await shot('03-adjacent-native-excavation')
 await wait(()=>veredas.basin().samples[2].depth>.035&&Math.abs(veredas.basin().samples[0].surface-veredas.basin().samples[2].surface)<.005)
 const connected=await basin();assert(Math.abs(connected.stats.volumeM3-.04)<1e-10);assert(connected.presentation.vertices>0)
 await shot('04-connected-real-water')
 // Actual keyboard movement to a different native residency ring.
 // Stay on the actual firm east bank of both excavations. Do not route
 // through the now connected north pit on the way to the river.
 await travelX('d',18.6)
 await wait(()=>veredas.basin().paused&&!veredas.basin().presentation.visible)
 await shot('05-away-paused')
 const away=await basin();assert(Math.abs(away.stats.volumeM3-.04)<1e-10)
 await page.waitForFunction(t=>veredas.state().tick>=t+120,(await state()).tick,{timeout:180000})
 const still=await basin();assert.deepEqual(still.water,away.water)
 await wait(()=>{const s=JSON.parse(localStorage.getItem('research:water-basin:v1:travessia:veredas:3:4172:regional-v1'));return s?.player?.x>=18.6&&s.surfaceBasinPilot?.water?.poured===.04})
 const savedAway=await researchSave();assert.deepEqual(savedAway.surfaceBasinPilot.water,away.water)
 assert.deepEqual(await normalSlots(),normalBefore)
 await page.reload();await wait(()=>window.veredas?.state().player.grounded&&!veredas.state().pending)
 const remote=await basin();assert(remote.paused);assert.deepEqual(remote.water,away.water);assert.equal(remote.presentation.visible,false)
 await travelX('a',4.6)
 await wait(()=>!veredas.basin().paused&&veredas.basin().presentation.draws>0)
 await shot('06-return-after-reload')
 const recovered=await basin();assert(Math.abs(recovered.stats.volumeM3-.04)<1e-10);assert( recovered.samples[2].depth>.035)
 assert.equal(await page.evaluate(()=>{try{veredas.chargeBasin();return false}catch{return true}}),true)
 assert.deepEqual((await state()).matter,(events.find(e=>e.label==='04-connected-real-water')).s.matter)
 assert.deepEqual(await normalSlots(),normalBefore)
 await page.goto(url)
 await wait(()=>window.veredas?.state().player.grounded)
 assert.equal(await page.evaluate(()=>typeof veredas.chargeBasin),'undefined')
 assert.equal((await state()).matter.revision,0)
 assert.equal(Object.hasOwn(await state(),'surfaceBasinPilot'),false)
 assert.equal((await researchSave()).surfaceBasinPilot.water.poured,.04)
 assert.deepEqual(errors,[]);writeFileSync(dir+'/receipt.json',JSON.stringify({status:'PASS',events,errors},null,2))
}catch(error){await page.screenshot({path:dir+'/failure.png'}).catch(()=>{});writeFileSync(dir+'/receipt.json',JSON.stringify({status:'FAIL',error:String(error),events,errors},null,2));throw error}
finally{await browser.close()}

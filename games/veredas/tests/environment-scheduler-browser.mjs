// Normal offline test HTML, explicit environmental pilot. The starting
// garden was created by the actual engine operations and native terrain.
// Browser writes thereafter use real pointer controls, never Game state.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {prepareEnvironmentalGarden,environmentSlot} from './environment-reference.mjs'
import {pressControl} from './input.mjs'
const out=resolve(process.env.VEREDAS_PROOF??'dist/environment-scheduler-proof');mkdirSync(out,{recursive:true})
const save=await prepareEnvironmentalGarden()
assert.equal(save.beds.length,15);assert.equal(save.bag.seed,3)
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--enable-webgl','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const page=await browser.newPage({viewport:{width:1200,height:800},offline:true}),errors=[],network=[]
page.setDefaultTimeout(120000)
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
await page.addInitScript(({slot,save})=>{if(localStorage.getItem(slot)===null)localStorage.setItem(slot,JSON.stringify(save));window.initialSaved=localStorage.getItem(slot)},{slot:environmentSlot,save})
const url=pathToFileURL(resolve(process.env.VEREDAS_TEST_HTML??'dist/test-veredas.html'))
url.searchParams.set('environmentalSchedule','1')
const read=()=>page.evaluate(()=>veredas.state())
try{
 await page.goto(url.href);await page.waitForFunction(()=>window.veredas?.state().player.grounded)
 await page.evaluate(()=>{
  window.environmentTrace=[];window.sowReceipt=null
  document.addEventListener('click',e=>{
   const id=e.target.closest?.('[data-id^="bed"]')?.dataset.id
   if(id&&e.isTrusted){
    const s=veredas.state(),index=Number(id.slice(3))
    window.sowReceipt={id,index,tick:s.tick,bed:s.beds[index],bag:s.bag}
   }
  })
  function observe(){
   const r=veredas.environmentSchedule()
   if(r&&window.environmentTrace.at(-1)?.epoch!==r.epoch)window.environmentTrace.push(r)
   requestAnimationFrame(observe)
  }requestAnimationFrame(observe)
 })
 const initial=await read()
 assert.equal(initial.beds.length,15);assert.equal(initial.bag.seed,3)
 await page.waitForFunction(last=>{const s=veredas.state();return s.beds.every(b=>b.last>last)&&environmentTrace.filter(r=>r.visited>0).length>=4&&environmentTrace.some(r=>r.visited===5)&&environmentTrace.some(r=>r.visited===10)},save.beds[0].last)
 const passive=await read(),rows=await page.evaluate(()=>environmentTrace)
 assert(rows.every(r=>r.visited<=10&&r.ids.every(id=>id.startsWith('bed/'))))
 assert(rows.some(r=>r.visited===10));assert(rows.some(r=>r.visited===5))
 assert.deepEqual(passive.matter,initial.matter);assert.deepEqual(passive.bag,initial.bag);assert.deepEqual(passive.removed,initial.removed)
 await page.screenshot({path:out+'/garden-before.png'})
 // Choose an actually visible, reachable ordinary pin; one trusted click.
 const selected=await page.evaluate(()=>{
  const s=veredas.state()
  return [...document.querySelectorAll('#pins [data-id^="bed"]')].find(b=>{
   const i=Number(b.dataset.id.slice(3)),q=s.beds[i],r=b.getBoundingClientRect()
   return q&&Math.hypot(q.x-s.player.x,q.z-s.player.z)<2.9&&r.width&&r.height&&b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
  })?.dataset.id
 })
 assert(selected,'no visible reachable native bed pin')
 await pressControl(page,'[data-id="'+selected+'"]',120000)
 await page.waitForFunction(()=>veredas.state().beds.filter(b=>b.planted).length===1)
 const planted=await read(),index=Number(selected.slice(3)),sow=await page.evaluate(()=>window.sowReceipt)
 assert.equal(planted.beds[index].planted,true);assert.equal(planted.bag.seed,2)
 assert.equal(sow.id,selected);assert.equal(sow.bed.planted,true);assert.equal(sow.bag.seed,2);assert.equal(sow.bed.last,Math.floor(sow.tick/60)*60)
 assert.deepEqual(planted.matter,initial.matter);assert.deepEqual(planted.removed,initial.removed)
 await page.screenshot({path:out+'/garden-sown.png'})
 await pressControl(page,'#save',120000);await page.reload();await page.waitForFunction(()=>window.veredas?.state().player.grounded)
 const loaded=await page.evaluate(()=>({saved:JSON.parse(window.initialSaved),loaded:veredas.loaded()}))
 // Opting in on a previous legacy save adds the versioned schedule. Once
 // authored it survives the explicit native save's exact checkpoint.
 assert.equal(loaded.saved.environmentalSchedule.version,1)
 assert.deepEqual(loaded.saved,loaded.loaded)
 assert.equal(loaded.loaded.bag.seed,2);assert.equal(loaded.loaded.beds[index].planted,true)
 assert.deepEqual(loaded.loaded.matter,initial.matter)
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 const receipt={initial:{tick:initial.tick,bag:initial.bag,beds:initial.beds.length},
  passive:{tick:passive.tick,visited:rows.map(r=>({epoch:r.epoch,cycle:r.cycle,visited:r.visited,advanced:r.advanced,ids:r.ids}))},
  planted:sow,saved:loaded.loaded.environmentalSchedule,errors,network}
 writeFileSync(out+'/receipt.json',JSON.stringify(receipt,null,2))
 console.log('ENVIRONMENTAL SCHEDULER NATIVE PASS',JSON.stringify({physicalBeds:15,observed:rows.length,paidSeed:1,planted:index,restored:true}))
}finally{await browser.close()}
